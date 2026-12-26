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
  /** Unless the armor says something else. */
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
  /** Lets these fly instead of cutting: how many, the degrees between the outer ones, how far, and whether they go through everybody. */
  shots?: { count: number; spread: number; far: number; pierces: boolean };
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

export const FLASK = { count: 3, /** One more every so many levels, up to a number. */ every: 3, most: 7, heals: 35, time: 0.9, /** How fast the player walks while drinking. */ pace: 0.4 };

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

export const HIT_STOP = { slash: 0.04, finisher: 0.09, heavyKill: 0.12, hurt: 0.07, boss: 0.35 };

/** From how far away the player is heard. */
export const NOISE = { sneak: 45, walk: 150, run: 300, dash: 180, hit: 230, throughWalls: 0.5, /** By how much this shrinks each second. */ fades: 500 };

/** Those who walk to and fro: how fast, and how long they look around at each end. */
export const ROUNDS = { pace: 78, rest: 1.6 };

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
  /** Close to the ground, so that someone in the air is above it. */
  low?: boolean;
  /** Pushes back even whoever deflects it, and leaves the attacker stunned for only half as long. */
  heavy?: boolean;
  /** How far the attacker moves back first, and then forward. */
  back?: number;
  leap?: number;
  /** Only against somebody who stood close for this long. */
  hugged?: number;
  /** Another attack that follows at once. */
  next?: string;
  /** Only for bosses: runs on this fast until something stops him, and leaves him dazed if that was a pillar. */
  charges?: number;
  /** Only for bosses: blows out the fire where it lands. */
  quenches?: boolean;
  /** Lets go of something instead of striking: how many, how far apart in degrees, and how fast. */
  shoots?: { what: 'bench' | 'ember' | 'shot' | 'flask'; speed: number; count?: number; spread?: number };
  /** Blows up, together with whoever does it. */
  bursts?: boolean;
  /** Hurts nobody. Instead the next blow against each of the others this close does nothing. */
  wards?: number;
}

/** What makes somebody a boss: he waits in a hall of his own, nothing throws him off, and he fights in two halves. */
export interface BossNumbers {
  /** How long it takes him to stand up, the first time and later. */
  rises: number;
  risesAgain: number;
  /** Seconds far away until he does something about it, and what far is. */
  waits: number;
  far: number;
  /** How long he is open after running into a pillar, and how often a pillar takes that. */
  dazed: number;
  cracks: number;
  /** The second half begins at this part of his health, and the change takes this long. */
  turnsAt: number;
  turns: number;
  /** What he does up close and what against somebody who stays away, in each half. */
  near: [string[], string[]];
  afar: [string[], string[]];
  /** The hall burns from the edge in the second half. */
  burns?: boolean;
  /** Who comes to help him then. */
  calls?: string[];
  /** How often another square catches fire, how much warning it gives, and how much of the floor can never burn. */
  creeps: number;
  warns: number;
  free: number;
  /** How far a slam blows the fire out, and how long it stays out. */
  blows: number;
  stays: number;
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
  /** Holds something in front that stops slashes and rays over this many degrees. A finisher knocks it aside for so long. */
  shield?: { arc: number; aside: number };
  /** Looks like a crate until somebody comes this close, and only knows the player once they have. */
  poses?: number;
  /** Goes to where it wants to strike under the ground. */
  digs?: boolean;
  /** Leaves its load behind when it is killed, which blows up after so long. */
  leaves?: number;
  attacks: Attack[];
  xp: number;
}

/** What blows up: how far, how much it hurts whoever is there, and how soon it sets off the next one. */
export const BLAST = { reach: 92, damage: 30, push: 170, next: 0.16 };
/** Where a flask breaks, the ground burns this far and for so long. */
export const FLAME = { reach: 46, lasts: 3.4, square: 32 };
/** How long a blessing waits for the blow that it stops, and how soon the next one can be spoken. */
export const WARD = { lasts: 7, again: 5 };
/** How fast somebody under the ground follows while they are about to break out. */
export const DIG = { follows: 120 };

