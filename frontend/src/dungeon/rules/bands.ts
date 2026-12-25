import type { Band, Formation } from '../data/village.ts';
import type { EnemyKind } from '../data/enemies.ts';
import { ENEMIES, SQUARE } from '../tuning.ts';
import { TAU, angleTo, distance, type Vec } from './geometry.ts';

export interface Member { kind: EnemyKind; x: number; y: number; angle: number; rounds?: Vec[] }

/** What a band has to know about the room that it stands in. */
export interface Ground {
  /** Whether somebody this wide can stand there, away from where the player arrives. */
  free(x: number, y: number, radius: number): boolean;
  /** Whether a fire basket at this point leaves a way on all sides. */
  open(at: Vec): boolean;
  /** Just inside of each door, with the one that leads back to where the player comes from first. */
  doors: { at: Vec; /** Which way leads in. */ inward: number }[];
  /** Where they can walk to, besides the doors. */
  goals: Vec[];
  random: () => number;
}

/** Somebody walks at least this far before they turn around. */
const ROUND = SQUARE * 4;

/** Whether a small band can walk from one point to another in a straight line. */
function walks({ free }: Ground, a: Vec, b: Vec, wide: number): boolean {
  const steps = Math.ceil(distance(a, b) / 15);
  for (let i = 0; i <= steps; i++) if (!free(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps, wide)) return false;
  return true;
}

const around = (who: EnemyKind[], at: Vec, far: number, turn: number, rounds?: Vec[]): Member[] => who.map((kind, i) => {
  const angle = turn + (i / who.length) * TAU;
  const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far];
  // They look at each other, and one keeps watch.
  return { kind, x: at.x + dx, y: at.y + dy, angle: i === 0 ? angle : angle + Math.PI, rounds: rounds?.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
});

const FORMATIONS: Record<Formation, (who: EnemyKind[], at: Vec, ground: Ground) => Member[] | null> = {
  ring: (who, at, { random }) => around(who, at, who.length === 1 ? 0 : who.includes('ogre') ? 44 : Math.max(26, who.length * 4.5), random() * TAU),

  camp: (who, at, ground) => (ground.open(at) ? around(who, at, 74, ground.random() * TAU) : null),

  spread(who, at, { free, random }) {
    const placed: Member[] = [];
    for (let tries = 0; tries < 80 && placed.length < who.length; tries++) {
      const [angle, far] = [random() * TAU, (0.5 + random() * 5) * SQUARE];
      const [x, y] = [at.x + Math.cos(angle) * far, at.y + Math.sin(angle) * far];
      if (free(x, y, 16) && placed.every((p) => distance(p, { x, y }) > SQUARE * 1.6)) placed.push({ kind: who[placed.length], x, y, angle: random() * TAU });
    }
    return placed.length === who.length ? placed : null;
  },

  flank(who, _, { doors, random }) {
    // Any door will do, but mostly it is the one that the player comes through.
    const { at, inward } = doors[random() < 0.75 ? 0 : Math.floor(random() * doors.length)];
    return who.map((kind, i) => {
      const [side, back] = [i % 2 ? 1 : -1, i >> 1];
      const [deep, aside] = [SQUARE * 0.2 + back * 14, side * (SQUARE * 2.05 + back * 34)];
      const [x, y] = [at.x + Math.cos(inward) * deep - Math.sin(inward) * aside, at.y + Math.sin(inward) * deep + Math.cos(inward) * aside];
      return { kind, x, y, angle: angleTo({ x, y }, { x: at.x + Math.cos(inward) * 50, y: at.y + Math.sin(inward) * 50 }) };
    });
  },

  line(who, at, { doors }) {
    const facing = angleTo(at, doors[0].at);
    const ranks: EnemyKind[][] = [who.filter((k) => k !== 'goblet'), who.filter((k) => k === 'goblet')].filter((r) => r.length);
    // The largest stands in the middle.
    const middle = (rank: EnemyKind[]): EnemyKind[] => (rank[0] === 'ogre' && rank.length > 2 ? [rank[1], rank[0], ...rank.slice(2)] : rank);
    return ranks.flatMap((rank, back) => {
      const wide = rank.includes('ogre') ? 52 : 38;
      return middle(rank).map((kind, i) => {
        const aside = (i - (rank.length - 1) / 2) * wide;
        return { kind, x: at.x - Math.cos(facing) * back * 46 - Math.sin(facing) * aside, y: at.y - Math.sin(facing) * back * 46 + Math.cos(facing) * aside, angle: facing };
      });
    });
  },

  rounds(who, at, ground) {
    const { random } = ground;
    const wide = who.includes('ogre') ? 30 : who.length === 1 ? 16 : 40;
    const goals = [...ground.goals, ...ground.doors.map((d) => d.at)];
    const from = (a: Vec, not: Vec[]): Vec | null => {
      const all = goals.filter((g) => distance(a, g) > ROUND && not.every((n) => distance(n, g) > ROUND) && walks(ground, a, g, wide));
      return all[Math.floor(random() * all.length)] ?? null;
    };
    const second = from(at, []);
    if (!second) return null;
    const third = from(second, [at]);
    const rounds = [at, second, ...(third ? [third] : [])].map(({ x, y }) => ({ x, y }));
    return around(who, at, who.length === 1 ? 0 : 24, random() * TAU, rounds).map((m) => ({ ...m, angle: angleTo(at, second) }));
  },
};

/** Lets a band take its place, in one of the ways that suit it and that there is room for. */
export function place({ who, stands }: Band, at: Vec, ground: Ground): { members: Member[]; stands: Formation } {
  const left = [...stands];
  while (left.length) {
    const [formation] = left.splice(Math.floor(ground.random() * left.length), 1);
    const members = FORMATIONS[formation](who, at, ground);
    if (members?.every((m) => ground.free(m.x, m.y, ENEMIES[m.kind].radius))) return { members, stands: formation };
  }
  // Close together there is always room, and they make some themselves.
  return { members: around(who, at, who.length === 1 ? 0 : 12, ground.random() * TAU), stands: 'ring' };
}
