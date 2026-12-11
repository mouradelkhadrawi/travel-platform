
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import {
  Alert,
  FieldError,
  ConfirmButton,
  Spinner,
} from '@/components/ui';

interface PostImage {
  _id: string;
  url: string;
}

interface EditablePost {
  _id: string;
  title: string;
  body: string;
  tags: string[];
  status: 'DRAFT' | 'PUBLISHED';
  images: PostImage[];
}

export function PostEditor({
  initialPost,
}: {
  initialPost?: EditablePost;
}) {
  const router = useRouter();
  const { user, loading } = useAuth();

  const [postId, setPostId] = useState(
    initialPost?._id ?? ''
  );
  const [title, setTitle] = useState(
    initialPost?.title ?? ''
  );
  const [body, setBody] = useState(
    initialPost?.body ?? ''
  );
  const [tags, setTags] = useState(
    initialPost?.tags.join(', ') ?? ''
  );
  const [images, setImages] = useState<PostImage[]>(
    initialPost?.images ?? []
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [errors, setErrors] = useState<
    Record<string, string>
  >({});

  function clearMessages() {
    setError('');
    setSuccess('');
    setErrors({});
  }

  function handleError(err: unknown) {
    if (err instanceof ApiError) {
      setError(err.text);
      setErrors(err.fieldErrors());
    } else {
      setError('Something went wrong. Please try again.');
    }
  }

  async function savePost(
    status: 'DRAFT' | 'PUBLISHED'
  ) {
    if (busy) return;

    clearMessages();

    const tagList = [
      ...new Set(
        tags
          .split(',')
          .map((tag) => tag.trim().toLowerCase())
          .filter(Boolean)
      ),
    ];

    const validation: Record<string, string> = {};

    if (!title.trim()) {
      validation.title = 'Title is required.';
    }

    if (!body.trim()) {
      validation.body = 'Post content is required.';
    }

    if (tagList.length > 5) {
      validation.tags = 'You can add at most 5 tags.';
    }

    if (tagList.some((tag) => tag.length > 30)) {
      validation.tags =
        'Each tag must be at most 30 characters.';
    }

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setBusy(true);

    try {
      const result = await apiFetch<EditablePost>(
        postId ? `/api/posts/${postId}` : '/api/posts',
        {
          method: postId ? 'PATCH' : 'POST',
          body: {
            title: title.trim(),
            body: body.trim(),
            tags: tagList,
            status,
          },
        }
      );

      setPostId(result._id);
      setImages(result.images ?? []);

      setSuccess(
        status === 'DRAFT'
          ? 'Draft saved successfully.'
          : 'Post published successfully.'
      );
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function uploadImage(file: File) {
    if (!postId || busy) return;

    clearMessages();

    if (images.length >= 5) {
      setErrors({ file: 'Maximum 5 images allowed.' });
      return;
    }

    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setErrors({ file: 'Only JPG and PNG are allowed.' });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrors({ file: 'Image must be at most 5 MB.' });
      return;
    }

    setBusy(true);

    try {
      const form = new FormData();
      form.append('file', file);

      const result = await apiFetch<EditablePost>(
        `/api/posts/${postId}/images`,
        {
          method: 'POST',
          body: form,
        }
      );

      setImages(result.images);
      setSuccess('Image uploaded successfully.');
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function removeImage(imageId: string) {
    if (busy) return;

    clearMessages();
    setBusy(true);

    try {
      const result = await apiFetch<EditablePost>(
        `/api/posts/${postId}/images/${imageId}`,
        { method: 'DELETE' }
      );

      setImages(result.images);
      setSuccess('Image removed successfully.');
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function deletePost() {
    if (busy) return;

    clearMessages();
    setBusy(true);

    try {
      await apiFetch(`/api/posts/${postId}`, {
        method: 'DELETE',
      });

      router.push('/blog/mine');
      router.refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <Spinner />;
  }

  if (!user) {
    return (
      <Alert kind="info">
        Please{' '}
        <Link
          href={`/login?next=${encodeURIComponent(
            initialPost
              ? `/blog/${initialPost._id}/edit`
              : '/blog/new'
          )}`}
        >
          log in
        </Link>{' '}
        to write a post.
      </Alert>
    );
  }

  if (user.role !== 'USER') {
    return <Alert>Only travellers can write posts.</Alert>;
  }

  return (
    <section className="card">
      {error && <Alert>{error}</Alert>}

      {success && (
        <Alert kind="success">{success}</Alert>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void savePost('PUBLISHED');
        }}
      >
        <div className="field">
          <label htmlFor="title">Post title</label>

          <input
            id="title"
            value={title}
            maxLength={150}
            required
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Three days in Cairo"
          />

          <FieldError error={errors.title} />

          <p className="small muted">
            {title.length}/150 characters
          </p>
        </div>

        <div className="field">
          <label htmlFor="body">Post content</label>

          <textarea
            id="body"
            value={body}
            maxLength={50000}
            rows={12}
            required
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share your travel experience..."
          />

          <FieldError error={errors.body} />

          <p className="small muted">
            {body.length}/50000 characters
          </p>
        </div>

        <div className="field">
          <label htmlFor="tags">Tags</label>

          <input
            id="tags"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="egypt, cairo, travel"
          />

          <p className="small muted">
            Separate tags with commas. Maximum 5 tags.
          </p>

          <FieldError error={errors.tags} />
        </div>

        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => savePost('DRAFT')}
        >
          Save Draft
        </button>{' '}

        <button
          type="submit"
          className="btn"
          disabled={busy}
        >
          {busy ? 'Working...' : 'Publish Post'}
        </button>
      </form>

      <hr />

      <h2>Post images ({images.length}/5)</h2>

      {!postId ? (
        <p className="muted">
          Save your draft before uploading images.
        </p>
      ) : (
        <>
          <div className="field">
            <label htmlFor="image">Upload an image</label>

            <input
              id="image"
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy || images.length >= 5}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadImage(file);
                e.target.value = '';
              }}
            />

            <FieldError error={errors.file} />

            <p className="small muted">
              JPG or PNG. Maximum 5 MB per image.
            </p>
          </div>

          {images.map((image, index) => (
            <div className="card" key={image._id}>
              <a
                href={image.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                View image {index + 1}
              </a>{' '}

              {!busy && (
                <ConfirmButton
                  message="Remove this image?"
                  onConfirm={() => removeImage(image._id)}
                >
                  Remove
                </ConfirmButton>
              )}
            </div>
          ))}

          {!busy && (
            <ConfirmButton
              message="Permanently delete this post?"
              onConfirm={deletePost}
            >
              Delete Post
            </ConfirmButton>
          )}
        </>
      )}

      <p>
        <Link href="/blog/mine">Back to My Posts</Link>
      </p>
    </section>
  );
}
