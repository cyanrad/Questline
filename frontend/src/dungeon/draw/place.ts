import { Container, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js';
import { isLow, type Beam, type Fire, type Room, type Wall } from '../data/rooms.ts';
import { clamp, clear, distance, type Rect, type Vec } from '../rules/geometry.ts';
import type { World } from '../rules/world.ts';
import { BEAM, SQUARE } from '../tuning.ts';
import { once } from './actors.ts';
import * as ground from './ground.ts';
import type { Particles } from './particles.ts';
import * as paint from './textures.ts';

const EMBER = 0xff7a45;
/** How much of the ground shows without any light: a little fire is in the sky above the streets, and below it gets cold. */
const DARK: Record<string, number> = { village: 0x3d302c, cellars: 0x1e1e25, caves: 0x1d2a32, depths: 0x261a1c };
const random = (from: number, to: number): number => from + Math.random() * (to - from);

interface Light { at: Vec; size: number; strong: number; sprite: Sprite; turn: number }
interface Burning { view: Container; tongues: { sprite: Sprite; turn: number; high: number }[]; lights: Light[]; bed: TilingSprite }

/** Everything that doesn't fight: ground, walls, fire, light and shadow. */
export class Place {
  readonly ground = new Container({ isRenderGroup: true });
  /** The tops of the walls. No shadow falls on them, or it would cut them into pieces. */
  readonly tops = new Container({ isRenderGroup: true });
  /** What the player can't see from where they stand, as one flat shape. */
  readonly shade = new Graphics();
  /** Everything here is added up to the light that the ground gets. */
  readonly lights = new Container();
  /** What shows over everybody. */
  readonly over = new Container();
  /** Stains lie on the ground, under the fire. */
  readonly stains = new Container();
  #glows = new Container();
  #fires = new Map<Fire, Burning>();
  #fireLayer = new Container();
  #edge = new Graphics();
  /** The fires that it goes around. */
  #edged: Fire[] = [];
  #walls = new Map<Wall, Container>();
  #patches: { view: Container; area: Rect }[] = [];
  #lights: Light[] = [];
  #flames: { at: Vec; sprites: Sprite[]; turn: number }[] = [];
  #beams = new Map<Beam, Sprite>();
  #gate = new Sprite({ texture: Texture.EMPTY, anchor: 0.5, visible: false });
  #key = new Sprite({ texture: Texture.EMPTY, anchor: 0.5, visible: false });
  #grates: { closed: Sprite; open: Sprite }[] = [];
  #time = 0;
  #room: Room | null = null;

  constructor(readonly particles: Particles) {}

  #name = 'F';
  #sign = (): Texture => once(`key ${this.#name}`, () => ground.key(this.#name));

  /** What is written on the key that uses things. */
  set key(name: string) {
    if (name === this.#name) return;
    this.#name = name;
    this.#key.texture = this.#sign();
  }

  /** The light where the ground is dark. */
  dark(w: World): number {
    return DARK[w.room.layers?.[w.layer].id ?? ''] ?? 0x1e1e24;
  }

  build(room: Room): void {
    this.#room = room;
    for (const layer of [this.#glows, this.#fireLayer, this.stains, this.over]) layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.ground.removeChildren().forEach((c) => c !== this.#fireLayer && c !== this.stains && c.destroy({ children: true }));
    this.tops.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.lights.addChild(this.#glows);
    this.#fires.clear();
    this.#walls.clear();
    this.#beams.clear();
    [this.#patches, this.#lights, this.#flames, this.#grates] = [[], [], [], []];

    const floors = new Container();
    for (const f of room.floors) {
      const view = new TilingSprite({ texture: once(f.floor, ground.FLOORS[f.floor]), width: f.w, height: f.h, position: { x: f.x, y: f.y } });
      // The pattern goes on from one patch to the next.
      view.tilePosition.set(-f.x, -f.y);
      floors.addChild(view);
      this.#patches.push({ view, area: f });
    }
    const { hall } = room.places;
    if (hall) floors.addChild(this.#carpet(hall));
    const things = new Container();
    this.#links(room, things);

    const seams = new Graphics();
    const tops = new Container();
    const low = new Container();
    const rims = new Graphics();
    for (const wall of room.walls) {
      // A round thing throws no square shadow.
      if (!isLow(wall) || wall.looks === 'basket') seams.rect(wall.x - 8, wall.y - 8, wall.w + 16, wall.h + 16);
      const view = new Container();
      if (isLow(wall)) {
        const texture = wall.looks === 'basket' ? once('basket', ground.basket) : once(wall.looks, () => ground.thing(wall.looks as Parameters<typeof ground.thing>[0]));
        for (let y = 0; y < wall.h; y += SQUARE) for (let x = 0; x < wall.w; x += SQUARE) view.addChild(new Sprite({ texture, position: { x: wall.x + x, y: wall.y + y } }));
      } else {
        const top = new TilingSprite({ texture: wall.looks === 'house' ? once('roof', ground.roof) : wall.looks === 'rock' ? once('cliff', ground.cliff) : once('bricks', paint.bricks), width: wall.w, height: wall.h, position: { x: wall.x, y: wall.y } });
        top.tilePosition.set(-wall.x, -wall.y);
        view.addChild(top);
      }
      (isLow(wall) ? low : tops).addChild(view);
      this.#walls.set(wall, view);
      this.#patches.push({ view, area: wall });
    }
    seams.fill({ color: 0x000000, alpha: 0.5 });
    for (const { x0, y0, x1, y1 } of room.edges) {
      // The edges of a pillar go away together with it.
      const own = room.walls.find((b) => hall && b.x > hall.x && b.x + b.w < hall.x + hall.w && b.y > hall.y && b.y + b.h < hall.y + hall.h && x0 >= b.x && x1 <= b.x + b.w && y0 >= b.y && y1 <= b.y + b.h);
      const g = own ? new Graphics() : rims;
      g.moveTo(x0, y0).lineTo(x1, y1).stroke({ color: 0xcfc6bd, width: 2, alpha: 0.6 });
      const count = Math.round(Math.hypot(x1 - x0, y1 - y0) / 15);
      for (let i = 0; i < count; i++) g.circle(x0 + ((x1 - x0) * (i + 0.5)) / count, y0 + ((y1 - y0) * (i + 0.5)) / count, 1.6);
      g.fill(0xa1a1aa);
      if (own) this.#walls.get(own)!.addChild(g);
    }
    const [flames, high] = [new Container(), new Container()];
    const inBasket = (at: Vec): boolean => room.walls.some((b) => b.looks === 'basket' && at.x > b.x && at.x < b.x + b.w && at.y > b.y && at.y < b.y + b.h);
    for (const at of room.torches) this.#torch(at, inBasket(at) ? flames : high);
    for (const at of room.crystals ?? []) {
      this.#light(at, 560, 0.55, 0x54c4c8);
      high.addChild(new Sprite({ texture: once('crystal', ground.crystal), anchor: 0.5, scale: 0.85, position: { x: at.x, y: at.y } }));
    }
    this.#gate = new Sprite({ texture: once('bars', ground.bars), anchor: 0.5, visible: false });
    if (room.gate) this.#gate.position.set(room.gate.x + room.gate.w / 2, room.gate.y + room.gate.h / 2);
    this.#edge = new Graphics();
    this.#edged = [];
    this.ground.addChild(floors, things, this.stains, this.#fireLayer, this.#edge, seams, low, flames);
    this.tops.addChild(tops, rims, this.#gate, high);

    for (const b of room.beams) {
      const view = new Sprite({ texture: once('timber', ground.timber), anchor: 0.5, position: { x: b.x + b.w / 2, y: b.y + b.h / 2 } });
      this.over.addChild(view);
      // World keeps its own copies, in the same order.
      this.#beams.set(b, view);
    }
    this.#key = new Sprite({ texture: this.#sign(), anchor: 0.5, visible: false });
    this.over.addChild(this.#key);
  }

  /** From the door to where the king sits, and it still smoulders. */
  #carpet(hall: Rect): Graphics {
    const [x, y, w, h] = [hall.x - SQUARE * 2, hall.y + hall.h / 2 - 52, hall.w - SQUARE * 2, 104];
    const g = new Graphics().rect(x, y, w, h).fill(0x5e1616).rect(x, y + 7, w, 4).rect(x, y + h - 11, w, 4).fill(0xc08a3a);
    for (let i = 0; i < 26; i++) g.circle(x + ((i * 97) % w), y + (i % 2 ? h : 0), 6 + (i % 5) * 2);
    return g.fill(0x0b0606);
  }

  #links(room: Room, things: Container): void {
    const put = (name: string, make: () => Texture, at: Vec): Sprite => things.addChild(new Sprite({ texture: once(name, make), anchor: 0.5, position: { x: at.x, y: at.y } }));
    for (const { kind, a, b } of room.links) {
      if (kind === 'hole') {
        put('hole', ground.hole, a);
        // Some light from the burning house above falls down through it.
        this.#light(b, 330, 0.5, 0xffa868);
        continue;
      }
      if (kind === 'stairs') {
        put('stairs', ground.stairs, a);
        put('stairs', ground.stairs, b).scale.x = -1;
      } else for (const at of [a, b]) this.#grates.push({ closed: put('grate', ground.grate, at), open: put('stairs', ground.stairs, at) });
      this.#light(b, 260, 0.4, 0xffc090);
    }
  }

  #light(at: Vec, size: number, strong: number, tint: number): Light {
    const sprite = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint, blendMode: 'add', position: { x: at.x, y: at.y } });
    this.#glows.addChild(sprite);
    const light = { at, size, strong, sprite, turn: Math.random() * 9 };
    this.#lights.push(light);
    return light;
  }

  #torch(at: Vec, flames: Container): void {
    this.#light(at, 480, 0.6, 0xff9a4a);
    const glow = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: 0xff8a3c, blendMode: 'add', position: { x: at.x, y: at.y } });
    const tongues = [-6, 5, 0].map((x) => new Sprite({ texture: once('flame', ground.flame), anchor: { x: 0.5, y: 0.95 }, blendMode: 'add', position: { x: at.x + x, y: at.y + 9 } }));
    flames.addChild(glow, ...tongues);
    this.#flames.push({ at, sprites: [glow, ...tongues], turn: Math.random() * 9 });
  }

  /** Whether a pillar still stands, or a fire still burns, is only for the world to say. */
  draw(w: World, dt: number, player: Vec, half: Vec, camera: Vec): void {
    this.#time += dt;
    const now = this.#time;
    const near = (x: number, y: number, more: number): boolean => Math.abs(x - camera.x) < half.x + more && Math.abs(y - camera.y) < half.y + more;
    for (const { view, area } of this.#patches) view.visible = near(area.x + area.w / 2, area.y + area.h / 2, 0) || (area.x < camera.x + half.x && area.x + area.w > camera.x - half.x && area.y < camera.y + half.y && area.y + area.h > camera.y - half.y);
    if (w.room.places.hall) for (const [wall, view] of this.#walls) if (view.visible && !w.walls.includes(wall) && distance(wall, w.player) < 1000) view.visible = false;

    // Several slow waves together look like a flame, and never jitter.
    const wave = (turn: number): number => 1 + 0.09 * Math.sin((now + turn) * 5.3) + 0.06 * Math.sin((now + turn) * 8.9 + 1) + 0.04 * Math.sin((now + turn) * 2.1);
    for (const l of this.#lights) {
      l.sprite.visible = near(l.at.x, l.at.y, l.size / 2);
      if (!l.sprite.visible) continue;
      const high = wave(l.turn);
      l.sprite.setSize(l.size * high);
      l.sprite.alpha = Math.min(1, l.strong * high);
    }
    for (const f of this.#flames) {
      const shows = near(f.at.x, f.at.y, 60);
      f.sprites.forEach((s, i) => {
        s.visible = shows;
        const high = wave(f.turn + i * 1.7);
        if (i === 0) s.setSize(74 * high);
        else s.scale.set(0.42 + 0.1 * (high - 1), 0.4 * high ** 2.5);
      });
      if (shows && Math.random() < dt * 2) this.#ember(w, player, f.at.x + random(-5, 5), f.at.y);
    }
    this.#burn(w, dt, player, near, wave);
    this.#drawBeams(w);
    this.#drawLink(w, now);
    this.#gate.visible = !!w.king && w.king.stage !== 'sits';
    this.#cast(w, player, Math.hypot(half.x, half.y) + 200);
  }

  #ember(w: World, player: Vec, x: number, y: number): void {
    // Nothing flies where nobody can see it.
    const toward = Math.atan2(player.y - y, player.x - x);
    if (!clear(player, { x: x + Math.cos(toward) * 46, y: y + Math.sin(toward) * 46 }, w.tall)) return;
    this.particles.add({ x, y, vx: random(-10, 14), vy: random(-52, -20), size: random(1.6, 3), texture: once('dot', paint.dot), color: EMBER, life: random(0.9, 2), glows: true });
  }

  #burn(w: World, dt: number, player: Vec, near: (x: number, y: number, more: number) => boolean, wave: (turn: number) => number): void {
    const still = new Set<Fire>();
    for (const f of w.fires) {
      if (!near(f.x + f.w / 2, f.y + f.h / 2, Math.max(f.w, f.h) / 2 + 160)) continue;
      still.add(f);
      let b = this.#fires.get(f);
      if (!b) this.#fires.set(f, (b = this.#kindle(f)));
      // Before it burns it glows, and that grows until it does.
      const lit = f.starts ? 0.35 * (1 - clamp(f.starts / 1.1, 0, 1)) + 0.08 : Math.min(1, f.left * 1.5);
      b.bed.alpha = lit * (0.75 + 0.25 * wave(f.x));
      for (const t of b.tongues) {
        t.sprite.visible = !f.starts;
        const high = wave(t.turn);
        t.sprite.scale.set((0.85 + 0.25 * Math.sin((this.#time + t.turn) * 2.3)) * t.high * lit, high ** 3 * t.high * lit);
        t.sprite.skew.x = 0.16 * Math.sin((this.#time + t.turn) * 3.1);
      }
      for (const l of b.lights) l.strong = 0.5 * lit;
      if (!f.starts && Math.random() < dt * 0.35 * (f.w * f.h) / SQUARE ** 2) this.#ember(w, player, f.x + random(0, f.w), f.y + random(0, f.h));
    }
    this.#outline(still);
    for (const [f, b] of this.#fires) {
      if (still.has(f)) continue;
      b.view.destroy({ children: true });
      for (const l of b.lights) l.sprite.destroy();
      this.#lights = this.#lights.filter((l) => !b.lights.includes(l));
      this.#fires.delete(f);
    }
  }

  /** This line is exactly where it starts to hurt. Fires that touch burn as one, and embers on the way have none. */
  #outline(fires: Set<Fire>): void {
    const squares = [...fires].filter((f) => !f.starts && f.w >= SQUARE);
    if (squares.length === this.#edged.length && squares.every((f, i) => f === this.#edged[i])) return;
    this.#edged = squares;
    const g = this.#edge.clear();
    const hot = new Set<string>();
    const each = (f: Fire, visit: (x: number, y: number) => void): void => {
      for (let y = f.y; y < f.y + f.h; y += SQUARE) for (let x = f.x; x < f.x + f.w; x += SQUARE) visit(x, y);
    };
    for (const f of squares) each(f, (x, y) => hot.add(`${x} ${y}`));
    for (const f of squares) each(f, (x, y) => {
      const [r, b] = [x + SQUARE, y + SQUARE];
      if (!hot.has(`${x} ${y - SQUARE}`)) g.moveTo(x, y).lineTo(r, y);
      if (!hot.has(`${x} ${b}`)) g.moveTo(x, b).lineTo(r, b);
      if (!hot.has(`${x - SQUARE} ${y}`)) g.moveTo(x, y).lineTo(x, b);
      if (!hot.has(`${r} ${y}`)) g.moveTo(r, y).lineTo(r, b);
    });
    if (squares.length) g.stroke({ color: 0xff8a3c, width: 1.8, alpha: 0.75 });
  }

  #kindle(f: Fire): Burning {
    const view = new Container();
    const bed = new TilingSprite({ texture: once('coals', ground.coals), width: f.w, height: f.h, position: { x: f.x, y: f.y } });
    bed.tilePosition.set(-f.x, -f.y);
    view.addChild(bed);
    const tongues: Burning['tongues'] = [];
    const lights: Light[] = [];
    const small = f.w < SQUARE;
    for (let y = f.y; y < f.y + f.h; y += SQUARE) {
      for (let x = f.x; x < f.x + f.w; x += SQUARE) {
        for (const [dx, dy, high] of small ? [[20, 34, 0.55]] : [[16, 24, 0.8], [46, 30, 1], [14, 52, 1.05], [44, 57, 0.85]]) {
          const sprite = new Sprite({ texture: once('flame', ground.flame), anchor: { x: 0.5, y: 0.95 }, blendMode: 'add', alpha: 0.85, position: { x: x + dx + random(-8, 8), y: y + dy + random(-5, 3) } });
          view.addChild(sprite);
          tongues.push({ sprite, turn: Math.random() * 9, high: high * random(0.75, 1.15) });
        }
        // Every other square is enough, or a large fire would bleach everything around it.
        if (small || ((x + y) / SQUARE) % 2 === 0 || f.w * f.h > SQUARE ** 2 * 1.5) lights.push(this.#light({ x: x + Math.min(f.w, SQUARE) / 2, y: y + Math.min(f.h, SQUARE) / 2 }, small ? 170 : 300, 0.6, 0xff6426));
      }
    }
    this.#fireLayer.addChild(view);
    return { view, tongues, lights, bed };
  }

  #drawBeams(w: World): void {
    const views = [...this.#beams.values()];
    w.beams.forEach((b, i) => {
      const view = views[i];
      if (!view) return;
      const part = b.state === 'hangs' ? 0 : b.state === 'falls' ? (b.t / BEAM.falls) ** 3 : 1;
      // It hangs above everybody, so it looks larger until it is down.
      const size = 1.12 - 0.12 * part;
      view.setSize(b.w * size, b.h * 0.72 * size);
      view.y = b.y + b.h / 2 - 26 * (1 - part);
      view.alpha = clear(w.player, { x: b.x + b.w / 2, y: b.y + b.h / 2 }, w.tall) || b.state === 'lies' ? 0.55 + 0.45 * part : 0;
      if (b.state === 'lies') view.alpha = 0;
    });
  }

  #drawLink(w: World, now: number): void {
    for (const g of this.#grates) [g.closed.visible, g.open.visible] = [!w.shortcut, w.shortcut];
    const { link } = w;
    this.#key.visible = !!link?.can && w.player.act !== 'dead';
    if (!link) return;
    const at = distance(link.to, link.link.a) < 1 ? link.link.b : link.link.a;
    this.#key.position.set(at.x, at.y - 66 + Math.sin(now * 2.4) * 2);
  }

  /** Covers whatever lies behind a wall, seen from the player. */
  #cast(w: World, p: Vec, far: number): void {
    const g = this.shade.clear();
    const REACH = 5000;
    const out = (x: number, y: number): [number, number] => {
      const d = Math.hypot(x - p.x, y - p.y) || 1;
      return [x + ((x - p.x) / d) * REACH, y + ((y - p.y) / d) * REACH];
    };
    for (const b of w.tall) {
      if (Math.hypot(p.x - clamp(p.x, b.x, b.x + b.w), p.y - clamp(p.y, b.y, b.y + b.h)) > far) continue;
      const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.w, b.y + b.h];
      for (const [ax, ay, bx, by, away] of [[x0, y0, x1, y0, p.y >= y0], [x0, y1, x1, y1, p.y <= y1], [x0, y0, x0, y1, p.x >= x0], [x1, y0, x1, y1, p.x <= x1]] as [number, number, number, number, boolean][]) {
        if (!away) continue;
        const points = [ax, ay, bx, by];
        for (let i = 4; i >= 0; i--) points.push(...out(ax + ((bx - ax) * i) / 4, ay + ((by - ay) * i) / 4));
        g.poly(points).fill(0xffffff);
      }
    }
  }

  /** A pillar that has been run into. */
  crack(w: World, at: Vec): void {
    const wall = this.#room?.walls.find((b) => at.x > b.x && at.x < b.x + b.w && at.y > b.y && at.y < b.y + b.h && w.walls.includes(b));
    if (!wall || wall.w > 200) return;
    const g = new Graphics();
    for (const [dx, dy] of [[-1, -0.6], [0.7, -1], [1, 0.5], [-0.4, 1]]) g.moveTo(at.x, at.y).lineTo(at.x + dx * 12, at.y + dy * 10 + 3).lineTo(at.x + dx * 29, at.y + dy * 28);
    this.#walls.get(wall)?.addChild(g.stroke({ color: 0x050506, width: 3 }));
  }
}
