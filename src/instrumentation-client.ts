import { z } from 'zod';
import { installTextPolicy } from '@/lib/security/trustedScripts';

// Zod tries `new Function` to go faster, which the script rules refuse (ADR-0011).
z.config({ jitless: true });
installTextPolicy();
