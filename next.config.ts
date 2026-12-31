import type { NextConfig } from 'next';
import path from 'path';

const isDev = process.env.NODE_ENV === 'development';

/** Script rules are in `src/proxy.ts`: they change on each visit (ADR-0011). */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // For browsers that do not know `frame-ancestors`.
  { key: 'X-Frame-Options', value: 'DENY' },
  // YouTube refuses to play without knowing which site shows the video.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: [
      'camera=()',
      'microphone=()',
      'geolocation=()',
      'payment=()',
      'usb=()',
      'serial=()',
      'bluetooth=()',
      'browsing-topics=()',
    ].join(', '),
  },
];

const nextConfig: NextConfig = {
  // Only for the Docker image (ADR-0015): a folder with the server and just what it uses.
  // `next start`, which the tests use, does not serve this kind of build.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // Server-first rendering (ADR-0005): `use cache` + `cacheLife` replace the
  // route segment configs (`revalidate`, `dynamic`).
  cacheComponents: true,
  // A `<Link>` prefetches the route's shared App Shell (static + cached parts);
  // URL-specific content streams in after navigation. No `prefetch={true}`
  // links needed migrating (2026-11-03).
  partialPrefetching: true,
  // Dev logs print every Server Function's arguments, including the password
  // passed to `loginAction`. Keep secrets out of the terminal.
  logging: {
    serverFunctions: false,
  },
  cacheLife: {
    // Public pages shared by every visitor (ADR-0004): same 300 s window the
    // routes used with `revalidate = 300`, refreshed at once by `updateTag`.
    public: {
      stale: 300,
      revalidate: 300,
      expire: 60 * 60 * 24,
    },
    // A username without a public profile: it may be approved at any moment, on
    // the API, with nothing to expire the tag here.
    missingProfile: {
      stale: 30,
      revalidate: 15,
      expire: 300,
    },
    // Catalog searches (agencies, faith communities; backend ADR-0041): the
    // catalogs change rarely and a new item expires the tag at once (`updateTag`),
    // so a search is served from the cache for 10 minutes before revalidating.
    catalog: {
      stale: 300,
      revalidate: 600,
      expire: 60 * 60 * 24,
    },
  },
  turbopack: {
    root: path.resolve(__dirname),
  },
  images: {
    // Avoid serving stale optimized images after replacing files in public/
    minimumCacheTTL: isDev ? 0 : 14400,
  },
  async redirects() {
    return [
      {
        source: '/profile',
        destination: '/profile/about',
        permanent: false,
      },
      {
        source: '/profile/supporter',
        destination: '/profile/supporter/missionaries',
        permanent: false,
      },
      // One public profile for everyone (RF 1.4): the old supporter view's address
      // keeps working for bookmarks and shared links (308).
      {
        source: '/profile/missionary/:username',
        destination: '/user/:username',
        permanent: true,
      },
    ];
  },
  async headers() {
    const noStore = [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }];
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // The address carries the one-time token of the link sent by e-mail.
      { source: '/reset-password', headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }] },
      ...(isDev
        ? [
            { source: '/landing-page/:path*', headers: noStore },
            { source: '/icons/:path*', headers: noStore },
            { source: '/images/:path*', headers: noStore },
            { source: '/logos/:path*', headers: noStore },
          ]
        : []),
    ];
  },
};

export default nextConfig;
