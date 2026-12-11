
import type { Metadata } from 'next';
import Link from 'next/link';
import { PostEditor } from '../PostEditor';

export const metadata: Metadata = {
  title: 'Write a Post',
};

export default function NewPostPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Write a Post</h1>
          <p className="muted">
            Share your travel experiences with the community.
          </p>
        </div>

        <Link href="/blog" className="btn btn-ghost">
          Back to Blog
        </Link>
      </div>

      <PostEditor />
    </>
  );
}
