import type { Block, Change, Habit, Session, View } from '../../bindings/questline/core/planner/models.js';

export type { Block, Change, Habit, Session, View };

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Everything snaps to this many minutes. */
export const STEP = 5;
const FULL_DAY = 1440;

/** What time can be for when it isn't for a task, and its color. */
export const KINDS: Record<string, string> = {
  rest: 'var(--skill-teal)', travel: 'var(--text-soft)', meeting: 'var(--coin)',
  life: 'var(--vertical-life)', work: 'var(--vertical-work)', tech: 'var(--vertical-tech)',
};
/** Blocks from the first version can also be urgent. Now that is what the importance of a task is for. */
export const toneOfKind = (kind: string): string => KINDS[kind] ?? 'var(--danger)';

const pad = (n: number) => String(n).padStart(2, '0');
export const time = (m: number): string => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const moment = (d: Date): string => `${localDay(d)}T${time(minute(d))}`;
export const minute = (d: Date): number => d.getHours() * 60 + d.getMinutes();
export const localDay = (d: Date): string => `${String(d.getFullYear()).padStart(4, '0')}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Noon, because a day on which the clocks change doesn't have 24 hours. */
export const date = (day: string): Date => new Date(day + 'T12:00:00');

export function plus(day: string, days: number): string {
  const d = date(day);
  d.setDate(d.getDate() + days);
  return localDay(d);
}

export const weekday = (day: string): number => (date(day).getDay() + 6) % 7;
export const monday = (day: string): string => plus(day, -weekday(day));
export const short = (day: string): string => date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
export const snap = (n: number): number => Math.round(n / STEP) * STEP;

/** A day the way somebody would say it: today, tomorrow, a weekday while that is clear, or a date. */
export function spoken(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === plus(today, 1)) return 'Tomorrow';
  return day > today && day < plus(today, 7) ? DAYS[weekday(day)] : short(day);
}

/** Reads 9, 930, 9:30, 9.30, 2pm or 2:30 pm as minutes, or null if it makes no sense. */
export function parseClock(text: string): number | null {
  const m = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h ]?([0-5]\d))?\s*([ap])?\.?m?\.?$/);
  if (!m) return null;
  let hours = Number(m[1]);
  if (m[3]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (m[3] === 'p' ? 12 : 0);
  }
  const all = snap(hours * 60 + Number(m[2] ?? 0));
  return all <= FULL_DAY ? all : null;
}

const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');

export function fresh(day: string, start: number, minutes = 30, taskId = 0): Block {
  return {
    id: newId(), day, start, minutes: Math.min(minutes, FULL_DAY - start), taskId, title: '', note: '', color: 'rest',
    checkable: false, checked: false, series: '', cron: '', origin: '', until: '', minimum: 0, skipped: false,
  };
}

export const put = (block: Block): Change => ({ block, action: 'put' });
/** Forgets a block. An occurrence of a repeat then follows it again. */
export const forget = (block: Block): Change => ({ block, action: 'remove' });
/** Takes a block out of the calendar. An occurrence has to be remembered as gone, or its repeat brings it back. */
export const remove = (block: Block): Change => (block.origin ? put({ ...block, skipped: true }) : forget(block));

export const end = (b: Pick<Block, 'start' | 'minutes'>): number => b.start + b.minutes;
export const range = (b: Pick<Block, 'start' | 'minutes'>): string => `${time(b.start)}-${time(end(b))}`;

/** What the blocks will be once the server has said yes. Changes to a repeat are its business alone. */
export function foresee(blocks: Block[], changes: Change[]): Block[] {
  const list = new Map(blocks.map((b) => [b.id, b]));
  for (const { action, block } of changes) {
    if (action === 'revise' || action === 'stop') return blocks;
    if (block.cron) continue;
    if (action === 'remove' || block.skipped) list.delete(block.id);
    else list.set(block.id, block);
  }
  return [...list.values()];
}

/** What a plan would do to a week, given that week as it is and as it would be. */
export interface Outlook {
  /** The blocks that it would put there. They have ids of their own, because some are also still where they were. */
  proposed: Block[];
  /** The blocks that would go away from where they are. */
  leaving: Set<string>;
}

const place = (b: Block): string => `${b.day} ${b.start} ${b.minutes}`;
const looks = (b: Block): string => JSON.stringify([place(b), b.taskId, b.title, b.note, b.color, b.checkable, b.checked]);

export function outlook(before: Block[], after: Block[]): Outlook {
  const now = new Map(before.map((b) => [b.id, looks(b)]));
  const then = new Map(after.map((b) => [b.id, looks(b)]));
  return {
    proposed: after.filter((b) => now.get(b.id) !== looks(b)).map((b) => ({ ...b, id: `plan:${b.id}` })),
    leaving: new Set(before.filter((b) => then.get(b.id) !== looks(b)).map((b) => b.id)),
  };
}

/** Everything of a day in the order in which it is drawn. What leaves lies below, unless something new covers it. */
export function layers(blocks: Block[], { proposed, leaving }: Outlook, day: string): ReturnType<typeof layout> {
  const mine = blocks.filter((b) => b.day === day);
  const coming = proposed.filter((b) => b.day === day);
  const covered = new Set(coming.map(place));
  return [
    ...layout(mine.filter((b) => leaving.has(b.id) && !covered.has(place(b)))),
    ...layout([...mine.filter((b) => !leaving.has(b.id)), ...coming]),
  ];
}

export function copyAt(group: Block[], day: string, start: number): Block[] {
  const ordered = [...group].sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
  const first = ordered[0];
  if (!first) return [];
  const { days, minutes } = shift(ordered, first, day, start - first.start);
  return ordered.map((b) => ({
    ...fresh(plus(b.day, days), b.start + minutes, b.minutes, b.taskId), title: b.title, note: b.note, color: b.color,
  }));
}

/** How far a group can move together, so that all of it stays within its days. */
function shift(group: Block[], lead: Block, day: string, by: number): { days: number; minutes: number } {
  return {
    days: Math.round((date(day).getTime() - date(lead.day).getTime()) / 86_400_000),
    minutes: clamp(snap(by), -Math.min(...group.map((b) => b.start)), FULL_DAY - Math.max(...group.map(end))),
  };
}

/** Carries blocks along with the one that is being dragged. */
export function carry(group: Block[], lead: Block, day: string, by: number): Block[] {
  const { days, minutes } = shift(group, lead, day, by);
  return group.map((b) => ({ ...b, day: plus(b.day, days), start: b.start + minutes }));
}

export function stretch(b: Block, edge: 'top' | 'bottom', by: number): Block {
  if (edge === 'bottom') return { ...b, minutes: clamp(b.minutes + snap(by), STEP, FULL_DAY - b.start) };
  const start = clamp(b.start + snap(by), 0, end(b) - STEP);
  return { ...b, start, minutes: end(b) - start };
}

/** How much of the time that is set aside for a task went by. Go counts the same way, and has the last word. */
export function spent(sessions: Session[] | undefined, today: string, now: number): number {
  return (sessions ?? []).reduce((n, s) => n + (s.day < today ? s.minutes : s.day === today ? clamp(now - s.start, 0, s.minutes) : 0), 0);
}

/** How long somebody worked on an unfinished task. Unless it is in progress, the sessions that went by were missed. */
export function worked(task: { status: string; spentMinutes: number | null }, sessions: Session[] | undefined, today: string, now: number): number {
  return task.spentMinutes ?? (task.status === 'in_progress' ? spent(sessions, today, now) : 0);
}

/**
 * How long the next session of a task should be: what is left of its estimate after the time it already took and
 * the sessions that are still ahead.
 */
export function remaining(expected: number, worked: number, sessions: Session[], today: string, now: number): number {
  let left = expected - worked;
  for (const s of sessions) {
    if (s.day > today) left -= s.minutes;
    else if (s.day === today) left -= Math.max(0, end(s) - Math.max(now, s.start));
  }
  return Math.max(0, left);
}

export function suggested(expected: number, worked: number, sessions: Session[], today: string, now: number): number {
  const left = remaining(expected, worked, sessions, today, now);
  return clamp(Math.ceil((left || Math.min(expected, 30)) / STEP) * STEP, STEP, FULL_DAY);
}

/** The session of a task that comes next or is on right now, or else the last one that went by. */
export function upcoming(sessions: Session[] | undefined, today: string, now: number): { session: Session; missed: boolean } | null {
  const next = sessions?.find((s) => s.day > today || (s.day === today && end(s) > now));
  const session = next ?? sessions?.at(-1);
  return session ? { session, missed: !next } : null;
}

/** How long it is free from a moment on, until something else starts. */
export function room(blocks: Block[], day: string, start: number): number {
  return Math.min(FULL_DAY, ...blocks.filter((b) => b.day === day && b.start > start).map((b) => b.start)) - start;
}

/** Nothing is planned into the night by itself. */
const DAY_STARTS = 8 * 60;
const DAY_ENDS = 22 * 60;

/** The first free time for something from now on, in the days given. */
export function firstGap(blocks: Block[], days: string[], today: string, now: number, minutes: number): { day: string; start: number } | null {
  for (const day of days) {
    if (day < today) continue;
    let start = day === today ? Math.max(Math.ceil(now / STEP) * STEP, DAY_STARTS) : DAY_STARTS;
    for (const b of blocks.filter((b) => b.day === day).sort((a, b) => a.start - b.start)) {
      if (b.start >= start + minutes) break;
      start = Math.max(start, end(b));
    }
    if (start + minutes <= DAY_ENDS) return { day, start };
  }
  return null;
}

/**
 * Places the blocks of one day. Those that overlap stand side by side, and only as long as they do.
 */
export function layout(blocks: Block[]): { block: Block; lane: number; count: number }[] {
  const items: { block: Block; lane: number; count: number }[] = [];
  let lanes: number[] = [];
  let from = 0, through = 0;
  const close = () => {
    for (let i = from; i < items.length; i++) items[i].count = lanes.length;
    from = items.length;
    lanes = [];
  };
  for (const block of [...blocks].sort((a, b) => a.start - b.start || b.minutes - a.minutes || a.id.localeCompare(b.id))) {
    if (block.start >= through) close();
    let lane = lanes.findIndex((t) => t <= block.start);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = end(block);
    through = Math.max(through, end(block));
    items.push({ block, lane, count: 1 });
  }
  close();
  return items;
}

export function weekly(start: number, days: number[]): string {
  return `${start % 60} ${Math.floor(start / 60)} * * ${days.length === 7 ? '*' : days.map((d) => (d + 1) % 7).join(',')}`;
}

/** The weekdays of a repeat with one time a day, or null if it is anything more than that. */
export function weekDays(cron: string): number[] | null {
  const parts = cron.trim().split(/\s+/);
  if (!/^\d+ \d+ \* \* (\*|[0-6](,[0-6])*)$/.test(parts.join(' '))) return null;
  return parts[4] === '*' ? [0, 1, 2, 3, 4, 5, 6] : parts[4].split(',').map((d) => (+d + 6) % 7).sort();
}

/** The first day on which a change to a repeat counts. What already happened stays as it was. */
export const revisedFrom = (b: Block, rule: Block, today: string): string => [b.origin, rule.day, today].sort().at(-1)!;

/** Changes a repeat from an occurrence on, with that occurrence as the example for all the others. */
export function revise(b: Block, rule: Block, today: string, patch: Partial<Block>): Change[] {
  const day = revisedFrom(b, rule, today);
  const next = { ...b, ...patch };
  const days = weekDays(rule.cron);
  const cron = patch.cron ?? (days ? weekly(next.start, days) : rule.cron);
  const minimum = patch.minimum ?? rule.minimum;
  const change: Change = {
    action: 'revise',
    block: {
      ...rule, day, cron, title: next.title, note: next.note, color: next.color, minutes: next.minutes,
      minimum: Math.min(minimum, FULL_DAY), checkable: minimum > 0,
    },
  };
  // What is checked or over is a fact, and only gets the new name. Everything else follows the repeat again.
  return [change, b.checked || b.day < day ? put({ ...next, cron: '', minimum: 0, checkable: b.checkable }) : forget(b)];
}

/** Turns a single block into a repeat. Its first occurrence is where the block was. */
export function repeat(b: Block, days: number[]): Change[] {
  const id = newId();
  return [forget(b), put({ ...b, id, series: id, cron: weekly(b.start, days), checkable: false, checked: false })];
}

export const occurrence = (series: string, day: string): string => `${series}/${day}/0`;

/** Splits "Project - task", the way it is written in the notes, if there is such a project. */
export function named<P extends { title: string }>(text: string, projects: P[]): { project: P | null; prefix: string; title: string } {
  const [prefix, ...rest] = text.split(/\s+[-–]\s+/);
  const title = rest.join(' - ').trim();
  if (!title) return { project: null, prefix: '', title: text.trim() };
  const project = projects.find((p) => p.title.toLowerCase() === prefix.trim().toLowerCase()) ?? null;
  return { project, prefix: prefix.trim(), title };
}
