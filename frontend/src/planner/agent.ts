import { end, firstGap, fresh, parseClock, plus, remaining, STEP, type Block, type Session } from './calendar.ts';

const clock = /\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*[ap]m)?\b|\b(?:1[0-2]|0?[1-9])\s*[ap]m\b/gi;

// A time mentioned in a question, a constraint or a proposed revision isn't permission to book it.
export function exactRequest(text: string, today: string, blocks: Block[]): boolean {
  if (blocks.length !== 1 || !/^(?:please\s+)?(?:add|put|make|create|schedule|book|set|block|reserve|timebox)\b/i.test(text)) return false;
  if (/[?;\n]|\b(?:if|or|maybe|around|about|between|before|after|by|suggest|preview|propose|could|should|would|don't|not|instead|organize|organise|plan|every|repeat|it|them|these|that|tasks|blocks|starting|unless|except|approval|confirm)\b/i.test(text)) return false;
  const clocks: string[] = text.match(clock) ?? [];
  if (!clocks.length || clocks.length > 2) return false;
  const pos = text.indexOf(clocks[0]);
  if (!/^(?:.*\b(?:at|on|for|from)|(?:please\s+)?(?:block|timebox))\s*$/i.test(text.slice(0, pos))) return false;
  const b = blocks[0];
  // Never silently round a time to grid lines.
  if (clocks.some((c) => Number(c.match(/:(\d\d)/)?.[1] ?? 0) % STEP) || parseClock(clocks[0]) !== b.start) return false;
  if (clocks.length === 2) {
    const between = text.slice(pos + clocks[0].length, text.lastIndexOf(clocks[1])).trim();
    if (!/^(?:to|until|[-–])$/i.test(between) || parseClock(clocks[1]) !== end(b)) return false;
  } else if (/\buntil\b/i.test(text)) return false;
  const duration = text.match(/\bfor\s+(\d+)\s*(minutes?|mins?|m|hours?|hrs?|h)\b/i);
  if (duration && Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1) !== b.minutes) return false;
  const date = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  return b.day === (date ?? (/\btomorrow\b/i.test(text) ? plus(today, 1) : today));
}

// The simplest request can be filled without a model, even when the server is offline from its provider.
export function plainTime(text: string, today: string): Block | null {
  const m = /^(?:please\s+)?(?:put|add|make|create|schedule|book|set|reserve)\s+(?:a\s+)?(?:time\s*)?(?:block|box)\s+(?:at|on|for)\s+(.+?)(?:\s+(today|tomorrow))?[.!]?$/i.exec(text);
  if (!m || m[1].match(clock)?.[0] !== m[1]) return null;
  const start = parseClock(m[1]);
  if (start === null || start >= 1440) return null;
  const b = { ...fresh(m[2]?.toLowerCase() === 'tomorrow' ? plus(today, 1) : today, start), title: 'Time block', color: 'life' };
  return exactRequest(text, today, [b]) ? b : null;
}

export const organizeToday = (text: string): boolean =>
  /^(?:please\s+)?(?:organi[sz]e|plan|schedule|arrange)\s+(?:all\s+)?(?:my\s+)?to[ -]?do(?:s|\s+(?:tasks|list))?\s+(?:for\s+)?today[.!]?$/i.test(text);

interface Todo { id: number; importance: number; expectedMinutes: number; worked: number; sessions: Session[] }

/** Fit the visible to-do list around existing reservations, including repeats. */
export function planToday(tasks: Todo[], booked: Block[], today: string, now: number) {
  const blocks: Block[] = [];
  let skipped = 0;
  for (const task of [...tasks].sort((a, b) => b.importance - a.importance)) {
    const left = remaining(task.expectedMinutes, task.worked, task.sessions, today, now);
    if (!left) continue;
    const duration = Math.ceil(left / STEP) * STEP;
    const at = firstGap([...booked, ...blocks], [today], today, now, duration);
    if (at) blocks.push(fresh(today, at.start, duration, task.id));
    else skipped++;
  }
  const text = skipped ? (skipped === 1 ? 'One task didn’t fit today.' : skipped + ' tasks didn’t fit today.')
    : blocks.length ? 'I put the most important tasks first.' : 'There are no unscheduled to-dos left.';
  return { text, blocks };
}