export const ENEMIES = {
  goblet: {
    radius: 7.5, health: 4, speed: 240, turn: 700, light: 1.25, cost: 0.75, hold: 108, shy: 0.8, rest: [0.3, 0.8],
    hop: { chance: 0.55, far: 62, time: 0.17, again: 2.2 },
    flinch: { slash: 0.35, finisher: 0.5 }, stubborn: false, xp: 2,
    attacks: [
      { name: 'stab', from: 0, to: 78, windup: 0.35, active: 0.12, recovery: 0.45, damage: 12, push: 25, shape: { arc: 80, reach: 24 }, back: 18, leap: 62, low: true },
    ],
  },
  goblin: {
    radius: 11, health: 22, speed: 192, turn: 420, light: 0.7, cost: 2, hold: 96, shy: 0.6, rest: [0.5, 1.1],
    flinch: { slash: 0.2, finisher: 0.5 }, stubborn: true, xp: 8,
    attacks: [
      { name: 'cleave', from: 0, to: 66, windup: 0.5, active: 0.1, recovery: 0.55, damage: 15, push: 60, shape: { arc: 130, reach: 64 }, leap: 18 },
      { name: 'lunge', from: 95, to: 165, windup: 0.6, active: 0.2, recovery: 0.7, damage: 15, push: 80, shape: { arc: 90, reach: 35 }, back: 10, leap: 140, low: true },
    ],
  },
  ogre: {
    radius: 24, health: 86, speed: 102, turn: 125, light: 0.06, cost: 3, hold: 60, shy: 0, rest: [0.5, 0.9],
    flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 30,
    attacks: [
      { name: 'slam', from: 0, to: 104, windup: 1, active: 0.09, recovery: 1.2, damage: 52, push: 130, shape: { ahead: 74, radius: 58 }, low: true, heavy: true },
      { name: 'shove', from: 0, to: 56, windup: 0.45, active: 0.1, recovery: 0.6, damage: 12, push: 190, shape: { ahead: 0, radius: 66 }, hugged: 0.9 },
    ],
  },
  /** Throws from far away and has nothing for up close. */
  slinger: {
    radius: 8, health: 6, speed: 205, turn: 520, light: 1.2, cost: 0.75, hold: 240, shy: 0.92, rest: [0.7, 1.4],
    flinch: { slash: 0.4, finisher: 0.6 }, stubborn: false, xp: 3,
    attacks: [
      { name: 'sling', from: 105, to: 320, windup: 0.6, active: 0.05, recovery: 0.8, damage: 11, push: 30, shape: { arc: 44, reach: 20 }, leap: 420, shoots: { what: 'shot', speed: 430 } },
    ],
  },
  /** Carries a door. */
  doorman: {
    radius: 13, health: 30, speed: 150, turn: 250, light: 0.55, cost: 2, hold: 90, shy: 0.3, rest: [0.6, 1.1],
    flinch: { slash: 0.2, finisher: 0.5 }, stubborn: true, xp: 8, shield: { arc: 150, aside: 0.9 },
    attacks: [
      { name: 'bash', from: 0, to: 74, windup: 0.55, active: 0.14, recovery: 0.95, damage: 14, push: 120, shape: { arc: 110, reach: 34 }, leap: 46 },
    ],
  },
  /** Three cuts, and the last one comes late. */
  cutter: {
    radius: 10, health: 24, speed: 225, turn: 520, light: 0.8, cost: 2, hold: 120, shy: 0.8, rest: [0.6, 1.1],
    flinch: { slash: 0.25, finisher: 0.6 }, stubborn: true, xp: 8,
    attacks: [
      { name: 'first', from: 0, to: 80, windup: 0.5, active: 0.1, recovery: 0.1, damage: 11, push: 25, shape: { arc: 120, reach: 50 }, leap: 34, next: 'second' },
      { name: 'second', from: 0, to: 999, windup: 0.36, active: 0.1, recovery: 0.1, damage: 10, push: 25, shape: { arc: 120, reach: 50 }, leap: 34, next: 'third' },
      { name: 'third', from: 0, to: 999, windup: 0.78, active: 0.14, recovery: 1, damage: 16, push: 80, shape: { arc: 80, reach: 34 }, leap: 74 },
    ],
  },
  /** Throws fire at where somebody stands. */
  firebug: {
    radius: 10, health: 14, speed: 200, turn: 420, light: 0.9, cost: 2, hold: 200, shy: 0.85, rest: [0.8, 1.5],
    flinch: { slash: 0.3, finisher: 0.6 }, stubborn: false, xp: 6,
    attacks: [
      { name: 'swipe', from: 0, to: 58, windup: 0.45, active: 0.1, recovery: 0.6, damage: 10, push: 60, shape: { arc: 120, reach: 46 }, leap: 14 },
      { name: 'flask', from: 90, to: 300, windup: 0.7, active: 0.05, recovery: 1.1, damage: 0, push: 0, shape: { ahead: 0, radius: 46 }, shoots: { what: 'flask', speed: 340 } },
    ],
  },
  /** Is no crate. */
  mimic: {
    radius: 20, health: 38, speed: 215, turn: 300, light: 0.55, cost: 2, hold: 70, shy: 0.2, rest: [0.5, 0.9],
    flinch: { slash: 0, finisher: 0.45 }, stubborn: true, xp: 10, poses: 92,
    attacks: [
      { name: 'bite', from: 0, to: 96, windup: 0.52, active: 0.14, recovery: 0.8, damage: 20, push: 70, shape: { arc: 80, reach: 34 }, leap: 70, low: true },
      { name: 'lurch', from: 95, to: 200, windup: 0.75, active: 0.24, recovery: 1.1, damage: 18, push: 90, shape: { arc: 80, reach: 34 }, leap: 165, low: true },
    ],
  },
  /** Runs up with a keg on its back that is already lit. */
  fuse: {
    radius: 9, health: 8, speed: 250, turn: 600, light: 1.1, cost: 1.5, hold: 70, shy: 0, rest: [0.2, 0.4],
    flinch: { slash: 0.3, finisher: 0.5 }, stubborn: true, xp: 3, leaves: 0.8,
    attacks: [
      { name: 'blast', from: 0, to: 58, windup: 0.95, active: 0.05, recovery: 0.1, damage: 30, push: 170, shape: { ahead: 0, radius: 92 }, bursts: true },
    ],
  },
  /** Comes up from below. */
  burrower: {
    radius: 14, health: 24, speed: 175, turn: 400, light: 0.6, cost: 2, hold: 140, shy: 0.6, rest: [0.6, 1.1],
    flinch: { slash: 0.15, finisher: 0.6 }, stubborn: true, xp: 9, digs: true,
    attacks: [
      { name: 'erupt', from: 0, to: 70, windup: 0.75, active: 0.12, recovery: 1.35, damage: 18, push: 120, shape: { ahead: 0, radius: 52 } },
    ],
  },
  /** Keeps the others from harm. */
  acolyte: {
    radius: 10, health: 14, speed: 150, turn: 300, light: 1, cost: 1, hold: 200, shy: 1, rest: [0.6, 1.2],
    flinch: { slash: 0.4, finisher: 0.7 }, stubborn: false, xp: 6,
    attacks: [
      { name: 'bolt', from: 80, to: 330, windup: 0.75, active: 0.05, recovery: 0.8, damage: 12, push: 30, shape: { arc: 50, reach: 22 }, leap: 380, shoots: { what: 'shot', speed: 330 } },
      { name: 'chant', from: 0, to: 400, windup: 1.1, active: 0.1, recovery: 0.8, damage: 0, push: 0, shape: { ahead: 0, radius: 310 }, wards: 310 },
    ],
  },
  king: {
    radius: 36, health: 320, speed: 128, turn: 190, light: 0, cost: 0, hold: 0, shy: 0, rest: [0.45, 0.85],
    flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 100,
    attacks: [
      { name: 'sweep', from: 0, to: 128, windup: 0.7, active: 0.14, recovery: 0.75, damage: 28, push: 110, shape: { arc: 210, reach: 142 } },
      { name: 'slam', from: 0, to: 165, windup: 0.9, active: 0.1, recovery: 1.4, damage: 40, push: 130, shape: { ahead: 104, radius: 82 }, low: true, heavy: true, quenches: true },
      { name: 'stomp', from: 0, to: 80, windup: 0.5, active: 0.12, recovery: 0.6, damage: 15, push: 210, shape: { ahead: 0, radius: 118 }, hugged: 1.5, low: true },
      { name: 'charge', from: 230, to: 1500, windup: 0.8, active: 2.4, recovery: 0.9, damage: 35, push: 170, shape: { arc: 180, reach: 40 }, leap: 640, heavy: true, charges: 640 },
      { name: 'bench', from: 180, to: 900, windup: 0.75, active: 0.05, recovery: 0.8, damage: 20, push: 70, shape: { arc: 80, reach: 26 }, leap: 620, shoots: { what: 'bench', speed: 520 } },
      { name: 'left', from: 0, to: 135, windup: 0.6, active: 0.12, recovery: 0.1, damage: 18, push: 40, shape: { arc: 170, reach: 142 }, leap: 26, next: 'right' },
      { name: 'right', from: 0, to: 999, windup: 0.42, active: 0.12, recovery: 0.1, damage: 18, push: 40, shape: { arc: 170, reach: 142 }, leap: 26, next: 'late slam' },
      { name: 'late slam', from: 0, to: 999, windup: 1.05, active: 0.1, recovery: 1.6, damage: 35, push: 130, shape: { ahead: 104, radius: 88 }, low: true, heavy: true, quenches: true },
      { name: 'rake', from: 200, to: 1200, windup: 0.7, active: 0.05, recovery: 0.9, damage: 20, push: 40, shape: { arc: 80, reach: 24 }, leap: 700, low: true, shoots: { what: 'ember', speed: 470 } },
    ],
  },
} satisfies Record<string, EnemyNumbers>;

