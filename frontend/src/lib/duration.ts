/** Reads "90", "45m", "1h", "1h 30m", "1h30", "1.5h" or "1:30" as minutes. Returns null if it can't. */
export function parseDuration(text: string): number | null {
  const s = text.trim().toLowerCase();
  let minutes: number;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+)\s*(?:m|min|mins|minutes?)?$/))) minutes = Number(m[1]);
  else if ((m = s.match(/^(\d+):([0-5]\d)$/))) minutes = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = s.match(/^(\d*\.?\d+)\s*(?:h|hr|hrs|hours?)\s*(?:(\d+)\s*(?:m|min|mins|minutes?)?)?$/)))
    minutes = Math.round(Number(m[1]) * 60) + Number(m[2] ?? 0);
  else return null;
  return minutes > 0 ? minutes : null;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ');
}
