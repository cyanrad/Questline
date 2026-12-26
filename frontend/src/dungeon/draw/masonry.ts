import { Container, Graphics, Sprite, TilingSprite, type Texture } from 'pixi.js';
import type { Door, Edge, Room, Wall } from '../data/rooms.ts';
import type { Floor } from '../data/village.ts';
import { dice, type Rect, type Vec } from '../rules/geometry.ts';
import { SQUARE } from '../tuning.ts';
import { once } from './actors.ts';
import * as ground from './ground.ts';
import * as paint from './textures.ts';

/** What stands around a room and in it, and what lies on its floor. None of this moves. */

const tiled = (texture: Texture, { x, y, w, h }: Rect): TilingSprite => {
  const view = new TilingSprite({ texture, width: w, height: h, position: { x, y } });
  // The pattern goes on from one piece to the next.
  view.tilePosition.set(-x, -y);
  return view;
};

/** The roofs of the island: rust, brown, and here and there the violet of the tower. */
const ROOFS = [0xb4563c, 0x9c4a36, 0xa8623f, 0x75596b];

export interface Flame { at: Vec; size: number }

/** A house from above, with a ridge and the front that faces the street. Where it burns is added to `flames`. */
export function house(b: Rect, alight: boolean, flames: Flame[]): Container {
  const next = dice(Math.round(b.x * 7 + b.y * 13 + b.w));
  const view = new Container();
  const front = ground.FACE.house;
  const [w, h] = [b.w, b.h - front];
  const roof = tiled(once('roof', ground.roof), { x: b.x, y: b.y, w, h });
  roof.tint = ROOFS[Math.floor(next() * ROOFS.length)];
  view.addChild(roof);

  // Four slopes, of which the one toward the street gets the most light.
  const [x0, y0, x1, y1] = [b.x, b.y, b.x + w, b.y + h];
  const half = Math.min(w, h) / 2;
  const [a, z] = w >= h ? [{ x: x0 + half, y: y0 + half }, { x: x1 - half, y: y0 + half }] : [{ x: x0 + half, y: y0 + half }, { x: x0 + half, y: y1 - half }];
  const g = new Graphics();
  const slope = (points: number[], dark: number): Graphics => g.poly(points).fill({ color: 0x140a10, alpha: dark });
  if (w >= h) {
    slope([x0, y0, x1, y0, z.x, z.y, a.x, a.y], 0.5);
    slope([x1, y0, x1, y1, z.x, z.y], 0.34);
    slope([x0, y0, a.x, a.y, x0, y1], 0.2);
  } else {
    slope([x0, y0, x1, y0, a.x, a.y], 0.5);
    slope([x1, y0, x1, y1, z.x, z.y, a.x, a.y], 0.34);
    slope([x0, y0, a.x, a.y, z.x, z.y, x0, y1], 0.14);
  }
  for (const [cx, cy, to] of [[x0, y0, a], [x1, y0, w >= h ? z : a], [x0, y1, w >= h ? a : z], [x1, y1, z]] as const) g.moveTo(cx, cy).lineTo(to.x, to.y);
  g.moveTo(a.x, a.y).lineTo(z.x, z.y).stroke({ color: 0xffd9b8, width: 3, alpha: 0.32 });
  g.rect(x0, y0, w, h).stroke({ color: 0x140a08, width: 2.5, alpha: 0.8, alignment: 1 });
  view.addChild(g);

  const wall = tiled(once('front', () => ground.face('house')), { x: b.x, y: y1, w, h: front });
  wall.tilePosition.set(0, 0);
  view.addChild(wall);
  for (let x = 60; x < w - 30; x += 60) {
    if (next() < 0.42) view.addChild(new Sprite({ texture: once('lattice', ground.lattice), anchor: 0.5, position: { x: b.x + x + (x % 120 ? -28 : 28), y: y1 + 15 } }));
  }
  view.addChild(new Graphics().rect(x0, y1 - 2, w, 5).fill({ color: 0x140a08, alpha: 0.75 }));

  if (!alight) {
    view.addChild(new Sprite({ texture: once('chimney', ground.chimney), anchor: 0.5, position: { x: a.x + (z.x - a.x) * 0.8 + 4, y: a.y + (z.y - a.y) * 0.8 - 22 } }));
    return view;
  }
  // The fire has eaten its way through from below.
  const holes = Math.max(2, Math.round((w * h) / 21000));
  for (let i = 0; i < holes; i++) {
    const at = { x: x0 + w * ((i + 0.5) / holes) + (next() - 0.5) * 24, y: y0 + h * (0.34 + next() * 0.36) };
    const r = 20 + next() * 13;
    const ragged = (size: number): number[] => {
      const roll = dice(i * 5 + Math.round(b.x));
      return Array.from({ length: 11 }, (_, k) => {
        const far = r * size * (0.68 + roll() * 0.42);
        return [at.x + Math.cos((k / 11) * 6.283) * far * 1.25, at.y + Math.sin((k / 11) * 6.283) * far];
      }).flat();
    };
    view.addChild(new Graphics().poly(ragged(1.3)).fill({ color: 0x120a08, alpha: 0.85 }).poly(ragged(1)).fill(0x4a1206).poly(ragged(0.62)).fill(0x9c3209));
    for (const [dx, size] of [[-r * 0.5, 0.8], [r * 0.45, 1.2]]) flames.push({ at: { x: at.x + dx, y: at.y + r * 0.45 }, size: size * (0.85 + next() * 0.3) });
  }
  return view;
}