export const KING: BossNumbers = {
  /** How long it takes him to stand up, the first time and later. */
  rises: 6,
  risesAgain: 2,
  /** Seconds far away until he does something about it, and what far is. */
  waits: 2,
  far: 300,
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
  near: [['sweep', 'slam'], ['sweep', 'slam', 'left']],
  afar: [['charge', 'bench'], ['rake']],
  burns: true,
};

// Abilities

/** Warrior unlock levels. Other classes can assign their own levels to the same controls. */
export const SLOTS = { slash: 0, defend: 2, move: 5, ranged: 7, special: 10 };

/** How long somebody can't act, small ones and heavy ones. Whoever takes less than HEAVY of a push is heavy. */
export const STUN = { light: 1.2, heavy: 0.8 };
export const HEAVY = 0.5;

export const DEFLECT = {
  /** An attack that lands this soon after the click is deflected, and after that the player is open for a while. */
  window: 0.18, open: 0.3,
  arc: 180, gives: 25, misses: 15, back: 90,
};

export const VAULT = {
  reach: 230, time: 0.45, stamina: 25, rest: 5, lands: 0.12,
  /** A Plunge hits everything this close to where it lands. */
  plunge: 60, push: 70,
  /** Whoever is leapt over loses track of the player until this long after the landing. */
  dazzles: 0.35,
};

