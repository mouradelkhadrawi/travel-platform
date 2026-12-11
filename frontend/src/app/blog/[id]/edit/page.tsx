
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { serverFetch } from '@/lib/server';
import { ServerError } from '@/components/ServerError';
import { PostEditor } from '../../PostEditor';

export const metadata: Metadata = {
  title: 'Edit Post',
};

type Params = Promise<{ id: string }>;

interface EditablePost {
  _id: string;
  title: string;
  body: string;
  tags: string[];
  status: 'DRAFT' | 'PUBLISHED';
  images: {
    _id: string;
    url: string;
  }[];
}

export default function EditPostPage({
  params,
}: {
  params: Params;
}) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <EditPost params={params} />
    </Suspense>
  );
}

async function EditPost({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;

  const res = await serverFetch<EditablePost>(
    `/api/posts/${id}`
  );

  if (!res.ok) {
    return (
      <ServerError
        status={res.status}
        message={res.message}
      />
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Edit Post</h1>

        <Link href="/blog/mine" className="btn btn-ghost">
          My Posts
        </Link>
      </div>

      <PostEditor initialPost={res.data} />
    </>
  );
}
