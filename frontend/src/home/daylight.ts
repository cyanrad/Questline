export interface Daylight {
  sky: string;
  /** How dark the room is when its lamps are off, from 0 to 1. */
  dark: number;
  /** How much sun falls in through the window. */
  sun: number;
  stars: boolean;
}

// Hour, sky from top to bottom, darkness and sun. In between, one fades into the next.
const HOURS: [hour: number, top: string, bottom: string, dark: number, sun: number][] = [
  [0, '#0d1330', '#2b2f63', 0.5, 0],
  [5, '#1b2450', '#6a5a8f', 0.44, 0],
  [7, '#6f9fc4', '#f7bd8c', 0.16, 0.5],
  [10, '#7fc0d8', '#f3ecc4', 0, 1],
  [16, '#7fbdd4', '#f8dea0', 0, 0.9],
  [19, '#6a5f9c', '#f0925f', 0.22, 0.35],
  [21, '#1f2a58', '#5a4a82', 0.42, 0],
  [24, '#0d1330', '#2b2f63', 0.5, 0],
];

const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const parse = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => `rgb(${parse(a).map((v, i) => Math.round(blend(v, parse(b)[i], t))).join(' ')})`;

/** What the light is like at a time of day, given as hours since midnight. */
export function daylight(hour: number): Daylight {
  const next = Math.max(HOURS.findIndex(([at]) => at > hour), 1);
  const [a, b] = [HOURS[next - 1], HOURS[next]];
  const t = (hour - a[0]) / (b[0] - a[0]);
  const dark = blend(a[3], b[3], t);
  return { sky: `linear-gradient(${mix(a[1], b[1], t)}, ${mix(a[2], b[2], t)})`, dark, sun: blend(a[4], b[4], t), stars: dark > 0.36 };
}

export const now = (): Daylight => {
  const at = new Date();
  return daylight(at.getHours() + at.getMinutes() / 60);
};
