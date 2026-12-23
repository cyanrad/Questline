const MINUTES = { w: 7 * 24 * 60, d: 24 * 60, h: 60, m: 1, s: 0 } as const;
type Unit = keyof typeof MINUTES;

/** What a bare number means right after another unit, as in "1h 30" or "2d 4". */
const NEXT: Record<Unit, Unit> = { w: 'd', d: 'h', h: 'm', m: 's', s: 's' };

const WORDS: Record<string, string> = {
  a: '1', an: '1', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8',
  nine: '9', ten: '10', eleven: '11', twelve: '12', half: '0.5', quarter: '0.25',
};

const UNIT = '(w(?:eeks?|ks?)?|d(?:ays?)?|h(?:ours?|rs?)?|m(?:inutes?|ins?|n)?|s(?:econds?|ecs?)?)(?![a-z])';
const CLOCK = new RegExp(`^(\\d+):([0-5]?\\d)(?::[0-5]?\\d(?:\\.\\d+)?)?(?![\\d:])\\s*(?:${UNIT})?`);
const AMOUNT = new RegExp(`^(\\d+\\.?\\d*|\\.\\d+)\\s*(?:${UNIT})?`);

/**
 * Reads a duration the way people write one and returns whole minutes, or null if it makes no sense.
 * Handles 90, 45m, 5h, 5:30, 5:30h, 1:30:00, 1h30, 1h 30m, 1.5h, 1,5h, 1½h, 1 1/2 hours, 1d, 1d 4h,
 * 2 weeks, "an hour and a half", "half an hour" and PT1H30M. Seconds are ignored, so 30s is 0.
 */
export function parseDuration(text: string): number | null {
  let s = simplify(text);
  if (!s) return null;

  let total = 0;
  let last: Unit | null = null;
  while (s) {
    let m = s.match(CLOCK);
    if (m) {
      // 5:30 is hours and minutes unless it says otherwise. 5:30m is minutes and seconds.
      const minutesFirst = m[3]?.[0] === 'm';
      if (last === 'h' || last === 'm' || last === 's' || (m[3] && !'hm'.includes(m[3][0]))) return null;
      total += minutesFirst ? Number(m[1]) : Number(m[1]) * 60 + Number(m[2]);
      last = minutesFirst ? 's' : 'm';
    } else {
      m = s.match(AMOUNT);
      if (!m) return null;
      const amount = Number(m[1]);
      const alone = last === null && m[0].length === s.length;
      let unit = m[2]?.[0] as Unit | undefined;
      if (!unit) {
        if (last) unit = NEXT[last];
        // A lone whole number is minutes. Nobody means one and a half minutes by 1.5, so that is hours.
        else if (alone) unit = Number.isInteger(amount) && !m[1].includes('.') ? 'm' : 'h';
        else return null;
      }
      total += amount * MINUTES[unit];
      last = unit;
    }
    s = s.slice(m[0].length).trimStart();
  }
  return Math.round(total);
}

/** Rewrites words, fractions and foreign punctuation as plain numbers and units. */
function simplify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^p(?=[\dt])/, '') // ISO 8601: P1DT2H, PT1H30M
    .replace(/t(?=\d)/g, ' ')
    .replace(/[’′]/g, "'")
    .replace(/''|["”″]/g, 's ')
    .replace(/'/g, 'm ')
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1') // 1,440
    .replace(/(\d),(?=\d)/g, '$1.') // 1,5
    .replace(/[½¼¾]/g, (c) => ({ '½': ' 1/2', '¼': ' 1/4', '¾': ' 3/4' })[c]!)
    .replace(/(?:(\d+)\s+)?(\d+)\s*\/\s*([1-9]\d*)/g, (_, whole, n, d) => String(Number(whole ?? 0) + n / d))
    .replace(/\b(half|quarter)\s+(?:an?|of\s+an?)\b/g, '$1')
    // "an hour and a half" means half of the unit just named.
    .replace(/\b([a-z]+|\d[\d.]*)\s*(weeks?|days?|hours?|hrs?|h)\s+and\s+a\s+(half|quarter)\b/g, '$1 $2 $3 $2')
    .replace(/\b([a-z]+|\d[\d.]*)\s+and\s+a\s+(half|quarter)\s+(weeks?|days?|hours?|hrs?)\b/g, '$1 $3 $2 $3')
    .replace(/\band\b|[&+,;]|(?<=[a-z])\.(?!\d)/g, ' ')
    .replace(/\b[a-z]+\b/g, (word) => WORDS[word] ?? word)
    .replace(/(\d)\s*-\s*(?=[a-z])/g, '$1 ') // 2-hour
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatDuration(minutes: number): string {
  const parts = [
    [Math.floor(minutes / MINUTES.d), 'd'],
    [Math.floor((minutes % MINUTES.d) / 60), 'h'],
    [minutes % 60, 'm'],
  ] as const;
  return parts.filter(([n]) => n).map(([n, unit]) => n + unit).join(' ') || '0m';
}
