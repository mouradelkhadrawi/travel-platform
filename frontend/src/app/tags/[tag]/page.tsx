
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { publicFetch } from '@/lib/server';
import type { Paginated } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Posts by Tag',
  description: 'Explore travel stories by topic.',
};

interface BlogPost {
  _id: string;
  title: string;
  excerpt: string;
  author: {
    id: string;
    name: string;
  };
  publishedAt: string;
  tags: string[];
  likeCount: number;
  commentCount: number;
}

type Params = Promise<{ tag: string }>;

type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

export default function TagPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <TagResults
        params={params}
        searchParams={searchParams}
      />
    </Suspense>
  );
}

async function TagResults({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { tag: rawTag } = await params;
  const tag = rawTag.trim().toLowerCase();

  const raw = await searchParams;
  const requestedPage = Number(raw.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  const query = new URLSearchParams({
    page: String(page),
    limit: '10',
  });

  const res = await publicFetch<Paginated<BlogPost>>(
    `/api/tags/${encodeURIComponent(tag)}/posts?${query}`
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Posts tagged #{tag}</h1>

          <p className="muted">
            Discover travel stories about {tag}.
          </p>
        </div>

        <Link href="/blog" className="btn btn-ghost">
          Back to Blog
        </Link>
      </div>

      {!res.ok ? (
        <Alert>{res.message}</Alert>
      ) : res.data.items.length === 0 ? (
        <EmptyState
          title="No posts found"
          text="There are no published posts with this tag yet."
          action={{
            href: '/blog',
            label: 'Explore Blog',
          }}
        />
      ) : (
        <>
          <p className="muted small">
            {res.data.total} posts found
          </p>

          <div className="grid">
            {res.data.items.map((post) => (
              <article className="card" key={post._id}>
                <h2>
                  <Link href={`/blog/${post._id}`}>
                    {post.title}
                  </Link>
                </h2>

                <p className="muted small">
                  By{' '}
                  <Link
                    href={`/authors/${post.author.id}`}
                  >
                    {post.author.name}
                  </Link>
                  {' · '}
                  {new Date(
                    post.publishedAt
                  ).toLocaleDateString('en-GB')}
                </p>

                <p>{post.excerpt}</p>

                <p>
                  {post.tags.map((item) => (
                    <Link
                      key={item}
                      className="badge"
                      href={`/tags/${encodeURIComponent(item)}`}
                    >
                      #{item}{' '}
                    </Link>
                  ))}
                </p>

                <p className="muted small">
                  {post.likeCount} likes ·{' '}
                  {post.commentCount} comments
                </p>

                <Link href={`/blog/${post._id}`}>
                  Read more
                </Link>
              </article>
            ))}
          </div>

          <Pagination
            page={res.data.page}
            totalPages={res.data.totalPages}
            params={{}}
          />
        </>
      )}
    </>
  );
}