export const HOOK = {
  reach: 260, speed: 1100, throw: 0.14, damage: 1, charges: 1, hits: 4,
  /** How long it takes to pull somebody in, how long they are stunned then, and how long it stays in those that are too heavy. */
  pull: 0.2, stun: 0.7, stays: 4,
  /** Heavy ones have a foot in the air for the first part of every step. */
  step: 90, lifted: 40,
};

export const RECKONING = { needs: 100, reach: 130, windup: 0.45, recovery: 0.35, pace: 0.35, finishers: 3, stunned: 2, push: 120 };

export const RESOLVE = {
  most: 100, deflect: 15, dodge: 10, stunned: 8, finisher: 6, behind: 5, hurt: 20,
  /** The same deed again within this time gives half. */
  again: 3,
  /** After this long without a fight it drains. */
  calm: 10, drains: 4,
};

// The wizard shares the controls and resource bars.

export const RAY = {
  /** How long it takes to light one star, and how many there are. */
  star: 0.19, stars: 5,
  /** By the number of stars that were lit: what it multiplies, costs and pushes. The last one is a full ray. */
  times: [0.2, 0.42, 0.66, 0.92, 1.2], cost: [5, 9, 13, 18, 32], push: [8, 12, 16, 24, 70],
  reach: 390, half: 6,
  /** Up to here it is at its strongest, and at the end of its reach only this much of it is left. Safety has its price. */
  near: 200, afar: 0.5,
  /** How fast the wizard walks meanwhile, and how long until the next one. */
  pace: 0.32, recovery: 0.3, after: 0.6,
  /** All five can be held for this long before they go off by themselves. */
  holds: 1.2,
  /** Stars that were saved for the next ray wait this long for it. */
  keeps: 2.5,
};

/** How far a small attacker is sent, and a heavy one. */
export const BANISH = { far: 280, heavy: 110 };

export const BLINK = {
  reach: 230, stamina: 25, rest: 5, mercy: 0.12,
  /** When the rift falls in, how far it reaches, what it deals, and which part of the way it drags the small ones. */
  falls: 0.6, pulls: 110, times: 0.7, drags: 0.55,
};

export const PRISM = { reach: 300, lasts: 8, radius: 13, /** How many rays come out, how far they reach, and how strong each is. */ rays: 3, leaps: 260, times: 0.65 };

export const DEATH = { windup: 0.9, pace: 0.25, reach: 1000, half: 9, recovery: 0.45, /** A boss only loses this much. */ boss: 60 };