/** The streets around the room: rows of houses with gaps where the doors lead on. */
export function terraces(room: Room, flames: Flame[]): { view: Container; area: Rect }[] {
  const next = dice(room.width * 3 + room.height + room.chamber!.id * 17);
  const found: { view: Container; area: Rect }[] = [];
  const doors = room.chamber!.doors.filter((d) => d.gate);
  const [far, deep, gap] = [1500, 300, 8];
  const put = (b: Rect, near: boolean): void => {
    found.push({ view: house(b, next() < (near ? 0.2 : 0.12), flames), area: { ...b, y: b.y - 60, h: b.h + 60 } });
  };
  const row = (from: number, to: number, holes: Rect[], along: 'x' | 'y', make: (at: number, long: number) => void): void => {
    const cuts = holes.map((r) => (along === 'x' ? [r.x, r.x + r.w] : [r.y, r.y + r.h])).sort((p, q) => p[0] - q[0]);
    let at = from;
    for (const [end, resume] of [...cuts, [to, to]]) {
      while (end - at > 1) {
        let long = SQUARE * (4 + Math.floor(next() * 4));
        if (end - at - long < SQUARE * 3) long = end - at;
        make(at, long - (at + long < to ? gap : 0));
        at += long;
      }
      at = resume;
    }
  };
  for (let i = 0; i < far / deep - 1; i++) {
    const out = i * (deep + gap);
    const facing = (dx: number, dy: number): Rect[] => doors.filter((d) => d.dx === dx && d.dy === dy).map((d) => d.gate!);
    row(-far / 2, room.width + far / 2, facing(0, -1), 'x', (x, w) => put({ x, y: SQUARE - deep - out, w, h: deep }, !i));
    row(-far / 2, room.width + far / 2, facing(0, 1), 'x', (x, w) => put({ x, y: room.height - SQUARE + out, w, h: deep }, !i));
    row(SQUARE, room.height - SQUARE, facing(-1, 0), 'y', (y, h) => put({ x: SQUARE - deep - out, y, w: deep, h }, !i));
    row(SQUARE, room.height - SQUARE, facing(1, 0), 'y', (y, h) => put({ x: room.width - SQUARE + out, y, w: deep, h }, !i));
  }
  return found;
}

/** The front of bricks or rock, wherever a wall stands above the floor. */
export function fronts(edges: Edge[]): Container {
  const all = new Container();
  for (const e of edges) {
    if (e.dy !== 1 || (e.looks !== 'bricks' && e.looks !== 'rock')) continue;
    const { looks } = e;
    const high = ground.FACE[looks];
    const view = tiled(once(`front ${looks}`, () => ground.face(looks)), { x: e.x0, y: e.y0 - high, w: e.x1 - e.x0, h: high });
    view.tilePosition.set(-e.x0, 0);
    all.addChild(view);
  }
  return all;
}

