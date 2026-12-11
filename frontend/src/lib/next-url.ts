/** ACC-10: only allow redirects back to our own pages (blocks open-redirects like ?next=https://evil.com). */
export function safeNext(next: string | null | undefined, fallback = '/') {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}
