'use client';

import { Suspense } from 'react';
import Box from '@mui/material/Box';
import Image from 'next/image';
import Link from 'next/link';
import { homePathForRole } from '@/lib/auth/rbac';
import { useSession } from '@/components/auth/SessionProvider';

/** Sends each person to their own start page (`api/auth/home`). */
const ASK_SERVER = '/api/auth/home';

const LOGO_PATHS = {
  light: '/logos/logo_light.PNG',
  dark: '/logos/logo_dark.PNG',
} as const;

type LogoSize = 'sm' | 'md' | 'lg' | 'xl';
type LogoVariant = 'auto' | 'light' | 'dark';

type LogoProps = {
  /** Defaults to the user's home: role home when logged in, the landing page otherwise. */
  href?: string;
  size?: LogoSize;
  /** `auto` follows light/dark theme. Use `dark` on gradient navbar. */
  variant?: LogoVariant;
};

/** Altura visual + largura máxima — logo empilhada precisa de largura na navbar. */
const sizes: Record<LogoSize, { height: number; maxWidth: number }> = {
  sm: { height: 36, maxWidth: 112 },
  md: { height: 44, maxWidth: 140 },
  lg: { height: 52, maxWidth: 168 },
  xl: { height: 80, maxWidth: 240 },
};

function resolveSize(size?: string): LogoSize {
  if (size && size in sizes) {
    return size as LogoSize;
  }
  return 'md';
}

/** Role home for a logged-in user (RBAC), the landing page for visitors. */
function SessionHomeLogo(props: Omit<LogoProps, 'href'>) {
  const session = useSession();
  if (session.status === 'unknown') return <LogoMark {...props} href={ASK_SERVER} />;
  const href = session.status === 'authenticated' ? homePathForRole(session.role) : '/';
  return <LogoMark {...props} href={href} />;
}

export default function Logo({ href, ...props }: LogoProps) {
  if (href) return <LogoMark {...props} href={href} />;

  // The session streams from the server (ADR-0005); until it arrives the mark
  // links to the landing page, which is also right for visitors.
  return (
    <Suspense fallback={<LogoMark {...props} href="/" />}>
      <SessionHomeLogo {...props} />
    </Suspense>
  );
}

/** Always a link: `Logo` resolves the destination (explicit, role home or landing). */
function LogoMark({ href, size, variant = 'auto' }: LogoProps & { href: string }) {
  const resolvedSize = resolveSize(size);
  const { height, maxWidth } = sizes[resolvedSize];

  const renderImage = (src: string) => (
    <Image src={src} alt="Mission App" width={280} height={280} preload={resolvedSize !== 'sm'} />
  );

  /**
   * `auto` renders both marks and lets CSS pick one.
   *
   * Choosing in JS meant the server always emitted the light logo, so the dark
   * theme showed a navy wordmark on a navy ground until hydration caught up —
   * the last piece of the theme flash.
   */
  const image =
    variant === 'auto' ? (
      <>
        <Box sx={{ lineHeight: 0, display: 'block', '.dark &': { display: 'none' } }}>
          {renderImage(LOGO_PATHS.light)}
        </Box>
        <Box sx={{ lineHeight: 0, display: 'none', '.dark &': { display: 'block' } }}>
          {renderImage(LOGO_PATHS.dark)}
        </Box>
      </>
    ) : (
      renderImage(variant === 'dark' ? LOGO_PATHS.dark : LOGO_PATHS.light)
    );

  return (
    <Box
      // The server's answer is a redirect, so the browser follows it by itself.
      component={href === ASK_SERVER ? 'a' : Link}
      href={href}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        textDecoration: 'none',
        lineHeight: 0,
        flexShrink: 0,
        '& img': { display: 'block', height, width: 'auto', maxWidth, objectFit: 'contain' },
      }}
    >
      {image}
    </Box>
  );
}
