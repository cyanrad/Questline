import { parseDuration } from './duration.ts';

export interface Timer {
  timerMs: number;
  runningSince: number | null;
}

/** What a timer shows, in milliseconds. */
export const elapsed = (t: Timer, now: number): number => t.timerMs + (t.runningSince === null ? 0 : Math.max(now - t.runningSince, 0));

/** The duration a task gets if it is finished now. Go rounds the same way, and has the last word. */
export const timerMinutes = (t: Timer, now: number): number => Math.round(elapsed(t, now) / 60_000);

/** 0:07, 12:40 or 26:05:09. Hours go on counting, because work isn't measured in days. */
export function formatClock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, String(seconds % 60).padStart(2, '0')];
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/**
 * Reads minutes back from what was typed into a timer, or null if it makes no sense. 12:40 is minutes and seconds
 * here, as the timer itself shows it. Anything else is read like every other duration.
 */
export function parseTimer(text: string): number | null {
  const m = text.trim().match(/^(?:(\d+):([0-5]\d)|(\d+)):([0-5]\d)$/);
  if (!m) return parseDuration(text);
  return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? m[3]) + Number(m[4]) / 60);
}
