import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { randomBytes } from 'crypto';
import { Comment, Like, Post, Report } from './schemas/blog.schemas';
import { User } from '../users/schemas/user.schema';
import { Itinerary } from '../itineraries/schemas/itinerary.schemas';
import { Review } from '../hotel-bookings/schemas/hotel-booking.schemas';
import { AuthUser } from '../common/decorators';
import { AccountStatus, PostStatus, ReportableType, Role, Visibility } from '../common/enums';
import { assertOwner } from '../common/guards/roles.guard';
import { paginate } from '../common/utils/paginate';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { deleteImage, MAX_IMAGES_PER_ITEM, saveImage } from '../common/uploads';
import { escapeRegex } from '../reference/reference.module';
import { CommentDto, CreatePostDto, CreateReportDto, MyPostsQueryDto, PostsQueryDto, UpdatePostDto } from './blog.dto';

const DELETED_USER = 'Deleted user';
const EXCERPT_LENGTH = 200;

type LeanPost = Post & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };

function excerptOf(body: string) {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH - 3)}...` : flat;
}

function slugify(title: string) {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'post'}-${randomBytes(3).toString('hex')}`; // random suffix keeps the slug unique
}

@Injectable()
export class BlogService {
  constructor(
    @InjectModel(Post.name) private readonly posts: Model<Post>,
    @InjectModel(Comment.name) private readonly comments: Model<Comment>,
    @InjectModel(Like.name) private readonly likes: Model<Like>,
    @InjectModel(Report.name) private readonly reports: Model<Report>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
  ) {}

  // ======================= helpers =======================

  /** ACC-12: authors who deactivated their account disappear from every public list. */
  private deactivatedIds() {
    return this.users.distinct('_id', { status: AccountStatus.DEACTIVATED }) as Promise<Types.ObjectId[]>;
  }

  /** The filter every PUBLIC list uses: published, not hidden by an admin (GEN-10), author active (ACC-12). */
  private async publicFilter(): Promise<FilterQuery<Post>> {
    return { status: PostStatus.PUBLISHED, hidden: false, authorId: { $nin: await this.deactivatedIds() } };
  }

  /** id -> display name; deactivated accounts show as "Deleted user" (ACC-12). */
  private async names(ids: (Types.ObjectId | string)[]) {
    const users = await this.users.find({ _id: { $in: [...new Set(ids.map(String))] } }, 'name status').lean();
    return new Map(users.map((u) => [String(u._id), u.status === AccountStatus.DEACTIVATED ? DELETED_USER : u.name]));
  }

  /** Only the author (and admins, for moderation) may see drafts / hidden posts. */
  private canSeeEverything(post: { authorId: Types.ObjectId }, viewer?: AuthUser) {
    return !!viewer && (viewer.role === Role.ADMIN || String(post.authorId) === viewer.id);
  }

  private async isPubliclyVisible(post: Pick<Post, 'status' | 'hidden' | 'authorId'>) {
    if (post.status !== PostStatus.PUBLISHED || post.hidden) return false;
    const author = await this.users.findById(post.authorId, 'status').lean();
    return !!author && author.status !== AccountStatus.DEACTIVATED;
  }

  /** Own post only (edits are never done by others; admins moderate through /admin routes). */
  private async ownPost(user: AuthUser, id: string) {
    const post = await this.posts.findById(id);
    if (!post) throw new NotFoundException('Post not found');
    assertOwner(user, post.authorId, false);
    return post;
  }

  /** A post others may interact with (like / comment / report): published and publicly visible. */
  private async interactablePost(id: string) {
    const post = await this.posts.findById(id).lean();
    if (!post || !(await this.isPubliclyVisible(post))) throw new NotFoundException('Post not found');
    return post;
  }

  /** List rows: title, author, date, excerpt (BLG-09), tags, counters, cover image. */
  private async toListItems(items: LeanPost[]) {
    const names = await this.names(items.map((p) => p.authorId));
    return items.map((p) => ({
      _id: p._id,
      title: p.title,
      slug: p.slug,
      author: { id: p.authorId, name: names.get(String(p.authorId)) ?? DELETED_USER },
      publishedAt: p.publishedAt,
      excerpt: p.excerpt ?? excerptOf(p.body),
      tags: p.tags,
      coverImage: p.images?.[0]?.url,
      likeCount: p.likeCount,
      commentCount: p.commentCount,
      interactionScore: p.interactionScore,
    }));
  }

