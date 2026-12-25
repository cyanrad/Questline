/**
 * Every number of the dungeon game, in one place.
 * Lengths are in units (the screen shows VIEW units from top to bottom), times in seconds, angles in degrees.
 */

/** The rules advance in steps of this length, whatever the screen does. */
export const STEP = 1 / 120;
export const VIEW = 1000;
/** The rooms of a dungeon are drawn in squares of this size. */
export const SQUARE = 60;
/** A low and wide window shows this much from left to right instead, or everything would be tiny in it. */
export const WIDEST = 2400;

export const PLAYER = {
  /** The dot is a fortieth of the screen. */
  radius: 12,
  walk: 215,
  run: 325,
  sneak: 105,
  /** Until full speed, and from a run until it stands. */
  start: 0.08,
  stop: 0.06,
  /** How long a hit throws the player off, and how long nothing else can hit after it. */
  hurt: 0.2,
  mercy: 0.45,
};

export const STAMINA = {
  most: 100,
  perSecond: 45,
  /** How long after the last use it starts to come back. */
  delay: 0.5,
  run: 14,
  dash: 22,
  /** Running dry while holding the key: running goes on from here, so that it doesn't stutter. */
  runAgain: 15,
};

export const DASH = {
  length: 165,
  time: 0.2,
  recovery: 0.08,
  /** A dash that starts this shortly before the blow is a perfect dodge. */
  perfect: 0.15,
};

export interface Slash {
  windup: number;
  active: number;
  recovery: number;
  /** How wide it cuts, and how far. */
  arc: number;
  reach: number;
  stamina: number;
  /** How far the step into it goes. */
  step: number;
  /** How far it throws what it hits. */
  push: number;
  finisher: boolean;
}

export const COMBO: Slash[] = [
  { windup: 0.09, active: 0.08, recovery: 0.24, arc: 110, reach: 62, stamina: 12, step: 18, push: 20, finisher: false },
  { windup: 0.09, active: 0.08, recovery: 0.24, arc: 110, reach: 62, stamina: 12, step: 18, push: 20, finisher: false },
  { windup: 0.18, active: 0.1, recovery: 0.36, arc: 150, reach: 72, stamina: 18, step: 40, push: 85, finisher: true },
];

export const SLASH = {
  /** How long after a slash the next click still continues the combo. */
  window: 0.35,
  /** The next slash can start after this part of the recovery. */
  chain: 0.65,
  /** A dash can break off this much of the wind-up. */
  cancel: 0.5,
  /** How fast the player walks during each part. */
  pace: { windup: 0.5, active: 0.25, recovery: 0.6 },
  finisher: 1.25,
  /** The part of the back that counts as from behind, and what that multiplies. */
  back: 120,
  behind: 1.5,
};

export const FLASK = { count: 3, heals: 35, time: 0.9, /** How fast the player walks while drinking. */ pace: 0.4 };

/** Fire hurts whoever stands in it, and for a while after. */
export const FIRE = { perSecond: 6, after: 2 };

/** A burning beam gives this much time to get away once it comes loose. */
export const BEAM = { near: 45, falls: 0.8, damage: 25 };

/** From how far away something can be used. */
export const REACH = 52;
/** Whoever is further away from the player than this does nothing. */
export const AWAKE = 1300;

/** Keys pressed this much too early still count. */
export const BUFFER = 0.13;

export const HIT_STOP = { slash: 0.04, finisher: 0.09, heavyKill: 0.12, hurt: 0.07, king: 0.35 };

/** From how far away the player is heard. */
export const NOISE = { sneak: 45, walk: 150, run: 300, dash: 180, hit: 230, throughWalls: 0.5, /** By how much this shrinks each second. */ fades: 500 };

export const SENSES = {
  sight: 340,
  cone: 120,
  /** Seconds of being seen up close, seen from afar, and heard until somebody is sure. */
  near: 0.12,
  far: 0.6,
  heard: 0.7,
  /** Doubts fade in this time. */
  calm: 2.5,
  /** Without a sign of the player for this long, they give up. */
  lose: 6,
  /** How far a warning reaches. */
  call: 200,
};

/** After being thrown off by a slash, nobody is again for this long, or clicking would be enough to hold them. */
export const STEADY = 1.3;

export const GROUP = {
  /** What all attacks at one moment may cost together, and how far apart they start. */
  budget: 3,
  apart: 0.2,
  /** Nobody counts as part of the fight from further away. */
  range: 340,
  /** How long somebody may take to get into position. */
  patience: 2.2,
};

export interface Attack {
  name: string;
  /** From which distance to which it can start. */
  from: number;
  to: number;
  windup: number;
  active: number;
  recovery: number;
  damage: number;
  /** How far it throws the player. */
  push: number;
  /** Either a cut of some width and reach, or a blow on a round place ahead. */
  shape: { arc: number; reach: number } | { ahead: number; radius: number };
  /** How far the attacker moves back first, and then forward. */
  back?: number;
  leap?: number;
  /** Only against somebody who stood close for this long. */
  hugged?: number;
  /** Another attack that follows at once. */
  next?: string;
}

