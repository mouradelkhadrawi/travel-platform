import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, SchemaTypes } from 'mongoose';
import { PostStatus, ReportableType, ReportStatus } from '../../common/enums';

@Schema()
export class PostImage {
  _id: Types.ObjectId;
  @Prop({ required: true }) url: string;
  @Prop() caption?: string;
}
const PostImageSchema = SchemaFactory.createForClass(PostImage);

@Schema({ timestamps: true })
export class Post {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true, index: true }) authorId: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 150 }) title: string; // BLG-01 required
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ required: true }) body: string;
  @Prop({ maxlength: 300 }) excerpt?: string; // BLG-09 shown in search results
  @Prop({ type: [PostImageSchema], default: [] }) images: PostImage[]; // max 5 (GEN-08)
  @Prop({ type: [String], default: [], index: true, lowercase: true }) tags: string[]; // BLG-08: max 5, 30 chars each
  @Prop({ type: String, enum: PostStatus, default: PostStatus.DRAFT, index: true }) status: PostStatus;
  @Prop() publishedAt?: Date;
  // Counters kept in sync with $inc when likes/comments change - avoids counting on every list request.
  @Prop({ default: 0 }) likeCount: number;
  @Prop({ default: 0 }) commentCount: number;
  // BLG-09 order: interactionScore desc, then publishedAt desc. Keep = likeCount + commentCount ($inc both together).
  @Prop({ default: 0, index: true }) interactionScore: number;
  @Prop({ default: false }) hidden: boolean; // GEN-10: visible only to author and admins
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Itinerary' }) itineraryId?: Types.ObjectId; // BLG-13 optional
}

@Schema({ timestamps: true })
export class Comment {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Post', required: true, index: true }) postId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) authorId: Types.ObjectId;
  @Prop({ required: true, maxlength: 500 }) content: string; // BLG-05
  @Prop({ default: false }) hidden: boolean;
}

/** BLG-06: the unique compound index makes "like at most once" a DATABASE guarantee, not just app logic. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Like {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Post', required: true }) postId: Types.ObjectId;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
}

/** GEN-09/10: a user may report the same item at most once (unique index below). */
@Schema({ timestamps: true })
export class Report {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true }) reporterId: Types.ObjectId;
  @Prop({ type: String, enum: ReportableType, required: true }) targetType: ReportableType;
  @Prop({ type: SchemaTypes.ObjectId, required: true }) targetId: Types.ObjectId;
  @Prop({ required: true, maxlength: 500 }) reason: string;
  @Prop({ maxlength: 1000 }) details?: string;
  @Prop({ type: String, enum: ReportStatus, default: ReportStatus.OPEN, index: true }) status: ReportStatus;
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' }) resolvedBy?: Types.ObjectId;
  @Prop() resolvedAt?: Date;
  @Prop() resolutionNote?: string;
}

export const PostSchema = SchemaFactory.createForClass(Post);
export const CommentSchema = SchemaFactory.createForClass(Comment);
export const LikeSchema = SchemaFactory.createForClass(Like);
export const ReportSchema = SchemaFactory.createForClass(Report);
PostSchema.index({ title: 'text', tags: 'text' }); // BLG-09 keyword in title/tags (author name: join users)
PostSchema.index({ status: 1, publishedAt: -1 });
LikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
ReportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true });

export type PostDocument = HydratedDocument<Post>;
