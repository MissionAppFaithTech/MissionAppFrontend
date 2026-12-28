const isProd = process.env.NODE_ENV === 'production';

/** Shared by every cookie this server sets (ADR-0010). */
export const authCookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: 'lax' as const,
  path: '/',
};
