import { flushSync, mount, unmount } from 'svelte';
import { inkImage } from '../../bosses/image.ts';
import ItemIcon from '../menu/ItemIcon.svelte';
import { CLASSES, type AbilityId, type AbilitySlot, type ClassId } from '../data/abilities.ts';
import { DIVISIONS, EMBLEMS } from '../data/divisions.ts';
import { ENEMY, isBoss, type EnemyKind } from '../data/enemies.ts';
import { NODE_GLYPHS, type Glyph } from '../data/glyphs.ts';
import { CONSUMABLES, RESOURCES } from '../data/goods.ts';
import { ITEMS, STARTS, topOf, wearer, type ItemId } from '../data/items.ts';
import type { Stroke } from '../data/looks.ts';
import type { Made } from '../data/made.ts';
import { LINES, NODES, TREES, nodesOf, type NodeId } from '../data/nodes.ts';
import { PRACTICE, type Room } from '../data/rooms.ts';
import { STYLES } from '../data/styles.ts';
import { WORLDS } from '../data/worlds.ts';
import { makeKit } from '../rules/kit.ts';
import { lesson, type Lesson } from '../rules/lesson.ts';
import { roomAlone } from '../rules/map.ts';
import { install, keyOf, type Piece } from '../rules/made/install.ts';
import { apart } from '../rules/made/svg.ts';
import { World } from '../rules/world.ts';
import { renewTextures } from './actors.ts';
import { Scene } from './scene.ts';

/** One part of a picture: already painted, or still a drawing that has to be decoded. */
interface Shot { width: number; height: number; image: HTMLCanvasElement | string; ground?: string; /** Behind it, as large. */ under?: string }

/** The first picture is what a card shows. The robot sees all of them on one sheet. */
const [CARD, GAP, WIDE] = [400, 8, 1120];
const NIGHT = '#0b0b0d';
/** What islands and trees are drawn on, as in the game. */
const PAPER = [27, 27, 31];
/** Where everybody stands. */
const [X, Y] = [520, 400];

let studio: Promise<Scene> | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
let turn: Promise<unknown> = Promise.resolve();
let canvas: HTMLCanvasElement;

/** One picture after the other, on a stage that is put away once nobody needs it. */
function staged<T>(work: (scene: Scene) => Promise<T>): Promise<T> {
  const mine = turn.then(async () => {
    clearTimeout(closing);
    studio ??= (async () => {
      const scene = new Scene();
      // A canvas can't be drawn on again once its stage was put away. Pixi would try forever.
      canvas = document.createElement('canvas');
      await scene.open(canvas, 2, false);
      return scene;
    })();
    try {
      return await work(await studio);
    } finally {
      closing = setTimeout(() => {
        void studio?.then((scene) => scene.close(), () => {});
        studio = null;
      }, 8000);
    }
  });
  turn = mine.catch(() => {});
  return mine;
}

/**
 * Paints something that was made. For that it has to be in the game for a moment, together with `others`. Nothing else
 * runs meanwhile, and at the end what `now` gives is in the game again.
 */
export const depict = (piece: Piece, others: readonly Piece[], now: () => readonly Piece[], all: boolean): Promise<HTMLCanvasElement> =>
  staged(async (scene) => {
    let shots: Shot[];
    install([...others.filter((o) => o.id !== piece.id), piece]);
    renewTextures();
    try {
      shots = shotsOf(scene, piece, all);
    } finally {
      install(now());
      renewTextures();
    }
    return compose(shots, all ? 1 : 2);
  });

/** At which sides the picture of an island goes on beyond its sheet. A glow may fade into the edge. */
export function cutOff(island: HTMLCanvasElement): string[] {
  const { width, height } = island;
  const g = island.getContext('2d')!;
  const [r, b] = [width - 1, height - 1];
  const sides: [string, number, number, number, number][] = [['at the top', 0, 0, width, 1], ['on the right', r, 0, 1, height], ['at the bottom', 0, b, width, 1], ['on the left', 0, 0, 1, height]];
  return sides.filter(([, x, y, w, h]) => {
    const { data } = g.getImageData(x, y, w, h);
    let drawn = 0;
    for (let i = 0; i < data.length; i += 4) if (PAPER.some((c, k) => Math.abs(data[i + k] - c) > 10)) drawn++;
    return drawn > 3;
  }).map(([side]) => side);
}

