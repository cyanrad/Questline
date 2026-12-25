import type { EnemyKind } from './enemies.ts';
import type { Rect } from '../rules/geometry.ts';

export interface Room {
  width: number;
  height: number;
  walls: Rect[];
  start: { x: number; y: number };
  enemies: { kind: EnemyKind; x: number; y: number; /** Degrees. */ facing: number }[];
}

const EDGE = 60;

/** Four walls around a room. They are thick, so that nothing gets through however fast it is. */
const around = (width: number, height: number): Rect[] => [
  { x: -EDGE, y: -EDGE, w: width + 2 * EDGE, h: EDGE },
  { x: -EDGE, y: height, w: width + 2 * EDGE, h: EDGE },
  { x: -EDGE, y: 0, w: EDGE, h: height },
  { x: width, y: 0, w: EDGE, h: height },
];

/** The plain room in which the fighting is tuned. */
export const PRACTICE: Room = {
  width: 1900,
  height: 1200,
  walls: [...around(1900, 1200), { x: 270, y: 200, w: 74, h: 74 }, { x: 1330, y: 270, w: 74, h: 210 }, { x: 620, y: 830, w: 280, h: 74 }],
  start: { x: 420, y: 600 },
  enemies: [
    { kind: 'goblet', x: 860, y: 480, facing: 200 },
    { kind: 'goblin', x: 1080, y: 720, facing: 20 },
    { kind: 'ogre', x: 1560, y: 640, facing: 90 },
  ],
};
