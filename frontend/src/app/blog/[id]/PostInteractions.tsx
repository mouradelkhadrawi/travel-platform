'use client';
import { ReportButton } from '@/components/ReportButton';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import {
  Alert,
  ConfirmButton,
  EmptyState,
  FieldError,
  Spinner,
} from '@/components/ui';

interface Comment {
  _id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string | null;
    name: string;
  };
}

interface PostData {
  likeCount: number;
  likedByMe: boolean;
  comments: Comment[];
}

export function PostInteractions({
  postId,
}: {
  postId: string;
}) {
  const { user, loading: authLoading } = useAuth();

  const [data, setData] = useState<PostData | null>(null);
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    const result = await apiFetch<PostData>(
      `/api/posts/${postId}`
    );
    setData(result);
  }, [postId]);

useEffect(() => {
  if (authLoading) return;

  let active = true;

  apiFetch<PostData>(`/api/posts/${postId}`)
    .then((result) => {
      if (active) {
        setData(result);
        setError('');
      }
    })
    .catch(() => {
      if (active) {
        setError('Could not load post interactions.');
      }
    });

  return () => {
    active = false;
  };
}, [postId, authLoading, user]);


  async function perform(
    action: () => Promise<unknown>,
    message: string
  ) {
    setBusy(true);
    setError('');
    setFieldError('');
    setSuccess('');

    try {
      await action();
      await load();
      setSuccess(message);
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.text);
        setFieldError(err.fieldErrors().content ?? '');
      } else {
        setError('Something went wrong. Please try again.');
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggleLike() {
    if (!data || busy) return;

    await perform(
      () =>
        apiFetch(`/api/posts/${postId}/like`, {
          method: data.likedByMe ? 'DELETE' : 'POST',
        }),
      data.likedByMe ? 'Like removed.' : 'Post liked.'
    );
  }

  async function addComment() {
    if (!content.trim()) {
      setFieldError('Comment cannot be empty.');
      return;
    }

    const ok = await perform(
      () =>
        apiFetch(`/api/posts/${postId}/comments`, {
          method: 'POST',
          body: { content: content.trim() },
        }),
      'Comment added successfully.'
    );

    if (ok) setContent('');
  }

  async function saveComment(id: string) {
    if (!editContent.trim()) {
      setFieldError('Comment cannot be empty.');
      return;
    }

    const ok = await perform(
      () =>
        apiFetch(`/api/comments/${id}`, {
          method: 'PATCH',
          body: { content: editContent.trim() },
        }),
      'Comment updated successfully.'
    );

    if (ok) setEditingId(null);
  }

  async function deleteComment(id: string) {
    await perform(
      () =>
        apiFetch(`/api/comments/${id}`, {
          method: 'DELETE',
        }),
      'Comment deleted successfully.'
    );
  }

  if (!data) {
    return error ? (
      <Alert>{error}</Alert>
    ) : (
      <Spinner text="Loading comments..." />
    );
  }

  const canInteract = user?.role === 'USER';
  const totalPages = Math.max(
    1,
    Math.ceil(data.comments.length / 10)
  );
  const currentPage = Math.min(page, totalPages);
  const comments = data.comments.slice(
    (currentPage - 1) * 10,
    currentPage * 10
  );

  return (
    <section className="card">
      <h2>Community</h2>

      {error && <Alert>{error}</Alert>}
      {success && (
        <Alert kind="success">{success}</Alert>
      )}

      <p>{data.likeCount} likes</p>

      {canInteract ? (
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={toggleLike}
        >
          {data.likedByMe ? 'Unlike' : 'Like'}
        </button>
      ) : !user ? (
        <Link href={`/login?next=/blog/${postId}`}>
          Log in to like or comment
        </Link>
      ) : null}

      <h2>Comments ({data.comments.length})</h2>

      {canInteract && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addComment();
          }}
        >
          <label htmlFor="comment">Write a comment</label>

          <textarea
            id="comment"
            value={content}
            maxLength={500}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Share your thoughts..."
            rows={4}
            required
          />

          {!editingId && <FieldError error={fieldError} />}

          <p className="small muted">
            {content.length}/500 characters
          </p>

          <button
            type="submit"
            className="btn"
            disabled={busy}
          >
            {busy ? 'Working...' : 'Add comment'}
          </button>
        </form>
      )}

      {comments.length === 0 && (
        <EmptyState
          title="No comments yet"
          text="Be the first to share your thoughts."
        />
      )}

      {comments.map((comment) => (
        <article className="card" key={comment._id}>
          <strong>{comment.author.name}</strong>

          <p className="small muted">
            {new Date(comment.createdAt).toLocaleDateString()}
          </p>

          {editingId === comment._id ? (
            <>
              <textarea
                aria-label="Edit comment"
                value={editContent}
                maxLength={500}
                onChange={(e) =>
                  setEditContent(e.target.value)
                }
              />

              <FieldError error={fieldError} />

              <button
                className="btn btn-sm"
                disabled={busy}
                onClick={() => saveComment(comment._id)}
              >
                Save
              </button>

              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setEditingId(null);
                  setFieldError('');
                }}
              >
                Cancel
              </button>
            </>
          ) : (
            <p>{comment.content}</p>
          )}

          {canInteract &&
            user._id === comment.author.id &&
            editingId !== comment._id && (
              <>
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setEditingId(comment._id);
                    setEditContent(comment.content);
                    setFieldError('');
                  }}
                >
                  Edit
                </button>

                <ConfirmButton
                  message="Delete this comment?"
                  onConfirm={() =>
                    deleteComment(comment._id)
                  }
                >
                  Delete
                </ConfirmButton>
              </>
            )}
          <ReportButton
  targetType="comment"
  targetId={comment._id}
/></article>
      ))}

      {totalPages > 1 && (
        <div>
          <button
            className="btn btn-sm"
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>

          <span> Page {currentPage} of {totalPages} </span>

          <button
            className="btn btn-sm"
            disabled={currentPage === totalPages}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
