import type { Rect, Vec } from '../rules/geometry.ts';
import type { EnemyKind } from './enemies.ts';
import type { Made } from './made.ts';
import type { District, Floor, PlanId } from './village.ts';
import type { WorldId } from './worlds.ts';

/** The low ones block the way, but everybody looks over them. */
export const LOW = ['basket', 'crates', 'grave', 'table', 'barrel', 'boulder', 'stump'] as const;
export type Low = (typeof LOW)[number];
export interface Wall extends Rect { looks: 'bricks' | 'house' | 'rock' | 'trees' | Low; /** A house that burns. */ alight?: boolean; /** Part of what is around a room, and not of what stands in it. */ outer?: boolean }
export const isLow = (wall: Wall): boolean => (LOW as readonly string[]).includes(wall.looks);
export interface Edge { x0: number; y0: number; x1: number; y1: number; /** What the wall is made of, and which way the floor lies. Bricks if nothing is said. */ looks?: Wall['looks']; dx?: number; dy?: number }
export interface Patch extends Rect { floor: Floor }
/** It burns for this many more seconds. */
export interface Fire extends Rect { left: number; /** Only smoulders for this long. */ starts?: number; /** Made by the player, whom it doesn't hurt. */ mine?: boolean }
/** Hangs by a thread until somebody comes close, and burns where it falls. */
export interface Beam extends Rect { state: 'hangs' | 'falls' | 'lies'; t: number }
/** Leads from one layer (a) to one below it (b). The hole only leads down, and the grate only opens from below. */
export interface Link { kind: 'stairs' | 'hole' | 'grate'; a: Vec; b: Vec }

/** How a room lies this time: in a mirror from left to right (x), from top to bottom (y), and then on its side (across). */
export interface Turn { x?: boolean; y?: boolean; across?: boolean }

export interface Stop extends Vec {
  id: number;
  /** Which room it is this time. */
  plan: PlanId;
  depth: number;
  next: number[];
  turn?: Turn;
  /** Who waits in its hall, and a number from 0 to 1 that says where. */
  boss?: EnemyKind;
  seat?: number;
  /** Who stands in for some of its guards this time, by their letters. */
  others?: Record<string, EnemyKind>;
  /** What lies in it, and a number that says where. */
  finds?: { what: Made; roll: number }[];
  /** How dark it is, if not as usual in its district. */
  dark?: number;
}
/** It stands in the wall itself, where the bars are until nobody is left. */
export interface Door extends Vec { to: number; dx: number; dy: number; hatch?: boolean; /** The three squares that the bars take up. */ gate?: Rect; /** Where whoever comes through it stands. */ inside: Vec }
export interface Chamber { world: WorldId; route: Stop[]; id: number; district: District; doors: Door[] }

export interface Room {
  chamber?: Chamber;
  width: number;
  height: number;
  walls: Wall[];
  /** Where the ground meets a wall, just for drawing. */
  edges: Edge[];
  floors: Patch[];
  fires: Fire[];
  beams: Beam[];
  links: Link[];
  /** Fire baskets. */
  torches: Vec[];
  /** What glows by itself in the caves. */
  crystals?: Vec[];
  start: Vec;
  enemies: { kind: EnemyKind; x: number; y: number; /** Degrees. */ facing: number; group?: number; /** Where it walks to and fro. */ rounds?: Vec[] }[];
  /** What can be picked up. */
  finds?: (Vec & { what: Made })[];
  /** From the top down. */
  layers?: { id: string; area: Rect }[];
  /** Where each part of a whole dungeon is. The boss lives in the one called hall. */
  places: Record<string, Rect>;
  /** Who that is, if it isn't the king, and where he waits. */
  boss?: EnemyKind;
  seat?: Vec;
  /** How bright the ground is without any light, if not as usual there. */
  ambient?: number;
  /** Falls shut behind whoever enters the hall. */
  gate?: Rect;
}

const EDGE = 60;

const bricks = (x: number, y: number, w: number, h: number): Wall => ({ x, y, w, h, looks: 'bricks' });

/** Four walls around a room. They are thick, so that nothing gets through however fast it is. */
export const around = (width: number, height: number, thick = EDGE, looks: Wall['looks'] = 'bricks'): Wall[] => [
  { x: -thick, y: -thick, w: width + 2 * thick, h: thick, looks, outer: true },
  { x: -thick, y: height, w: width + 2 * thick, h: thick, looks, outer: true },
  { x: -thick, y: 0, w: thick, h: height, looks, outer: true },
  { x: width, y: 0, w: thick, h: height, looks, outer: true },
];
export const outline = ({ x, y, w, h }: Rect): Edge[] => [
  { x0: x, y0: y, x1: x + w, y1: y }, { x0: x + w, y0: y, x1: x + w, y1: y + h },
  { x0: x, y0: y + h, x1: x + w, y1: y + h }, { x0: x, y0: y, x1: x, y1: y + h },
];

const [WIDTH, HEIGHT] = [1900, 1200];
const PILLARS = [bricks(270, 200, 74, 74), bricks(1330, 270, 74, 210), bricks(620, 830, 280, 74)];

/** The plain room in which the fighting is tuned. */
export const PRACTICE: Room = {
  width: WIDTH,
  height: HEIGHT,
  walls: [...around(WIDTH, HEIGHT), ...PILLARS],
  edges: [{ x: 0, y: 0, w: WIDTH, h: HEIGHT }, ...PILLARS].flatMap(outline),
  floors: [{ x: 0, y: 0, w: WIDTH, h: HEIGHT, floor: 'slabs' }],
  fires: [],
  beams: [],
  links: [],
  torches: [{ x: 640, y: 4 }, { x: 1330, y: 375 }, { x: 760, y: 830 }, { x: 4, y: 640 }, { x: 1896, y: 860 }, { x: 1300, y: 1196 }, { x: 344, y: 237 }],
  start: { x: 420, y: 600 },
  enemies: [
    { kind: 'goblet', x: 860, y: 480, facing: 200 },
    { kind: 'goblin', x: 1080, y: 720, facing: 20 },
    { kind: 'ogre', x: 1560, y: 640, facing: 90 },
  ],
  places: {},
};