export interface EnemyNumbers {
  radius: number;
  health: number;
  speed: number;
  /** Degrees per second. */
  turn: number;
  /** How much of a push it takes. */
  light: number;
  /** What its attack costs from the group's budget. */
  cost: number;
  /** Where it waits for its turn. */
  hold: number;
  /** How fast it backs off when the player comes closer than that, as a part of its speed. */
  shy: number;
  /** How long it rests between attacks. */
  rest: [number, number];
  /** How long a slash and a finisher throw it off. Zero never does. */
  flinch: { slash: number; finisher: number };
  /** Whether a mere slash can't stop its attack once it has begun. */
  stubborn: boolean;
  /** How often it jumps back from a slash that it sees coming, how far, how fast, and how long until it can again. */
  hop?: { chance: number; far: number; time: number; again: number };
  attacks: Attack[];
  xp: number;
}

export const ENEMIES = {
  goblet: {
    radius: 7.5, health: 4, speed: 240, turn: 700, light: 1.25, cost: 0.75, hold: 108, shy: 0.8, rest: [0.3, 0.8],
    hop: { chance: 0.55, far: 62, time: 0.17, again: 2.2 },
    flinch: { slash: 0.35, finisher: 0.5 }, stubborn: false, xp: 2,
    attacks: [
      { name: 'stab', from: 0, to: 78, windup: 0.35, active: 0.12, recovery: 0.45, damage: 12, push: 25, shape: { arc: 80, reach: 24 }, back: 18, leap: 62 },
    ],
  },
  goblin: {
    radius: 11, health: 22, speed: 192, turn: 420, light: 0.7, cost: 2, hold: 96, shy: 0.6, rest: [0.5, 1.1],
    flinch: { slash: 0.2, finisher: 0.5 }, stubborn: true, xp: 8,
    attacks: [
      { name: 'cleave', from: 0, to: 66, windup: 0.5, active: 0.1, recovery: 0.55, damage: 15, push: 60, shape: { arc: 130, reach: 64 }, leap: 18 },
      { name: 'lunge', from: 95, to: 165, windup: 0.6, active: 0.2, recovery: 0.7, damage: 15, push: 80, shape: { arc: 90, reach: 35 }, back: 10, leap: 140 },
    ],
  },
  ogre: {
    radius: 24, health: 86, speed: 102, turn: 125, light: 0.06, cost: 3, hold: 60, shy: 0, rest: [0.5, 0.9],
    flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 30,
    attacks: [
      { name: 'slam', from: 0, to: 104, windup: 1, active: 0.09, recovery: 1.2, damage: 52, push: 130, shape: { ahead: 74, radius: 58 } },
      { name: 'shove', from: 0, to: 56, windup: 0.45, active: 0.1, recovery: 0.6, damage: 12, push: 190, shape: { ahead: 0, radius: 66 }, hugged: 0.9 },
    ],
  },
  king: {
    radius: 36, health: 320, speed: 128, turn: 190, light: 0, cost: 0, hold: 0, shy: 0, rest: [0.45, 0.85],
    flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 100,
    attacks: [
      { name: 'sweep', from: 0, to: 128, windup: 0.7, active: 0.14, recovery: 0.75, damage: 28, push: 110, shape: { arc: 210, reach: 142 } },
      { name: 'slam', from: 0, to: 165, windup: 0.9, active: 0.1, recovery: 1.4, damage: 40, push: 130, shape: { ahead: 104, radius: 82 } },
      { name: 'stomp', from: 0, to: 80, windup: 0.5, active: 0.12, recovery: 0.6, damage: 15, push: 210, shape: { ahead: 0, radius: 118 }, hugged: 1.5 },
      { name: 'charge', from: 230, to: 1500, windup: 0.8, active: 2.4, recovery: 0.9, damage: 35, push: 170, shape: { arc: 180, reach: 40 }, leap: 640 },
      { name: 'bench', from: 180, to: 900, windup: 0.75, active: 0.05, recovery: 0.8, damage: 20, push: 70, shape: { arc: 80, reach: 26 }, leap: 620 },
      { name: 'left', from: 0, to: 135, windup: 0.6, active: 0.12, recovery: 0.1, damage: 18, push: 40, shape: { arc: 170, reach: 142 }, leap: 26, next: 'right' },
      { name: 'right', from: 0, to: 999, windup: 0.42, active: 0.12, recovery: 0.1, damage: 18, push: 40, shape: { arc: 170, reach: 142 }, leap: 26, next: 'late slam' },
      { name: 'late slam', from: 0, to: 999, windup: 1.05, active: 0.1, recovery: 1.6, damage: 35, push: 130, shape: { ahead: 104, radius: 88 } },
      { name: 'rake', from: 200, to: 1200, windup: 0.7, active: 0.05, recovery: 0.9, damage: 20, push: 40, shape: { arc: 80, reach: 24 }, leap: 700 },
    ],
  },
} satisfies Record<string, EnemyNumbers>;

export const KING = {
  /** How long it takes him to stand up, the first time and later. */
  rises: 6,
  risesAgain: 2,
  /** Seconds far away until he does something about it, and what far is. */
  waits: 2,
  far: 300,
  charge: 640,
  bench: 520,
  ember: 470,
  /** How long he is open after running into a pillar, and how often a pillar takes that. */
  dazed: 3,
  cracks: 2,
  /** The second phase begins at this part of his health, and the change takes this long. */
  turnsAt: 0.5,
  turns: 3.4,
  /** How often another square catches fire, how much warning it gives, and how much of the floor can never burn. */
  creeps: 0.3,
  warns: 1.1,
  free: 0.25,
  /** How far a slam blows the fire out, and how long it stays out. */
  blows: 190,
  stays: 9,
};
