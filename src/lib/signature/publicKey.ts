import { z } from 'zod';

/** 32 bytes in the only base64url spelling they have. */
export const thirtyTwoBytes = z
  .string()
  .regex(/^[\w-]{43}$/)
  .refine((value) => Buffer.from(value, 'base64url').toString('base64url') === value);

/** Public half of a browser key: no private part, address of keys or extra field. */
export const publicKeySchema = z.strictObject({
  kty: z.literal('EC'),
  crv: z.literal('P-256'),
  x: thirtyTwoBytes,
  y: thirtyTwoBytes,
});
