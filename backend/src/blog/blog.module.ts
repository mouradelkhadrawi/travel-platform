import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';

/**
 * BLOG & COMMUNITY - owner: ______
 * - Like: insert Like doc; duplicate key (11000) => already liked (409). Then $inc likeCount + interactionScore.
 * - Public lists: status PUBLISHED, hidden false, author not DEACTIVATED (ACC-12). Authors see drafts via /posts/mine.
 * - Limits: comments 1-500 chars, max 5 tags x 30 chars, max 5 images (GEN-08 - see common/uploads.ts).
 * - Search BLG-09: keyword in title, tags or author name; sort interactionScore desc, publishedAt desc.
 * - Deactivated authors' comments are shown as "Deleted user" (ACC-12).
 * - Reports (GEN-09): POST /reports { targetType, targetId, reason } - admin side already done in AdminModule.
 * Route order: 'mine' BEFORE ':id'.
 */
@ApiTags('Blog')
@ApiCookieAuth()
@Controller()
export class BlogController {
  @Post('posts')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-01 Create post (DRAFT or PUBLISHED) [TODO]' })
  create(@Body() _d: Record<string, unknown>) {
    return todo('BLG-01', 'generate unique slug');
  }

  @Public()
  @Get('posts')
  @ApiOperation({ summary: 'BLG-02/09 Published posts: search, tag filter, sort, paginate [TODO]' })
  list(@Query() _q: Record<string, unknown>) {
    return todo('BLG-02/09');
  }

  @Get('posts/mine')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-03 My posts incl. drafts [TODO]' })
  mine(@Query() _q: Record<string, unknown>) {
    return todo('BLG-03');
  }

  @Public()
  @Get('posts/:id')
  @ApiOperation({ summary: 'BLG-02 Post detail (drafts only for author) [TODO]' })
  get(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-02');
  }

  @Patch('posts/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-04/08 Edit own post / publish / tags [TODO]' })
  update(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('BLG-04/08');
  }

  @Delete('posts/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-04 Delete own post [TODO]' })
  remove(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-04');
  }

  @Post('posts/:id/comments')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-05 Comment on a published post [TODO]' })
  comment(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('BLG-05');
  }

  @Patch('comments/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-07 Edit own comment [TODO]' })
  editComment(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('BLG-07');
  }

  @Delete('comments/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-07 Delete own comment [TODO]' })
  deleteComment(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-07');
  }

  @Post('posts/:id/like')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-06 Like (once per user, DB-enforced) [TODO]' })
  like(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-06');
  }

  @Delete('posts/:id/like')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-06 Unlike [TODO]' })
  unlike(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-06');
  }

  @Post('posts/:id/images')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-10/GEN-08 Upload post image [TODO]' })
  image(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-10');
  }

  @Delete('posts/:id/images/:imageId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'BLG-10 Delete post image [TODO]' })
  deleteImage(@Param('id', ParseObjectIdPipe) _id: string, @Param('imageId', ParseObjectIdPipe) _i: string) {
    return todo('BLG-10');
  }

  @Public()
  @Get('tags/:tag/posts')
  @ApiOperation({ summary: 'BLG-08 Posts by tag [TODO]' })
  byTag(@Param('tag') _tag: string, @Query() _q: Record<string, unknown>) {
    return todo('BLG-08');
  }

  @Public()
  @Get('authors/:id')
  @ApiOperation({ summary: 'BLG-12 Public author page (profile + published posts) [TODO]' })
  author(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('BLG-12', 'never expose email/role/status');
  }

  @Post('reports')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'GEN-09 Report a post, comment, review or itinerary with a reason (once per item) [TODO]' })
  report(@Body() _d: Record<string, unknown>) {
    return todo('GEN-09');
  }
}

@Module({ controllers: [BlogController] })
export class BlogModule {}
