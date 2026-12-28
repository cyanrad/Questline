import type { Block, Change, Session } from '../../bindings/questline/core/planner/models.js';

export type { Block, Change, Session };
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const colors: Record<string, string> = {
  work: 'var(--vertical-work)', tech: 'var(--vertical-tech)', life: 'var(--vertical-life)',
  rest: 'var(--skill-teal)', travel: 'var(--text-soft)', meeting: 'var(--coin)', urgent: 'var(--danger)',
};

const pad = (n: number) => String(n).padStart(2, '0');
export const time = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const minute = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const localDay = (d: Date) => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Use noon and calendar arithmetic. A day containing a clock change needn't be 24 hours long.
export const date = (day: string) => new Date(day + 'T12:00:00');
export function plus(day: string, days: number): string {
  const d = date(day);
  d.setDate(d.getDate() + days);
  return localDay(d);
}
export const weekday = (day: string) => (date(day).getDay() + 6) % 7;
export const monday = (day: string) => plus(day, -weekday(day));
export const short = (day: string) => date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export const snap = (n: number) => Math.round(n / 5) * 5;

export function fresh(day: string, start: number, minutes = 30, taskId = 0): Block {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  return {
    id, day, start, minutes: Math.min(minutes, 1440 - start), taskId, title: '', note: '', color: 'rest',
    checkable: false, checked: false, series: '', cron: '', origin: '', until: '', minimum: 0, skipped: false,
  };
}

export const put = (block: Block): Change => ({ block, action: 'put' });
export const remove = (block: Block): Change => block.origin ? put({ ...block, skipped: true }) : { block, action: 'remove' };
export const end = (b: Pick<Block,'start' | 'minutes'>) => b.start + b.minutes;
export const range = (b: Pick<Block,'start' | 'minutes'>) => time(b.start) + '–' + time(end(b));

export function copyAt(group: Block[], day: string, start: number): Block[] {
  const ordered = [...group].sort((a,b) => a.day.localeCompare(b.day) || a.start - b.start);
  const first = ordered[0];
  if (!first) return [];
  const shift = clamp(start - first.start, -Math.min(...group.map(b => b.start)), 1440 - Math.max(...group.map(end)));
  const days = Math.round((date(day).getTime() - date(first.day).getTime()) / 86400000);
  return ordered.map(b => ({
    ...fresh(plus(b.day, days), b.start + shift, b.minutes, b.taskId),
    title: b.title, note: b.note, color: b.color, checkable: b.checkable,
  }));
}

// A long task can have several reservations. Only reserve the estimate still
// outstanding after measured time and sessions that haven't ended yet.
export function suggested(expected: number, measured: number, sessions: Session[], today: string, now: number): number {
  let left = expected - measured;
  for (const s of sessions) {
    if (s.day > today) left -= s.minutes;
    else if (s.day === today) left -= Math.max(0, end(s) - Math.max(now, s.start));
  }
  return clamp(Math.ceil((left > 0 ? left : Math.min(expected, 30)) / 5) * 5, 5, 1440);
}

export function place(b: Block, mode: 'move' | 'top' | 'bottom', day: string, delta: number): Block {
  if (mode === 'move') return { ...b, day, start: clamp(b.start + snap(delta), 0, 1440 - b.minutes) };
  if (mode === 'bottom') return { ...b, minutes: clamp(b.minutes + snap(delta), 5, 1440 - b.start) };
  const start = clamp(b.start + snap(delta), 0, end(b) - 5);
  return { ...b, start, minutes: end(b) - start };
}

// Widen each connected group separately. Equal endpoints share a lane.
// Count the union of occupied minutes so simultaneous reservations don't inflate the day.
export function layout(blocks: Block[]) {
  const items: { block: Block; lane: number; count: number }[] = [];
  let lanes: number[] = [];
  let from = 0, through = 0, occupied = 0;
  function close() {
    for (let i = from; i < items.length; i++) items[i].count = lanes.length;
    from = items.length;
    lanes = [];
  }
  for (const block of [...blocks].sort((a,b) => a.start - b.start || b.minutes - a.minutes || a.id.localeCompare(b.id))) {
    if (block.start >= through) close();
    let lane = lanes.findIndex(t => t <= block.start);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = end(block);
    occupied += Math.max(0, end(block) - Math.max(through, block.start));
    through = Math.max(through, end(block));
    items.push({ block, lane, count: 1 });
  }
  close();
  return { items, occupied };
}

export function weekly(start: number, days: number[]): string {
  return `${start % 60} ${Math.floor(start / 60)} * * ${days.length === 7 ? '*' : days.map(d => (d + 1) % 7).join(',')}`;
}

export function weekDays(cron: string): number[] | null {
  const parts = cron.trim().split(/\s+/);
  if (!/^\d+ \d+ \* \* (\*|[0-6](,[0-6])*)$/.test(parts.join(' '))) return null;
  return parts[4] === '*' ? [0,1,2,3,4,5,6] : parts[4].split(',').map(d => (+d + 6) % 7);
}