/** Where the floor ends: a worn line of light on bricks, broken stone in the caves, branches in the fields. */
export function borders(edges: Edge[], id: number): Container {
  const all = new Container();
  const g = all.addChild(new Graphics());
  const next = dice(id * 7 + 3);
  for (const { x0, y0, x1, y1, looks = 'bricks', dx = 0, dy = 0 } of edges) {
    const long = Math.hypot(x1 - x0, y1 - y0);
    const at = (part: number, out: number): Vec => ({ x: x0 + (x1 - x0) * part + dx * out, y: y0 + (y1 - y0) * part + dy * out });
    if (looks === 'bricks') g.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0xd8cfc5, width: 1.6, alpha: 0.5 });
    else if (looks === 'rock') {
      const count = Math.max(2, Math.round(long / 17));
      const teeth = Array.from({ length: count + 1 }, (_, i) => at(i / count, i % count ? next() * 12 - 1 : 3));
      const [from, to] = [at(0, -3), at(1, -3)];
      g.poly([from, ...teeth, to]).fill(dy === 1 ? 0x1c2429 : 0x5d6f79);
      g.moveTo(teeth[0].x, teeth[0].y);
      for (const t of teeth) g.lineTo(t.x, t.y);
      g.stroke({ color: dy === 1 ? 0x0e1316 : 0x9fb4be, width: 1.8, alpha: 0.7 });
    } else if (looks === 'trees') {
      for (let far = 12; far < long; far += 34 + next() * 16) {
        const p = at(far / long, -20 + next() * 12);
        const kind = next() < 0.12 ? 3 : Math.floor(next() * 3);
        const tree = new Sprite({ texture: once(`fir ${kind}`, () => ground.tree(kind)), anchor: 0.5, position: p, rotation: next() * 6 });
        tree.setSize(66 + next() * 34);
        all.addChild(tree);
      }
    }
  }
  // Nothing in a cave has a right angle.
  for (const a of edges) for (const b of edges) {
    if (a.looks !== 'rock' || b.looks !== 'rock' || !a.dy || !b.dx) continue;
    for (const [px, qx] of [[a.x0, a.x1], [a.x1, a.x0]]) for (const [py, qy] of [[b.y0, b.y1], [b.y1, b.y0]]) {
      if (px !== b.x0 || py !== a.y0 || Math.sign(qx - px) !== b.dx || Math.sign(qy - py) !== a.dy) continue;
      const [sx, sy, big] = [b.dx, a.dy, 24 + next() * 12];
      const line = [[0, big + 6], [6 + next() * 3, big - 8], [13, 14 + next() * 4], [big - 9, 7], [big + 6, 0]].map(([x, y]) => ({ x: px + sx * x, y: py + sy * y }));
      const back = { x: px - sx * 4, y: py - sy * 4 };
      g.poly([back, ...line]).fill(a.dy === 1 ? 0x2b363c : 0x5d6f79);
      g.moveTo(line[0].x, line[0].y);
      for (const p of line) g.lineTo(p.x, p.y);
      g.stroke({ color: 0x9fb4be, width: 1.6, alpha: 0.5 });
    }
  }
  return all;
}

/** It gets dark around a room, so that the eye stays in it. */
export function veil({ width, height }: Room): Graphics {
  const g = new Graphics();
  const [steps, wide, far] = [26, 12, 1500];
  for (let i = 0; i < steps; i++) {
    const [out, next] = [i * wide, i === steps - 1 ? far : (i + 1) * wide];
    const [x0, y0, x1, y1] = [-out, -out, width + out, height + out];
    const more = next - out;
    g.rect(x0 - more, y0 - more, x1 - x0 + 2 * more, more).rect(x0 - more, y1, x1 - x0 + 2 * more, more).rect(x0 - more, y0, more, y1 - y0).rect(x1, y0, more, y1 - y0);
    g.fill({ color: 0x060607, alpha: 0.9 * ((i + 1) / steps) ** 0.9 });
  }
  return g;
}

/** The sides of the way on, as if they were the edge of the room. */
export function verges(d: Door, looks: Edge['looks']): Edge[] {
  const { x, y, w, h } = d.gate!;
  const long = SQUARE * 8;
  if (d.dx) {
    const from = d.dx > 0 ? x + w : x - long;
    return [{ x0: from, y0: y, x1: from + long, y1: y, looks, dx: 0, dy: 1 }, { x0: from, y0: y + h, x1: from + long, y1: y + h, looks, dx: 0, dy: -1 }];
  }
  const from = d.dy > 0 ? y + h : y - long;
  return [{ x0: x, y0: from, x1: x, y1: from + long, looks, dx: 1, dy: 0 }, { x0: x + w, y0: from, x1: x + w, y1: from + long, looks, dx: -1, dy: 0 }];
}

/** The way on, which goes a little further than anybody can see. */
export function passage(d: Door, floor: Floor): Container {
  const view = new Container();
  const long = SQUARE * 9;
  const { x, y, w, h } = d.gate!;
  const area = d.dx ? { x: d.dx > 0 ? x : x + w - long, y, w: long, h } : { x, y: d.dy > 0 ? y : y + h - long, w, h: long };
  view.addChild(tiled(once(floor, ground.FLOORS[floor]), area));
  const g = new Graphics();
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const from = (long * i) / steps;
    const [a, b] = d.dx ? [d.dx > 0 ? area.x + from : area.x + area.w - from - long / steps, area.y] : [area.x, d.dy > 0 ? area.y + from : area.y + area.h - from - long / steps];
    g.rect(a, b, d.dx ? long / steps + 0.5 : w, d.dy ? long / steps + 0.5 : h).fill({ color: 0x050506, alpha: Math.min(0.6, (i / steps) * 1.2) });
  }
  // The walls on both sides throw some shade into it.
  for (const side of [0, 1]) for (const [wide, alpha] of [[7, 0.4], [16, 0.25]]) {
    if (d.dx) g.rect(area.x, side ? y + h - wide : y, area.w, wide);
    else g.rect(side ? x + w - wide : x, area.y, wide, area.h);
    g.fill({ color: 0x000000, alpha });
  }
  view.addChild(g);
  return view;
}

