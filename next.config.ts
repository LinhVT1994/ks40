import type { NextConfig } from "next";
import { notesHostRewrites } from "./src/features/notes/host";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The dev-only "N" badge sat on top of floating controls (the editor dock in Claude); errors still open the overlay.
  devIndicators: false,
  // Next 16 blocks dev assets/HMR for non-localhost origins; allow loopback IP, LAN IP and our domain.
  allowedDevOrigins: ['127.0.0.1', '192.168.1.60', 'lenote.dev', '*.lenote.dev', '*.trycloudflare.com'],
  outputFileTracingIncludes: { '/og/profile/*': ['./src/assets/fonts/*.ttf'], '/og/article/*': ['./src/assets/fonts/*.ttf'], '/og': ['./src/assets/fonts/*.ttf'] },
  // Cộng đồng moved: the old feed (/feed) is now /community.
  // notes.lenote.dev is served from /notes (see notesHostRewrites).
  async rewrites() {
    return { beforeFiles: notesHostRewrites(), afterFiles: [], fallback: [] };
  },
  async redirects() {
    return [
      { source: '/feed', destination: '/community', permanent: true },
      { source: '/feed/:path*', destination: '/community/:path*', permanent: true },
    ];
  },
  async headers() {
    const policy = (frameAncestors: string | null) => [
      "default-src 'self'",
      // Next hydration and the existing analytics snippet currently use inline scripts.
      `script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === 'development' ? "'unsafe-eval'" : ''} https://www.googletagmanager.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com`,
      "script-src-attr 'none'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      `connect-src 'self' https: ${process.env.NODE_ENV === 'development' ? 'ws: wss:' : ''}`,
      "frame-src 'self' https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
      "media-src 'self' blob: https:",
      // The Brain map runs its ForceAtlas2 layout in a worker built from a blob URL.
      "worker-src 'self' blob:",
      "object-src 'none'", "base-uri 'self'", "form-action 'self'", ...(frameAncestors ? [`frame-ancestors ${frameAncestors}`] : []),
    ].join('; ');
    const common = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
    ];
    return [
      { source: '/((?!embed/).*)', headers: [{ key: 'Content-Security-Policy', value: policy("'none'") }, { key: 'X-Frame-Options', value: 'DENY' }, ...common] },
      // The editor opened inside Claude (MCP Apps view → nested frame). Its parent is a sandboxed frame
      // with an opaque ("null") origin, which no frame-ancestors source matches, so there is none here.
      // That's safe: the page is useless without the short-lived editor token in its URL fragment,
      // which only whoever opened it holds.
      { source: '/embed/:path*', headers: [{ key: 'Content-Security-Policy', value: policy(null) }, ...common] },
    ];
  },
  output: 'standalone',
  images: {
    localPatterns: [
      { pathname: '/*' },
      { pathname: '/uploads/images/**' },
      { pathname: '/uploads/avatars/**' },
      { pathname: '/uploads/comments/**' },
    ],
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'unsplash.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: '**.googleusercontent.com' },
      { protocol: 'https', hostname: '**.githubusercontent.com' },
      { protocol: 'https', hostname: 'ui-avatars.com' },
      { protocol: 'https', hostname: 'api.dicebear.com' },
      { protocol: 'https', hostname: 'picsum.photos' },
      // Azure Blob Storage
      { protocol: 'https', hostname: '**.blob.core.windows.net' },
    ],
  },
};

export default nextConfig;
