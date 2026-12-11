
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { serverFetch } from '@/lib/server';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';

export const metadata: Metadata = {
  title: 'My Posts',
};

interface MyPost {
  _id: string;
  title: string;
  status: 'DRAFT' | 'PUBLISHED';
  hidden: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  likeCount: number;
  commentCount: number;
}

interface PostsResponse {
  items: MyPost[];
  total: number;
}

type SearchParams = Promise<{
  status?: string;
  page?: string;
}>;

export default function MyPostsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <MyPosts searchParams={searchParams} />
    </Suspense>
  );
}

async function MyPosts({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;

  const status =
    params.status === 'DRAFT' ||
    params.status === 'PUBLISHED'
      ? params.status
      : '';

  const page = Math.max(
    1,
    Number.parseInt(params.page ?? '1', 10) || 1
  );

  const query = new URLSearchParams({
    page: String(page),
    limit: '10',
  });

  if (status) query.set('status', status);

  const res = await serverFetch<PostsResponse>(
    `/api/posts/mine?${query.toString()}`
  );

  if (!res.ok) {
    if (res.status === 401) {
      redirect('/login?next=%2Fblog%2Fmine');
    }

    return (
      <ServerError
        status={res.status}
        message={res.message}
      />
    );
  }

  const { items, total } = res.data;

  const totalPages = Math.max(
    1,
    Math.ceil(total / 10)
  );

  function pageUrl(nextPage: number) {
    const next = new URLSearchParams({
      page: String(nextPage),
    });

    if (status) next.set('status', status);

    return `/blog/mine?${next.toString()}`;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My Posts</h1>
          <p className="muted">
            Manage your published posts and drafts.
          </p>
        </div>

        <Link href="/blog/new" className="btn">
          Write a Post
        </Link>
      </div>

      <p>
        <Link href="/blog">Back to Blog</Link>
      </p>

      <form method="GET" className="card">
        <div className="field">
          <label htmlFor="status">Post status</label>

          <select
            id="status"
            name="status"
            defaultValue={status}
          >
            <option value="">All posts</option>
            <option value="DRAFT">Drafts</option>
            <option value="PUBLISHED">
              Published
            </option>
          </select>
        </div>

        <button type="submit" className="btn">
          Filter
        </button>
      </form>

      <p className="muted">
        {total} post{total === 1 ? '' : 's'} found
      </p>

      {items.length === 0 ? (
        <EmptyState
          title="No posts found"
          text="Write a new post or change your filter."
         action={{ href: '/blog/new', label: 'Write a Post' }}
        />
      ) : (
        <>
          {items.map((post) => (
            <article className="card" key={post._id}>
              <h2>{post.title}</h2>

              <p>
                <strong>Status: </strong>
                {post.status === 'DRAFT'
                  ? 'Draft'
                  : 'Published'}

                {post.hidden && ' — Hidden'}
              </p>

              <p className="muted">
                Last updated:{' '}
                {new Date(
                  post.updatedAt
                ).toLocaleDateString()}
              </p>

              {post.tags.length > 0 && (
                <p>
                  {post.tags.map((tag) => (
                    <span className="badge" key={tag}>
                      {tag}{' '}
                    </span>
                  ))}
                </p>
              )}

              <p className="muted">
                {post.likeCount} likes ·{' '}
                {post.commentCount} comments
              </p>

              <Link
                href={`/blog/${post._id}/edit`}
                className="btn"
              >
                Edit Post
              </Link>{' '}

              {post.status === 'PUBLISHED' &&
                !post.hidden && (
                  <Link
                    href={`/blog/${post._id}`}
                    className="btn btn-ghost"
                  >
                    View Post
                  </Link>
                )}
            </article>
          ))}

          <nav aria-label="Post pagination">
            {page > 1 && (
              <Link
                href={pageUrl(page - 1)}
                className="btn btn-ghost"
              >
                Previous
              </Link>
            )}{' '}

            <span>
              Page {page} of {totalPages}
            </span>{' '}

            {page < totalPages && (
              <Link
                href={pageUrl(page + 1)}
                className="btn btn-ghost"
              >
                Next
              </Link>
            )}
          </nav>
        </>
      )}
    </>
  );
}
