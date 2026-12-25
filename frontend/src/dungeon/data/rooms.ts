import type { Rect, Vec } from '../rules/geometry.ts';
import type { EnemyKind } from './enemies.ts';
import type { Floor } from './village.ts';

/** The low ones block the way, but everybody looks over them. */
export const LOW = ['basket', 'crates', 'grave', 'table', 'barrel', 'boulder', 'stump'] as const;
export type Low = (typeof LOW)[number];
export interface Wall extends Rect { looks: 'bricks' | 'house' | 'rock' | Low }
export const isLow = (wall: Wall): boolean => (LOW as readonly string[]).includes(wall.looks);
export interface Edge { x0: number; y0: number; x1: number; y1: number }
export interface Patch extends Rect { floor: Floor }
/** It burns for this many more seconds. */
export interface Fire extends Rect { left: number; /** Only smoulders for this long. */ starts?: number; /** Made by the player, whom it doesn't hurt. */ mine?: boolean }
/** Hangs by a thread until somebody comes close, and burns where it falls. */
export interface Beam extends Rect { state: 'hangs' | 'falls' | 'lies'; t: number }
/** Leads from one layer (a) to one below it (b). The hole only leads down, and the grate only opens from below. */
export interface Link { kind: 'stairs' | 'hole' | 'grate'; a: Vec; b: Vec }

export interface Room {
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
  /** From the top down. */
  layers?: { id: string; area: Rect }[];
  /** Where each part of a whole dungeon is. The king lives in the one called hall. */
  places: Record<string, Rect>;
  /** Falls shut behind whoever enters the hall. */
  gate?: Rect;
}

const EDGE = 60;

const bricks = (x: number, y: number, w: number, h: number): Wall => ({ x, y, w, h, looks: 'bricks' });

/** Four walls around a room. They are thick, so that nothing gets through however fast it is. */
const around = (width: number, height: number): Wall[] => [
  bricks(-EDGE, -EDGE, width + 2 * EDGE, EDGE),
  bricks(-EDGE, height, width + 2 * EDGE, EDGE),
  bricks(-EDGE, 0, EDGE, height),
  bricks(width, 0, EDGE, height),
];
const outline = ({ x, y, w, h }: Rect): Edge[] => [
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
