import { z } from 'zod';
import { installTextPolicy } from '@/lib/security/trustedScripts';

// Zod tries `new Function` to go faster, which the script rules refuse (ADR-0011).
z.config({ jitless: true });
// The tools of `next dev` write HTML from text, in the page itself.
if (process.env.NODE_ENV !== 'development') installTextPolicy();
