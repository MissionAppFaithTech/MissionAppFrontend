import { createHash } from 'node:crypto';

const PROOF_BYTES = 32;
/** 32 random bytes in base64url, always 43 characters. */
const PROOF_PATTERN = /^[\w-]{43}$/;

/** Browser secret created at sign-in. It never changes and never leaves this server as is. */
export function newProof(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(PROOF_BYTES))).toString('base64url');
}

/** What the API receives instead of the proof. `null` for a value this server did not create. */
export function proofDigest(proof: string): string | null {
  return PROOF_PATTERN.test(proof) ? createHash('sha256').update(proof).digest('base64url') : null;
}
