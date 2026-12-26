import type { Stop } from '../../data/rooms.ts';
import { PLANS, THINGS, type PlanId } from '../../data/village.ts';
import { SQUARE } from '../../tuning.ts';
import { distance, type Rect, type Vec } from '../geometry.ts';
import { chamber } from '../map.ts';

/** How far from every door the first enemy stands, and how large the place where a boss gets up has to be. */
const [SAFE, RISES] = [200, 5];
const SIDES = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] } as const;
type Side = keyof typeof SIDES;

/** What is wrong with the drawing itself, before anybody can build it. */
function drawing(rows: string[], sides: Side[], known: string): string[] {
  const wrong: string[] = [];
  const [wide, high] = [rows[0].length, rows.length];
  if (wide < 14 || wide > 40) wrong.push(`rows are ${wide} letters long, but a room is 14 to 40 wide`);
  rows.forEach((row, y) => {
    if (row.length !== wide) wrong.push(`row ${y + 1} is ${row.length} letters long, and the first one ${wide}. All have to be the same`);
    const strange = [...row].find((l) => !known.includes(l));
    if (strange) wrong.push(`row ${y + 1} has a ${strange}, which means nothing here`);
  });
  if (wrong.length) return wrong;
  const solid = (x: number, y: number): boolean => '#^'.includes(rows[y][x]) || 'NESW'.includes(rows[y][x]);
  for (let x = 0; x < wide; x++) if (!solid(x, 0) || !solid(x, high - 1)) return [`the first and the last row are the wall around the room, so only # and ^ and doors go there. Letter ${x + 1} is something else`];
  for (let y = 0; y < high; y++) if (!solid(0, y) || !solid(wide - 1, y)) return [`the first and the last letter of a row are the wall around the room. In row ${y + 1} one is something else`];
  for (const side of Object.keys(SIDES) as Side[]) {
    const places = rows.flatMap((row, y) => [...row].flatMap((l, x) => (l === side ? [{ x, y }] : [])));
    if (!sides.includes(side)) {
      if (places.length) wrong.push(`there is a door ${side}, but this room only has ${sides.join(', ')}`);
      continue;
    }
    if (places.length !== 1) { wrong.push(`there have to be the doors ${sides.join(', ')}, each once. ${side} is there ${places.length} times`); continue; }
    const [{ x, y }] = places;
    const [dx, dy] = SIDES[side];
    if (dx ? x !== (dx > 0 ? wide - 1 : 0) || y < 2 || y > high - 3 : y !== (dy > 0 ? high - 1 : 0) || x < 2 || x > wide - 3) { wrong.push(`the door ${side} is not in the middle part of its wall`); continue; }
    for (const i of [-1, 0, 1]) if ('#^HAMK*F=CBGTRU'.includes(rows[y + (dx ? i : -dy)][x + (dy ? i : -dx)])) wrong.push(`something stands right behind the door ${side}, which is three squares wide`);
  }
  rows.forEach((row, y) => [...row].forEach((l, x) => {
    if (l === '^' && ![[0, 1], [1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => rows[y + dy]?.[x + dx] !== undefined && !'#M^HANESW'.includes(rows[y + dy][x + dx]))) wrong.push(`the torch in row ${y + 1}, letter ${x + 1} hangs on no wall that faces the floor`);
  }));
  return wrong;
}

/** Everything that would make a room unfair or impossible, for one of the village's and for one that was just made. */
export function faultsOf(id: PlanId): string[] {
  const plan = PLANS[id];
  const { rows } = plan;
  const begins = rows.some((row) => row.includes('@'));
  const sides: Side[] = plan.hall ? ['W'] : begins ? ['E'] : ['N', 'E', 'S', 'W'];
  const wrong = drawing(rows, sides, `.#NESWHAM^*KF=${Object.keys(THINGS).join('')}${id === 0 || id === 9 ? 'D' : ''}@abcdefgh1234`);
  if (wrong.length) return wrong;
  for (const [letter, { walks }] of Object.entries(plan.who)) {
    if (rows.join('').split(letter).length !== 2) wrong.push(`${letter} has to be in the drawing exactly once`);
    if (walks && rows.join('').split(walks).length !== 2) wrong.push(`${walks}, where ${letter} walks to, has to be in the drawing exactly once`);
  }
  for (const letter of 'abcdefgh') if (!(letter in plan.who) && rows.some((row) => row.includes(letter))) wrong.push(`${letter} is in the drawing, but nobody is listed for it in who`);
  if (begins && rows.join('').split('@').length !== 2) wrong.push('a run can only begin in one place, so @ is there once');
  if (wrong.length) return wrong;

  // With every door that it can have.
  const route: Stop[] = [{ id: 0, plan: id, x: 9, y: 9, depth: 0, next: sides.map((_, i) => i + 1) }];
  sides.forEach((side, i) => route.push({ id: i + 1, plan: id, x: 9 + SIDES[side][0], y: 9 + SIDES[side][1], depth: 0, next: [0] }));
  const room = chamber(route, 0);
  const doors = room.chamber!.doors.filter((d) => d.gate);
  const key = (p: Vec): number => Math.floor(p.x / SQUARE) + 100 * Math.floor(p.y / SQUARE);
  const where = (p: Vec): string => `row ${Math.floor(p.y / SQUARE) + 1}, letter ${Math.floor(p.x / SQUARE) + 1}`;
  const blocked = new Set<number>();
  const block = (b: Rect): void => {
    for (let x = b.x; x < b.x + b.w; x += SQUARE) for (let y = b.y; y < b.y + b.h; y += SQUARE) if (x >= 0 && x < room.width && y >= 0 && y < room.height) blocked.add(key({ x, y }));
  };
  [...room.walls, ...room.fires, ...room.beams].forEach(block);
  const reached = new Set([key(doors[0])]);
  for (const n of reached) for (const to of [n + 1, n - 1, n + 100, n - 100]) if (to >= 0 && to % 100 < rows[0].length && Math.floor(to / 100) < rows.length && !blocked.has(to)) reached.add(to);
  for (const door of doors) {
    if (!reached.has(key(door)) || !reached.has(key(door.inside))) wrong.push(`the door at ${where(door)} can't be reached from the others without going through fire or under a beam`);
    for (const e of room.enemies) if (distance(e, door.inside) < SAFE) wrong.push(`the enemy at ${where(e)} is too close to a door. Keep four squares free, so that nobody is hit while coming in`);
  }
  for (const e of room.enemies) for (const p of e.rounds ?? [e]) if (!reached.has(key(p))) wrong.push(`nobody can get to ${where(p)}, but an enemy stands or walks there`);
  if (begins && !reached.has(key(room.start))) wrong.push('there is no way from @ to the door');
  if (begins) for (const e of room.enemies) if (distance(e, room.start) < SAFE * 1.5) wrong.push(`the enemy at ${where(e)} is too close to where the run begins`);
  if (plan.hall) {
    if (rows[0].length < 20 || rows.length < 14) wrong.push('a hall is at least 20 squares wide and 14 high, or nobody can get away from its boss');
    const { hall } = room.places;
    // Where the boss gets up, and enough around it.
    const at = { x: hall!.x + hall!.w - SQUARE * 4.5, y: hall!.y + hall!.h / 2 };
    for (let dx = -RISES / 2; dx <= RISES / 2; dx++) for (let dy = -RISES / 2; dy <= RISES / 2; dy++) {
      const p = { x: at.x + dx * SQUARE * 0.8, y: at.y + dy * SQUARE * 0.8 };
      if (blocked.has(key(p))) return [...wrong, `the boss gets up at ${where(at)}, but ${where(p)} is in his way. Keep two squares free around him`];
    }
  }
  return wrong;
}
