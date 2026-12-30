/** Key of the simulated site only: it seals sessions that no real API knows. */
export const SESSION_COOKIE_KEYS_JSON = JSON.stringify({
  e2e: Buffer.alloc(32, 'simulated').toString('base64url'),
});
export const SESSION_COOKIE_ACTIVE_KID = 'e2e';
export const SESSION_ACTION_KEYS_JSON = JSON.stringify({
  e2e: Buffer.alloc(32, 'receipts').toString('base64url'),
});
export const SESSION_ACTION_ACTIVE_KID = 'e2e';