/** One for a card has to be sharp, and one for the robot small. */
async function compose(shots: Shot[], scale: number): Promise<HTMLCanvasElement> {
  // They fill one row after the other.
  const places: { x: number; y: number }[] = [];
  let [x, y, high, wide] = [0, 0, 0, 0];
  for (const s of shots) {
    if (x && x + s.width > WIDE) [x, y, high] = [0, y + high + GAP, 0];
    places.push({ x, y });
    x += s.width + GAP;
    high = Math.max(high, s.height);
    wide = Math.max(wide, x - GAP);
  }
  const sheet = document.createElement('canvas');
  [sheet.width, sheet.height] = [wide * scale, (y + high) * scale];
  const g = sheet.getContext('2d')!;
  g.scale(scale, scale);
  g.fillStyle = shots.length > 1 ? '#000' : NIGHT;
  g.fillRect(0, 0, wide, y + high);
  for (const [i, s] of shots.entries()) {
    const at = places[i];
    g.fillStyle = s.ground ?? NIGHT;
    g.fillRect(at.x, at.y, s.width, s.height);
    if (s.under) {
      const size = Math.min(s.width, s.height) * 1.1;
      g.drawImage(await decode(s.under), at.x + (s.width - size) / 2, at.y + (s.height - size) / 2, size, size);
    }
    g.drawImage(typeof s.image === 'string' ? await decode(s.image) : s.image, at.x, at.y, s.width, s.height);
  }
  return sheet;
}