const LIES: Record<Floor, string[]> = {
  cobbles: ['rubble', 'straw', 'ash', 'ash', 'puddle'], soil: ['grass', 'grass', 'grass', 'bones', 'rubble'], planks: ['straw', 'rubble', 'ash'],
  slabs: ['bones', 'rubble', 'puddle', 'straw'], rock: ['mushrooms', 'rubble', 'rubble', 'bones', 'puddle'], hall: ['bones', 'ash', 'rubble'], rug: [],
};

/** Puts some of it into the corners, and little in the way of the fight. Those that glow are told. */
export function litter(room: Room, glows: (at: Vec) => void): Container {
  const all = new Container();
  const id = room.chamber!.id;
  const next = dice(id * 101 + 9);
  const [{ floor }, ...rugs] = room.floors;
  const inside = (b: Rect, x: number, y: number, more = 0): boolean => x > b.x - more && x < b.x + b.w + more && y > b.y - more && y < b.y + b.h + more;
  const taken = [...room.walls, ...room.fires, ...room.beams, ...rugs, ...room.chamber!.doors.flatMap((d) => (d.gate ? [d.gate] : [{ x: d.x - 60, y: d.y - 60, w: 120, h: 120 }]))];
  let left = Math.round((room.width * room.height) / SQUARE ** 2 / 24);
  for (let tries = 0; tries < 900 && left; tries++) {
    const [x, y] = [next() * room.width, next() * room.height];
    if (taken.some((b) => inside(b, x, y, 24))) continue;
    const beside = room.walls.some((b) => b.looks !== 'basket' && inside(b, x, y, 58));
    if (!beside && next() < 0.93) continue;
    const what = LIES[floor][Math.floor(next() * LIES[floor].length)];
    const kind = Math.floor(next() * 3);
    all.addChild(new Sprite({ texture: once(`${what} ${kind}`, () => ground.litter(what, kind)), anchor: 0.5, alpha: 0.92, position: { x, y }, rotation: what === 'grass' || what === 'puddle' ? 0 : next() * 6, scale: 0.8 + next() * 0.4 }));
    if (what === 'mushrooms') glows({ x, y });
    taken.push({ x: x - 30, y: y - 30, w: 60, h: 60 });
    left--;
  }
  return all;
}

/** A low thing that takes up a whole piece. Tables are as long as they are, and everything else is one next to the other. */
export function low(wall: Wall): Container {
  const view = new Container();
  if (wall.looks === 'table') {
    view.addChild(new Sprite({ texture: once(`table ${wall.w} ${wall.h}`, () => ground.table(wall.w, wall.h)), position: { x: wall.x, y: wall.y } }));
    return view;
  }
  const looks = wall.looks as Parameters<typeof ground.thing>[0];
  const next = dice(Math.round(wall.x * 3 + wall.y));
  const texture = wall.looks === 'basket' ? once('basket', ground.basket) : once(looks, () => ground.thing(looks));
  const upright = looks === 'grave' || wall.looks === 'basket';
  for (let y = 0; y < wall.h; y += SQUARE) for (let x = 0; x < wall.w; x += SQUARE) {
    view.addChild(new Sprite({ texture, anchor: 0.5, position: { x: wall.x + x + SQUARE / 2, y: wall.y + y + SQUARE / 2 }, rotation: upright ? 0 : (Math.floor(next() * 4) * Math.PI) / 2 }));
  }
  return view;
}

export function top(wall: Wall): Container {
  const view = new Container();
  const texture = wall.looks === 'rock' ? once('cliff', ground.cliff) : wall.looks === 'trees' ? once('trees', ground.trees) : once('bricks', paint.bricks);
  view.addChild(tiled(texture, wall));
  return view;
}

/** The hem of a rug. */
export function hem({ x, y, w, h }: Rect): Graphics {
  const g = new Graphics().rect(x + 5, y + 5, w - 10, h - 10).stroke({ color: 0xb98a43, width: 3, alpha: 0.75 });
  const across = w < h;
  for (let i = 4; i < (across ? w : h); i += 7) for (const end of [0, 1]) {
    if (across) g.moveTo(x + i, end ? y + h : y).lineTo(x + i, end ? y + h + 6 : y - 6);
    else g.moveTo(end ? x + w : x, y + i).lineTo(end ? x + w + 6 : x - 6, y + i);
  }
  return g.stroke({ color: 0xa57a45, width: 1.6, alpha: 0.6 });
}