/** What the wizard's items and nodes come down to. */
export const ARCANE = {
  mirror: { times: 0.55, cost: 10 },
  afterglow: 2, recoil: { far: 75, mercy: 0.22 },
  lens: { slack: 0.13, times: 1.5 }, through: 0.25, stare: { more: 0.25, most: 2 }, dust: 15,
  undertow: 0.95, back: 2, slipstream: 1, nowhere: { soon: 0.2, near: 190 },
  shatter: 110, idol: 1.5,
  residue: 1.5, echo: { after: 0.35, times: 0.5 },
  monolith: { slower: 1.4, half: 14 }, splinter: { stars: 3, times: 0.75 }, regrowth: 4,
  composure: 2, collision: 420,
  cascade: 2, horizon: 1.6, singularity: 2,
};

// Swords

const longer = (slash: Slash, time: number, reach: number): Slash =>
  ({ ...slash, windup: slash.windup * time, active: slash.active * time, recovery: slash.recovery * time, reach: Math.round(slash.reach * reach) });
/** How each sword swings. The last one of a combo is its finisher. */
export const COMBOS: Record<'plain' | 'heavy' | 'thrust', Slash[]> = {
  plain: COMBO,
  heavy: [longer(COMBO[0], 1.4, 1.25), longer(COMBO[2], 1.4, 1.25)],
  thrust: COMBO.map((s) => ({ ...s, arc: s.finisher ? 58 : 44, reach: s.reach + 24, step: s.step + 8 })),
};
/** Slashes that aren't part of any sword's combo. */
export const BLOWS = {
  /** Out of a dash, which counts as the second of a combo. */
  cut: { ...COMBO[1], windup: 0.03, arc: 210, reach: 72, step: 0, push: 35 },
  /** Through whoever was deflected. */
  riposte: { windup: 0.05, active: 0.14, recovery: 0.26, arc: 90, reach: 56, stamina: 12, step: 90, push: 15, finisher: true },
  /** After the finisher. No dash gets out of it. */
  overreach: { windup: 0.3, active: 0.13, recovery: 0.55, arc: 230, reach: 104, stamina: 36, step: 46, push: 120, finisher: true },
} satisfies Record<string, Slash>;

/** What the effects of items and nodes come down to. */
export const EFFECTS = {
  fluent: 1.5,
  drop: { glint: 0.8, slack: 0.1, longest: 1.25, times: 2 },
  point: { behind: 2, front: 0.75 },
  threaded: 3,
  ledger: { lasts: 4, most: 25, reach: 110 },
  leash: { lasts: 2, more: 1.75, others: 0.75 },
  strikeBack: { lasts: 2, part: 0.4, perDamage: 1 },
  iron: { deflects: 3, within: 6, reach: 160 },
  afterimage: 1,
  secondWind: 3,
  wounds: { lasts: 5, bursts: 40, reach: 110 },
  fireproof: 0.5,
  quench: { lasts: 4, burns: 3 },
  forge: { lasts: 2, reach: 78, size: 38, pieces: 10 },
  whetted: 0.8,
  variety: { part: 0.5, resolve: 75 },
  reelIn: 26,
  grudge: { heals: 12, resolve: 40, finishers: 3 },
  beat: { slack: 0.08, cuts: 100, wide: 26 },
  crown: { needs: 50, flasks: 0.5 },
  wall: { push: 2, lasts: 0.4, speed: 130 },
  riposte: 0.8,
  provoke: 280,
  standFast: 0.5,
  judged: { lasts: 3, reach: 320 },
  pain: 1.25,
  rampage: 4,
  bloodPrice: 4,
  lastThird: { part: 0.35, heals: 6 },
  behindYou: 1,
  doubleStep: { early: 0.05, late: 0.1, far: 2, cost: 0.5, hasty: 2 },
  heelTurn: 0.7,
  meet: 2,
  untouched: 3,
};

// Progress

export const LEVELS = { most: 100, first: 100, grows: 1.155 };
/** A drop isn't luck: every kill is worth something, and the one that fills the meter drops the orb. */
export const ORBS = {
  worth: { goblet: 1, goblin: 4, ogre: 15, king: 0, slinger: 1, doorman: 4, cutter: 4, firebug: 3, mimic: 5, fuse: 1.5, burrower: 4, acolyte: 2.5 },
  /** The uncommon and rare meters count what the dead were worth, and the epic one counts bosses. */
  uncommon: 135, rare: 540, epic: 6,
};
