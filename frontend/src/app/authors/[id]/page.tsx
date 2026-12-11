
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { cacheLife, cacheTag } from 'next/cache';
import { notFound } from 'next/navigation';
import { publicFetch } from '@/lib/server';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import type { Paginated } from '@/lib/types';

interface AuthorPost {
  _id: string;
  title: string;
  excerpt: string;
  tags: string[];
  publishedAt: string;
  likeCount: number;
  commentCount: number;
}

interface AuthorItinerary {
  _id: string;
  title: string;
  countries: string[];
  cities: string[];
  dayCount: number;
  cloneCount: number;
  updatedAt: string;
}

interface AuthorProfile {
  id: string;
  name: string;
  joinedAt: string;
  posts: Paginated<AuthorPost>;
  itineraries: Paginated<AuthorItinerary>;
}

type Params = Promise<{ id: string }>;

type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

async function getAuthor(id: string, page: number) {
  'use cache';

  cacheLife('minutes');
  cacheTag(`author-${id}`);

  return publicFetch<AuthorProfile>(
    `/api/authors/${id}?page=${page}&limit=10`
  );
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { id } = await params;

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return { title: 'Author not found' };
  }

  try {
    const res = await getAuthor(id, 1);

    if (res.ok) {
      return {
        title: `${res.data.name} | Author`,
        description:
          `Discover travel stories and itineraries by ${res.data.name}.`,
      };
    }
  } catch {
    return { title: 'Author Profile' };
  }

  return { title: 'Author Profile' };
}

export default function AuthorPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <AuthorContent
        params={params}
        searchParams={searchParams}
      />
    </Suspense>
  );
}

async function AuthorContent({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { id } = await params;
  const raw = await searchParams;

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    notFound();
  }

  const requestedPage = Number(raw.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage > 0
      ? requestedPage
      : 1;

  const res = await getAuthor(id, page);

  if (!res.ok) {
    if (res.status === 404) {
      notFound();
    }

    return (
      <>
        <h1>Author Profile</h1>
        <Alert>{res.message}</Alert>
        <Link href="/blog">Back to Blog</Link>
      </>
    );
  }

  const author = res.data;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{author.name}</h1>

          <p className="muted">
            Member since{' '}
            {new Date(
              author.joinedAt
            ).toLocaleDateString('en-GB')}
          </p>

          <p>
            {author.posts.total} published posts ·{' '}
            {author.itineraries.total} public itineraries
          </p>
        </div>

        <Link href="/blog" className="btn btn-ghost">
          Back to Blog
        </Link>
      </div>

      <section>
        <h2>Published Blog Posts</h2>

        {author.posts.items.length === 0 ? (
          <EmptyState
            title="No posts on this page"
            text="There are no published posts to display."
          />
        ) : (
          <div className="grid">
            {author.posts.items.map((post) => (
              <article className="card" key={post._id}>
                <h3>
                  <Link href={`/blog/${post._id}`}>
                    {post.title}
                  </Link>
                </h3>

                <p className="muted small">
                  {new Date(
                    post.publishedAt
                  ).toLocaleDateString('en-GB')}
                </p>

                <p>{post.excerpt}</p>

                <p>
                  {post.tags.map((tag) => (
                    <Link
                      key={tag}
                      className="badge"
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
        )}
      </section>

      <section style={{ marginTop: '2rem' }}>
        <h2>Public Itineraries</h2>

        {author.itineraries.items.length === 0 ? (
          <EmptyState
            title="No itineraries on this page"
            text="There are no public itineraries to display."
          />
        ) : (
          <div className="grid">
            {author.itineraries.items.map((item) => (
              <article className="card" key={item._id}>
                <h3>
                  <Link href={`/itineraries/${item._id}`}>
                    {item.title}
                  </Link>
                </h3>

                <p>{item.countries.join(', ')}</p>

                <p className="muted">
                  Cities: {item.cities.join(', ')}
                </p>

                <p>
                  {item.dayCount} days ·{' '}
                  {item.cloneCount} clones
                </p>

                <Link href={`/itineraries/${item._id}`}>
                  View Itinerary
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      <Pagination
        page={page}
        totalPages={Math.max(
          author.posts.totalPages,
          author.itineraries.totalPages
        )}
        params={{}}
      />
    </>
  );
}