async function decode(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function shotsOf(scene: Scene, piece: Piece, all: boolean): Shot[] {
  const key = keyOf(piece.id);
  switch (piece.kind) {
    case 'item': return ofItem(scene, key, all);
    case 'node': return ofNode(scene, key, all);
    case 'class': return ofClass(scene, key, all);
    case 'enemy': return ofFoe(scene, key, all);
    case 'boss': return ofFoe(scene, key, all);
    case 'chamber': return [ofRoom(scene, key, all)];
    case 'resource': return [strokes(RESOURCES[key].look)];
    case 'consumable': return [strokes(CONSUMABLES[key].look)];
    case 'world': return [ofIsland(key)];
  }
}

// On the stage

/** Copies the stage before the browser wipes it. */
function copy(width: number, height: number): Shot {
  const image = document.createElement('canvas');
  [image.width, image.height] = [canvas.width, canvas.height];
  image.getContext('2d')!.drawImage(canvas, 0, 0);
  return { width, height, image };
}

/** What a world looks like after a moment, in which nobody does anything but the fires burn. */
function snap(scene: Scene, w: World, center: { x: number; y: number }, wide: number, width: number, height: number): Shot {
  scene.resize(width, height);
  scene.frame = { center, width: wide };
  scene.reveals = true;
  scene.show(w);
  for (let i = 0; i < 24; i++) scene.draw(1 / 24, 1, { x: 0, y: 0 });
  return copy(width, height);
}

const stage = (kit: ReturnType<typeof makeKit>, more: Partial<Room> = {}): World =>
  new World({ ...PRACTICE, walls: [], edges: [], fires: [], beams: [], links: [], torches: [], enemies: [], start: { x: X, y: Y }, ambient: 0x8d8784, ...more }, 7, kit);
const still = { move: { x: 0, y: 0 }, run: false, sneak: false };

/** A class or an item in the flesh, from close by. */
function portrait(scene: Scene, kit: ReturnType<typeof makeKit>, width: number, height: number, wide = 150): Shot {
  const w = stage(kit, { ambient: 0x6a6259 });
  for (let i = 0; i < 30; i++) w.step({ ...still, aim: { x: X + 60, y: Y + 60 } });
  return snap(scene, w, { x: X + 5, y: Y + 6 }, wide, width, height);
}

/** Moments out of a lesson: as it begins, and as it works. */
function moments(scene: Scene, id: Lesson, who: ClassId, width = 366): Shot[] {
  const height = Math.round(width * 0.55);
  const run = lesson(id, who);
  scene.resize(width, height);
  scene.reveals = true;
  scene.frame = { center: run.center, width: run.width };
  scene.show(run.w);
  const last = run.cues.filter((c) => c.key).at(-1)?.at ?? 0;
  const at = [0.12, 0.3, 0.62].map((t) => last + t);
  const shots: Shot[] = [];
  const step = 1 / 40;
  for (let t = 0; shots.length < at.length; t += step) {
    run.advance(t);
    scene.draw(step, run.part, { x: 0, y: 0 });
    if (t >= at[shots.length]) shots.push(copy(width, height));
  }
  return shots;
}

/** What an item is drawn on, with some room for whatever sticks out. */
const BOX = '-16 -16 32 32';
function ofItem(scene: Scene, id: ItemId, all: boolean): Shot[] {
  const item = ITEMS[id];
  const { ink, tone } = STYLES[item.style];
  const box = document.createElement('div');
  const icon = mount(ItemIcon, { target: box, props: { item: id, size: 260, inked: true } });
  flushSync();
  const drawn = svgOf(box.querySelector('svg')!.innerHTML, 260, 260, BOX);
  void unmount(icon);
  const shot: Shot = { width: all ? 260 : CARD, height: 260, image: all ? drawn : centered(drawn, CARD, 260), under: inkImage(ink, tone) };
  if (!all) return [shot];
  const who = wearer(id);
  const kit = makeKit(20, { ...STARTS[who], [item.slot]: id }, { [id]: topOf(item) }, [], who);
  return [shot, portrait(scene, kit, 340, 260)];
}

function ofNode(scene: Scene, id: NodeId, all: boolean): Shot[] {
  const who = (Object.keys(CLASSES) as ClassId[]).find((c) => TREES[c].includes(NODES[id].division))!;
  const sign: Shot = { width: all ? 200 : CARD, height: all ? 200 : 220, image: knot(id, all ? 200 : CARD, all ? 200 : 220) };
  return all ? [sign, ...moments(scene, id, who, 298), tree(who, id)] : [sign];
}

function ofClass(scene: Scene, id: ClassId, all: boolean): Shot[] {
  const kit = makeKit(20, undefined, {}, [], id);
  if (!all) return [portrait(scene, kit, CARD, 240, 200)];
  const abilities = Object.entries(CLASSES[id].abilities) as [AbilitySlot, AbilityId][];
  return [
    portrait(scene, kit, 366, 260, 210),
    ...TREES[id].map((d): Shot => ({ width: 180, height: 180, image: inkImage(EMBLEMS[d], DIVISIONS[d].tone) })),
    ...abilities.flatMap(([, ability]) => moments(scene, ability, id)),
    tree(id),
  ];
}

function ofFoe(scene: Scene, kind: EnemyKind, all: boolean): Shot[] {
  const { radius, attacks, look } = ENEMY[kind];
  const kit = makeKit(20);
  const wide = Math.max(150, radius * 5 + (look.drawn?.long ?? 0) * 2);
  const place = (): World => {
    const w = stage(kit, { ambient: 0x7d7670, start: { x: X - radius - 60, y: Y + radius + 30 }, ...(isBoss(kind) && { boss: kind, places: { hall: { x: 0, y: 0, w: PRACTICE.width, h: PRACTICE.height } } }) });
    const e = w.boss?.enemy ?? w.add(kind, X, Y, 2.4);
    if (w.boss) w.boss.stage = 'fights';
    Object.assign(e, { x: X, y: Y, px: X, py: Y, angle: 2.4, mood: 'hunting', noticed: true });
    return w;
  };
  const first = snap(scene, place(), { x: X, y: Y }, all ? wide * 1.3 : wide, all ? 366 : CARD, 250);
  if (!all) return [first];
  return [first, ...attacks.map((attack) => {
    const w = place();
    Object.assign(w.boss?.enemy ?? w.enemies[0], { act: 'attack', attack, part: 'windup', t: attack.windup * 0.96, turn: true });
    const reach = (attack.leap ?? 0) + ('radius' in attack.shape ? attack.shape.ahead + attack.shape.radius : attack.shape.reach) + radius;
    return snap(scene, w, { x: X - Math.min(reach, 400) * 0.3, y: Y + Math.min(reach, 400) * 0.25 }, Math.max(wide * 1.3, Math.min(reach, 400) * 2.4), 366, 250);
  })];
}

/** A room from above, with all of its doors and everybody in it. */
function ofRoom(scene: Scene, plan: Made, all: boolean): Shot {
  const room = roomAlone(plan);
  const w = new World(room, 7, makeKit(20));
  // It is lit from everywhere, because this is about what is in it.
  room.ambient = all ? 0xa09a94 : 0x5c5753;
  const wide = all ? 1000 : CARD;
  const side = room.width + 90;
  return snap(scene, w, { x: room.width / 2, y: room.height / 2 }, side, wide, Math.round(((room.height + 90) / side) * wide));
}

// On paper

const text = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svgOf = (inside: string, width: number, height: number, box: string): string =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="${box}">${inside}</svg>`)}`;
/** Puts a square drawing in the middle of something wider. */
const centered = (url: string, width: number, height: number): string =>
  svgOf(decodeURIComponent(url.slice(url.indexOf(',') + 1)).replace(/^<svg [^>]*>/, `<svg x="${(width - height) / 2}" width="${height}" height="${height}" viewBox="${BOX}">`), width, height, `0 0 ${width} ${height}`);

const color = (tone: string): string => getComputedStyle(document.documentElement).getPropertyValue(tone).trim() || '#d4d4d8';

function strokes(all: Stroke[]): Shot {
  const drawn = all.map(({ d, fill, line, width }) => `<path d="${d}" fill="${fill ?? 'none'}" stroke="${line ?? 'none'}" stroke-width="${width ?? 1}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return { width: CARD, height: 220, image: svgOf(drawn, CARD, 220, `${-13 * (CARD / 220)} -13 ${26 * (CARD / 220)} 26`) };
}

const sign = ({ line = '', fill = '', faintLine = '', faintFill = '' }: Glyph, tone: string): string => {
  const pair = (l: string, f: string): string => `<path d="${f}" fill="${tone}"/><path d="${l}" fill="none" stroke="${tone}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g opacity=".5">${pair(faintLine, faintFill)}</g>${pair(line, fill)}`;
};
/** A node as it is in its tree, once it is open. */
const knotted = (id: NodeId, lit: boolean): string => {
  const tone = color(DIVISIONS[NODES[id].division].tone);
  const lights = Array.from({ length: 20 }, (_, i) => `<circle cx="${Math.cos((i * Math.PI) / 10) * 25}" cy="${Math.sin((i * Math.PI) / 10) * 25}" r="1.7" fill="${lit ? tone : '#3a3a42'}"/>`).join('');
  return `<circle r="33" fill="#26262b" stroke="#0e0e10" stroke-width="2"/>${lights}<circle r="20" fill="#141417" stroke="${lit ? tone : '#0e0e10'}" stroke-opacity=".6" stroke-width="1.5"/><g transform="scale(1.125)">${sign(NODE_GLYPHS[id], lit ? '#fff' : '#8a8a94')}</g>`;
};
const knot = (id: NodeId, width: number, height: number): string => svgOf(knotted(id, true), width, height, `${-44 * (width / height)} -44 ${88 * (width / height)} 88`);

/** A whole tree with its names, so that the robot sees where there is room and what is next to what. */
function tree(who: ClassId, lit?: NodeId): Shot {
  const UNIT = 72;
  const ids = nodesOf(who);
  const [xs, ys] = [0, 1].map((i) => ids.map((id) => NODES[id].at[i] * UNIT));
  const [left, top] = [Math.min(...xs) - 70, Math.min(...ys) - 50];
  const [wide, high] = [Math.max(...xs) + 70 - left, Math.max(...ys) + 66 - top];
  const lines = LINES.filter(([a, b]) => ids.includes(a) && ids.includes(b))
    .map(([a, b]) => `<path d="M${NODES[a].at.map((n) => n * UNIT)}L${NODES[b].at.map((n) => n * UNIT)}" stroke="#4a4a54" stroke-width="5"/>`).join('');
  const knots = ids.map((id) => `<g transform="translate(${NODES[id].at.map((n) => n * UNIT)})">${knotted(id, lit ? id === lit : true)}<text y="48" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#d4d4d8">${text(NODES[id].name)}</text></g>`).join('');
  const width = Math.min(WIDE, wide);
  return { width, height: Math.round((high / wide) * width), image: svgOf(lines + knots, width, (high / wide) * width, `${left} ${top} ${wide} ${high}`), ground: `rgb(${PAPER})` };
}

function ofIsland(id: Made): Shot {
  const world = WORLDS.find((w) => w.id === id)!;
  return { width: CARD, height: Math.round((CARD * 570) / 700), image: svgOf(apart(world.island!, id), CARD, (CARD * 570) / 700, '0 0 700 570'), ground: `rgb(${PAPER})` };
}
