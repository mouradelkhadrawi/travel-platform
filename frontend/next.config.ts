import type { NextConfig } from 'next';

/**
 * The browser only ever talks to the Next.js server (one origin), and Next.js forwards
 * /api/* and /uploads/* to the NestJS backend. Benefits: the backend's httpOnly auth cookies
 * work without cross-site cookie/CORS problems (ACC-19), and the backend URL stays server-side.
 */
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://localhost:3000';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${BACKEND_URL}/api/:path*` },
      { source: '/uploads/:path*', destination: `${BACKEND_URL}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
