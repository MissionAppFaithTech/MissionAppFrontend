/**
 * Waits for every operation, then returns the results or throws the first
 * failure in list order. Use it instead of `Promise.all`, which gives up on the
 * other operations at the first failure: they keep running with nobody looking.
 *
 * The error is rethrown untouched, so Next.js still recognises its own
 * (`notFound()`, `redirect()`).
 *
 * @param operations Independent operations, already started.
 * @returns The results, in the same order.
 * @example
 * const [profile, posts] = await settleAll([getProfile(id), getPosts(id)]);
 */
export async function settleAll<const Operations extends readonly unknown[]>(
  operations: Operations
): Promise<{ -readonly [Index in keyof Operations]: Awaited<Operations[Index]> }> {
  const results = await Promise.allSettled(operations);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;

  // `map` loses the tuple type; order and length are the same.
  return results.map((result) => (result as PromiseFulfilledResult<unknown>).value) as {
    -readonly [Index in keyof Operations]: Awaited<Operations[Index]>;
  };
}
