/* eslint-disable @next/next/no-img-element -- blog images are served through the backend uploads rewrite */
import { ReportButton } from '@/components/ReportButton';
import { PostInteractions } from './PostInteractions';
import type { Metadata } from 'next';
import { cacheLife, cacheTag } from 'next/cache';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { publicFetch } from '@/lib/server';

type Params = Promise<{ id: string }>;

interface BlogPost {
  _id: string;
  title: string;
  body: string;
  author: {
    id: string;
    name: string;
  };
  publishedAt: string;
  tags: string[];
  images: {
  _id: string;
  url: string;
}[];
likeCount: number;
commentCount: number;
}

async function getPublicPost(
  id: string
): Promise<BlogPost | null> {
  'use cache';

  cacheLife('minutes');
  cacheTag(`post-${id}`);

  if (!/^[a-f0-9]{24}$/i.test(id)) {
    return null;
  }

  const res = await publicFetch<BlogPost>(
    `/api/posts/${id}`
  );

  if (res.ok) return res.data;

  if (res.status === 404 || res.status === 400) {
    return null;
  }

  throw new Error(res.message);
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { id } = await params;

  const post = await getPublicPost(id).catch(
    () => null
  );

  if (!post) {
    return { title: 'Blog Post' };
  }

  return {
    title: post.title,
    description: post.body?.slice(0, 160),
    openGraph: {
      title: post.title,
      type: 'article',
    },
  };
}

export default function BlogPostPage({
  params,
}: {
  params: Params;
}) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <PostDetail params={params} />
    </Suspense>
  );
}

async function PostDetail({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;
  const post = await getPublicPost(id);

  if (!post) notFound();

  return (
    <>
      <p>
        <Link href="/blog">← Back to Blog</Link>
      </p>

      <article className="card">
        <h1>{post.title}</h1>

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

        <div style={{ whiteSpace: 'pre-wrap' }}>
          {post.body}
        </div>
        {post.images?.length > 0 && (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
      gap: '1rem',
      margin: '1rem 0',
    }}
  >
    {post.images.map((image, index) => (
      <img
        key={image._id}
        src={image.url}
        alt={`${post.title} - Image ${index + 1}`}
        style={{
          width: '100%',
          borderRadius: '8px',
          objectFit: 'cover',
        }}
      />
    ))}
  </div>
)}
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
         <ReportButton
  targetType="post"
  targetId={post._id}
/></article>
      <PostInteractions postId={post._id} />
    </>
  );
}