  // ======================= BLG-01 / 03 / 04 / 08 posts =======================

  async create(user: AuthUser, dto: CreatePostDto) {
    const status = dto.status ?? PostStatus.DRAFT;
    return this.posts.create({
      authorId: new Types.ObjectId(user.id),
      title: dto.title,
      slug: slugify(dto.title),
      body: dto.body,
      excerpt: excerptOf(dto.body),
      tags: dto.tags ?? [],
      status,
      publishedAt: status === PostStatus.PUBLISHED ? new Date() : undefined,
    });
  }

  /**
   * BLG-02 / BLG-08 / BLG-09: public, paginated. With `search`, the keyword is matched in title, tags
   * or author name and results are ordered by interactionScore (likes + comments) desc, newest first on ties.
   */
  async list(q: PostsQueryDto, forcedTag?: string) {
    const filter: FilterQuery<Post> = await this.publicFilter();
    const tag = forcedTag?.trim().toLowerCase() ?? q.tag;
    if (tag) filter.tags = tag;
    if (q.search) {
      const rx = new RegExp(escapeRegex(q.search), 'i');
      const authorIds = await this.users.distinct('_id', { name: rx, status: { $ne: AccountStatus.DEACTIVATED } });
      filter.$or = [{ title: rx }, { tags: rx }, { authorId: { $in: authorIds } }];
    }
    const sortBy = q.sortBy ?? (q.search ? 'interactionScore' : 'publishedAt');
    const dir = q.order === 'asc' ? 1 : -1;
    const sort: Record<string, 1 | -1> = sortBy === 'interactionScore' ? { interactionScore: dir, publishedAt: -1, _id: 1 } : { publishedAt: dir, _id: 1 };

    const [items, total] = await Promise.all([
      this.posts.find(filter).sort(sort).skip((q.page - 1) * q.limit).limit(q.limit).lean<LeanPost[]>(),
      this.posts.countDocuments(filter),
    ]);
    return {
      items: await this.toListItems(items),
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit),
      message: total === 0 ? 'No results' : undefined,
    };
  }

  /** BLG-03: my posts incl. drafts (title, status, date, like count, comment count). */
  async mine(user: AuthUser, q: MyPostsQueryDto) {
    const filter: FilterQuery<Post> = { authorId: new Types.ObjectId(user.id) };
    if (q.status) filter.status = q.status;
    return paginate(
      this.posts,
      filter,
      { ...q, sortBy: q.sortBy ?? 'updatedAt' },
      ['updatedAt', 'createdAt', 'publishedAt', 'likeCount'],
      'title slug status hidden tags publishedAt createdAt updatedAt likeCount commentCount interactionScore',
    );
  }

  /** BLG-02: full post page - title, author, date, body, tags, images, like count, comments (oldest first). */
  async get(id: string, viewer?: AuthUser) {
    const post = await this.posts.findById(id).lean<LeanPost>();
    if (!post) throw new NotFoundException('Post not found');
    if (!this.canSeeEverything(post, viewer) && !(await this.isPubliclyVisible(post))) {
      throw new NotFoundException('Post not found'); // drafts / hidden posts look like they don't exist
    }

    // hidden comments are visible only to their author and admins (GEN-10)
    const commentFilter: FilterQuery<Comment> = { postId: post._id };
    if (viewer?.role !== Role.ADMIN) {
      commentFilter.$or = [{ hidden: false }, ...(viewer ? [{ authorId: new Types.ObjectId(viewer.id) }] : [])];
    }
    const comments = await this.comments.find(commentFilter).sort({ createdAt: 1, _id: 1 }).lean();
    const names = await this.names([post.authorId, ...comments.map((c) => c.authorId)]);
    const likedByMe = viewer ? !!(await this.likes.exists({ postId: post._id, userId: new Types.ObjectId(viewer.id) })) : false;

    return {
      ...post,
      author: { id: post.authorId, name: names.get(String(post.authorId)) ?? DELETED_USER },
      likedByMe,
      comments: comments.map((c) => {
        const name = names.get(String(c.authorId)) ?? DELETED_USER;
        return {
          _id: c._id,
          content: c.content,
          createdAt: (c as unknown as { createdAt: Date }).createdAt,
          updatedAt: (c as unknown as { updatedAt: Date }).updatedAt,
          hidden: c.hidden,
          // ACC-12: deactivated users' comments stay, but without identifying them
          author: name === DELETED_USER ? { id: null, name } : { id: c.authorId, name },
        };
      }),
    };
  }

  /** BLG-04 / BLG-08: edit own post (title, body, tags) or publish / unpublish it. */
  async update(user: AuthUser, id: string, dto: UpdatePostDto) {
    const post = await this.ownPost(user, id);
    if (dto.title !== undefined) post.title = dto.title;
    if (dto.body !== undefined) {
      post.body = dto.body;
      post.excerpt = excerptOf(dto.body);
    }
    if (dto.tags !== undefined) post.tags = dto.tags;
    if (dto.status !== undefined) {
      if (dto.status === PostStatus.PUBLISHED && !post.publishedAt) post.publishedAt = new Date();
      post.status = dto.status;
    }
    return post.save();
  }

  /** BLG-04: deleting a post also deletes its comments, likes and image files. */
  async remove(user: AuthUser, id: string) {
    const post = await this.ownPost(user, id);
    await Promise.all([this.comments.deleteMany({ postId: post._id }), this.likes.deleteMany({ postId: post._id })]);
    await post.deleteOne();
    post.images.forEach((i) => deleteImage(i.url));
    return { message: 'Post deleted', id };
  }

  // ======================= BLG-10 images =======================

  async addImage(user: AuthUser, id: string, file?: Express.Multer.File) {
    const post = await this.ownPost(user, id);
    if (post.images.length >= MAX_IMAGES_PER_ITEM) {
      throw new BadRequestException({ message: `A post can have at most ${MAX_IMAGES_PER_ITEM} images`, details: ['file'] });
    }
    const url = saveImage(file, 'posts');
    // atomic: the $expr check stops two parallel uploads from making a 6th image
    const updated = await this.posts.findOneAndUpdate(
      { _id: post._id, $expr: { $lt: [{ $size: '$images' }, MAX_IMAGES_PER_ITEM] } },
      { $push: { images: { url } } },
      { new: true },
    );
    if (!updated) {
      deleteImage(url);
      throw new BadRequestException({ message: `A post can have at most ${MAX_IMAGES_PER_ITEM} images`, details: ['file'] });
    }
    return updated;
  }

  async removeImage(user: AuthUser, id: string, imageId: string) {
    const post = await this.ownPost(user, id);
    const img = post.images.find((i) => String(i._id) === imageId);
    if (!img) throw new NotFoundException('Image not found');
    const updated = await this.posts.findByIdAndUpdate(post._id, { $pull: { images: { _id: img._id } } }, { new: true });
    deleteImage(img.url);
    return updated;
  }

  // ======================= BLG-05 / 07 comments =======================

  async addComment(user: AuthUser, postId: string, dto: CommentDto) {
    const post = await this.interactablePost(postId);
    const comment = await this.comments.create({ postId: post._id, authorId: new Types.ObjectId(user.id), content: dto.content });
    // counters kept on the post with $inc (atomic, no read-modify-write race)
    await this.posts.updateOne({ _id: post._id }, { $inc: { commentCount: 1, interactionScore: 1 } });
    return comment;
  }

  private async ownComment(user: AuthUser, id: string) {
    const c = await this.comments.findById(id);
    if (!c) throw new NotFoundException('Comment not found');
    assertOwner(user, c.authorId, false);
    return c;
  }

  async editComment(user: AuthUser, id: string, dto: CommentDto) {
    const c = await this.ownComment(user, id);
    c.content = dto.content;
    return c.save();
  }

  async deleteComment(user: AuthUser, id: string) {
    const c = await this.ownComment(user, id);
    const res = await this.comments.deleteOne({ _id: c._id });
    if (res.deletedCount) await this.posts.updateOne({ _id: c.postId }, { $inc: { commentCount: -1, interactionScore: -1 } });
    return { message: 'Comment deleted', id };
  }

  // ======================= BLG-06 likes =======================

  /** The UNIQUE index { postId, userId } makes "like once" a database guarantee - even for parallel requests. */
  async like(user: AuthUser, postId: string) {
    const post = await this.interactablePost(postId);
    try {
      await this.likes.create({ postId: post._id, userId: new Types.ObjectId(user.id) });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw new ConflictException('You already liked this post');
      throw e;
    }
    const updated = await this.posts.findByIdAndUpdate(post._id, { $inc: { likeCount: 1, interactionScore: 1 } }, { new: true });
    return { liked: true, likeCount: updated?.likeCount };
  }

  async unlike(user: AuthUser, postId: string) {
    const post = await this.posts.findById(postId, '_id').lean();
    if (!post) throw new NotFoundException('Post not found');
    const res = await this.likes.deleteOne({ postId: post._id, userId: new Types.ObjectId(user.id) });
    if (!res.deletedCount) throw new NotFoundException('You have not liked this post');
    const updated = await this.posts.findByIdAndUpdate(post._id, { $inc: { likeCount: -1, interactionScore: -1 } }, { new: true });
    return { liked: false, likeCount: updated?.likeCount };
  }

  // ======================= BLG-12 author page =======================

  /**
   * Public profile: name + join date + published posts + public itineraries. Never email/role/status.
   * Both lists are paginated with the same page/limit (GEN-05: page size 10).
   */
  async author(id: string, q: PaginationQueryDto) {
    const u = await this.users.findById(id, 'name createdAt status role').lean();
    if (!u || u.status === AccountStatus.DEACTIVATED || u.role !== Role.USER) throw new NotFoundException('Author not found');
    const authorId = new Types.ObjectId(id);
    const skip = (q.page - 1) * q.limit;
    const postFilter = { authorId, status: PostStatus.PUBLISHED, hidden: false };
    const itnFilter = { ownerId: authorId, visibility: Visibility.PUBLIC, hidden: false };
    const [posts, postTotal, itineraries, itnTotal] = await Promise.all([
      this.posts.find(postFilter).sort({ publishedAt: -1, _id: 1 }).skip(skip).limit(q.limit).lean<LeanPost[]>(),
      this.posts.countDocuments(postFilter),
      this.itineraries
        .find(itnFilter, 'title countries startDate days.cityName cloneCount updatedAt')
        .sort({ updatedAt: -1, _id: 1 })
        .skip(skip)
        .limit(q.limit)
        .lean(),
      this.itineraries.countDocuments(itnFilter),
    ]);
    const meta = (total: number) => ({ page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) });
    return {
      id: u._id,
      name: u.name,
      joinedAt: (u as unknown as { createdAt: Date }).createdAt,
      posts: { items: await this.toListItems(posts), ...meta(postTotal) },
      itineraries: {
        items: itineraries.map(({ days, ...i }) => ({ ...i, dayCount: days.length, cities: [...new Set(days.map((d) => d.cityName))] })),
        ...meta(itnTotal),
      },
    };
  }

  // ======================= GEN-09 reports =======================

  /** The target must exist (and be something the reporter can see); one report per user per item. */
  private async assertReportable(user: AuthUser, type: ReportableType, id: string) {
    const _id = new Types.ObjectId(id);
    let ok = false;
    if (type === ReportableType.POST) {
      const p = await this.posts.findById(_id).lean();
      ok = !!p && (await this.isPubliclyVisible(p));
    } else if (type === ReportableType.COMMENT) {
      const c = await this.comments.findById(_id).lean();
      ok = !!c && !c.hidden;
    } else if (type === ReportableType.REVIEW) {
      const r = await this.reviews.findById(_id).lean();
      ok = !!r && !r.hidden;
    } else if (type === ReportableType.ITINERARY) {
      const i = await this.itineraries.findById(_id).lean();
      ok = !!i && i.visibility === Visibility.PUBLIC && !i.hidden;
    }
    if (!ok) throw new NotFoundException(`${type} not found`);
  }

  async report(user: AuthUser, dto: CreateReportDto) {
    await this.assertReportable(user, dto.targetType, dto.targetId);
    try {
      const r = await this.reports.create({
        reporterId: new Types.ObjectId(user.id),
        targetType: dto.targetType,
        targetId: new Types.ObjectId(dto.targetId),
        reason: dto.reason,
        details: dto.details,
      });
      return { message: 'Report submitted. An administrator will review it.', id: r._id, status: r.status };
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw new ConflictException('You have already reported this item');
      throw e;
    }
  }
}
