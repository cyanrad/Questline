import { formatDuration } from '../lib/duration.ts';

const MINUTE = 60_000;
const HOUR = 60;

/** How long a reward stays locked, or nothing if it is open. Minutes only matter in the last hour. */
export function lockedFor(until: number, now = Date.now()): string {
  const minutes = Math.ceil((until - now) / MINUTE);
  if (minutes <= 0) return '';
  return formatDuration(minutes > HOUR ? Math.ceil(minutes / HOUR) * HOUR : minutes);
}
