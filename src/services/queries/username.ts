import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import { checkUsernameAvailability } from '@/services/username.service';

/**
 * Availability of a normalized username. Never retried: the next keystroke asks
 * again. A checked name is not asked again while the page is open: the backend
 * checks it once more on submit.
 */
export function usernameAvailabilityQuery(username: string) {
  return queryOptions({
    queryKey: queryKeys.usernameAvailability(username),
    queryFn: () => checkUsernameAvailability(username),
    retry: false,
    staleTime: Infinity,
  });
}
