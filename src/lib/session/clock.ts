/**
 * Time of the site's server, read from its answers. Signatures live for seconds and the
 * API renews only near the end of an access, so a phone with the wrong time would
 * otherwise be refused at every step.
 */

/** Smaller differences are the delay of the answer itself. */
const IGNORED_SECONDS = 2;

let differenceSeconds = 0;

/** Learns the difference between the clocks from the `Date` of an answer of this site. */
export function learnClock(response: Pick<Response, 'headers'>) {
  const sent = Date.parse(response.headers.get('date') ?? '');
  if (Number.isNaN(sent)) return;
  const difference = Math.round((sent - Date.now()) / 1000);
  differenceSeconds = Math.abs(difference) > IGNORED_SECONDS ? difference : 0;
}

/** Now, in UTC seconds, as the server sees it. */
export const serverNow = () => Math.floor(Date.now() / 1000) + differenceSeconds;
