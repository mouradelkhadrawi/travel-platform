import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { IMAGE_UPLOAD_BODY, IMAGE_UPLOAD_OPTIONS } from '../common/uploads';
import { BlogService } from './blog.service';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { CommentDto, CreatePostDto, CreateReportDto, MyPostsQueryDto, PostsQueryDto, UpdatePostDto } from './blog.dto';

/**
 * BLOG & COMMUNITY - owner: Mina
 * Business logic lives in BlogService; this controller only maps routes -> service calls.
 * - Like: Like doc with a UNIQUE { postId, userId } index; duplicate key (11000) => 409.
 * - Public lists: PUBLISHED, hidden false, author not DEACTIVATED (ACC-12). Drafts via /posts/mine.
 * - Reports (GEN-09): POST /reports - the admin side is in AdminModule.
 * Route order: 'posts/mine' BEFORE 'posts/:id'.
 */
@ApiTags('Blog')
@ApiCookieAuth()
@Controller()
export class BlogController {
  constructor(private readonly service: BlogService) {}

  @Post('posts')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-01/08 Create post (title + body required, up to 5 tags, DRAFT or PUBLISHED)' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePostDto) {
    return this.service.create(u, dto);
  }

  @Public()
  @Get('posts')
  @ApiOperation({ summary: 'BLG-02/09 Published posts: search (title/tags/author), tag filter, paginated' })
  list(@Query() q: PostsQueryDto) {
    return this.service.list(q);
  }

  @Get('posts/mine')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-03 My posts incl. drafts (title, status, date, like & comment counts)' })
  mine(@CurrentUser() u: AuthUser, @Query() q: MyPostsQueryDto) {
    return this.service.mine(u, q);
  }

  @Public()
  @Get('posts/:id')
  @ApiOperation({ summary: 'BLG-02 Post page: title, author, date, body, tags, images, likes, comments (drafts only for author)' })
  get(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() u?: AuthUser) {
    return this.service.get(id, u);
  }

  @Patch('posts/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-04/08 Edit own post / publish / tags' })
  update(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdatePostDto) {
    return this.service.update(u, id, dto);
  }

  @Delete('posts/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-04 Delete own post (with its comments, likes and images)' })
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.remove(u, id);
  }

  @Post('posts/:id/comments')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-05 Comment on a published post (1-500 characters)' })
  comment(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CommentDto) {
    return this.service.addComment(u, id, dto);
  }

  @Patch('comments/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-07 Edit own comment' })
  editComment(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CommentDto) {
    return this.service.editComment(u, id, dto);
  }

  @Delete('comments/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-07 Delete own comment' })
  deleteComment(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.deleteComment(u, id);
  }

  @Post('posts/:id/like')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-06 Like (once per user, enforced by a unique DB index -> 409)' })
  like(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.like(u, id);
  }

  @Delete('posts/:id/like')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-06 Remove my like' })
  unlike(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.unlike(u, id);
  }

  @Post('posts/:id/images')
  @Roles(Role.USER)
  @ApiConsumes('multipart/form-data')
  @ApiBody(IMAGE_UPLOAD_BODY)
  @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'BLG-10/GEN-08 Upload post image (JPG/PNG <= 5 MB, max 5 per post)' })
  image(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @UploadedFile() file: Express.Multer.File) {
    return this.service.addImage(u, id, file);
  }

  @Delete('posts/:id/images/:imageId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-10 Delete post image' })
  deleteImage(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Param('imageId', ParseObjectIdPipe) imageId: string) {
    return this.service.removeImage(u, id, imageId);
  }

  @Public()
  @Get('tags/:tag/posts')
  @ApiOperation({ summary: 'BLG-08 Published posts with this tag (clickable tags)' })
  byTag(@Param('tag') tag: string, @Query() q: PostsQueryDto) {
    return this.service.list(q, tag);
  }

  @Public()
  @Get('authors/:id')
  @ApiOperation({ summary: 'BLG-12 Public author page: name, join date, published posts, public itineraries (paginated)' })
  author(@Param('id', ParseObjectIdPipe) id: string, @Query() q: PaginationQueryDto) {
    return this.service.author(id, q);
  }

  @Post('reports')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'GEN-09 Report a post, comment, review or itinerary with a reason (once per item)' })
  report(@CurrentUser() u: AuthUser, @Body() dto: CreateReportDto) {
    return this.service.report(u, dto);
  }
}

@Module({
  controllers: [BlogController],
  providers: [BlogService],
})
export class BlogModule {}
