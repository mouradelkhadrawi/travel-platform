
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { publicFetch } from '@/lib/server';
import type { Paginated } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Travel Blog',
  description: 'Discover travel stories, experiences and tips.',
};

interface BlogPost {
  _id: string;
  title: string;
  slug: string;
  author: {
    id: string;
    name: string;
  };
  publishedAt: string;
  excerpt: string;
  tags: string[];
  coverImage?: string;
  likeCount: number;
  commentCount: number;
  interactionScore: number;
}

type SP = Promise<
  Record<string, string | string[] | undefined>
>;

export default function BlogPage({
  searchParams,
}: {
  searchParams: SP;
}) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Travel Blog</h1>
          <p className="muted">
            Discover travel stories, experiences and tips
            shared by other travellers.
          </p>
        </div>

        <div>
          <Link href="/blog/mine" className="btn">
            My Posts
          </Link>{' '}
          <Link href="/blog/new" className="btn">
            Write a Post
          </Link>
        </div>
      </div>

      <Suspense fallback={<div className="skeleton" />}>
        <BlogResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function BlogResults({
  searchParams,
}: {
  searchParams: SP;
}) {
  const raw = await searchParams;

  const search =
    typeof raw.search === 'string' ? raw.search : '';

  const tag =
    typeof raw.tag === 'string' ? raw.tag : '';

  const requestedPage = Number(raw.page);
  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  const params = {
    search: search || undefined,
    tag: tag || undefined,
  };

  const query = new URLSearchParams({
    page: String(page),
    limit: '10',
  });

  if (search) query.set('search', search);
  if (tag) query.set('tag', tag);

  const res = await publicFetch<Paginated<BlogPost>>(
    `/api/posts?${query}`
  );

  return (
    <>
      <form
        className="form-inline card"
        method="get"
        role="search"
      >
        <div className="field">
          <label htmlFor="search">Search posts</label>
          <input
            id="search"
            name="search"
            defaultValue={search}
            maxLength={100}
            placeholder="Title, tag or author"
          />
        </div>

        <div className="field">
          <label htmlFor="tag">Filter by tag</label>
          <input
            id="tag"
            name="tag"
            defaultValue={tag}
            placeholder="e.g. egypt"
          />
        </div>

        <button className="btn" type="submit">
          Search
        </button>

        <Link href="/blog">Clear filters</Link>
      </form>

      <div style={{ marginTop: '1.25rem' }}>
        {!res.ok ? (
          <Alert>{res.message}</Alert>
        ) : res.data.items.length === 0 ? (
          <EmptyState
            title="No posts found"
            text="Try another keyword or remove your filters."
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
                    <Link href={`/authors/${post.author.id}`}>
                      {post.author.name}
                    </Link>
                    {' · '}
                    {new Date(
                      post.publishedAt
                    ).toLocaleDateString('en-GB')}
                  </p>

                  <p>{post.excerpt}</p>

                  <p>
                    {post.tags.map((tag) => (
                      <Link
                        className="badge"
                        key={tag}
                        href={`/tags/${encodeURIComponent(tag)}`}
                      >
                        #{tag}{' '}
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
              params={params}
            />
          </>
        )}
      </div>
    </>
  );
}
