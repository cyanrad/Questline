import { Container, Graphics, Sprite, Texture, TilingSprite } from 'pixi.js';
import { isLow, type Beam, type Edge, type Fire, type Room, type Wall } from '../data/rooms.ts';
import { clamp, clear, distance, type Rect, type Vec } from '../rules/geometry.ts';
import type { World } from '../rules/world.ts';
import { BEAM, SQUARE } from '../tuning.ts';
import { once } from './actors.ts';
import { Fires, strength, type Flame } from './fire.ts';
import * as ground from './ground.ts';
import * as masonry from './masonry.ts';
import type { Particles } from './particles.ts';
import * as paint from './textures.ts';

const EMBER = 0xff7a45;
/** How much of the ground shows without any light: a little fire is in the sky above the streets, and below it gets cold. */
const DARK: Record<string, number> = { village: 0x5e4c48, cellars: 0x4b4b5a, caves: 0x34505c, depths: 0x523d41 };
const random = (from: number, to: number): number => from + Math.random() * (to - from);

interface Light { at: Vec; size: number; strong: number; sprite: Sprite; turn: number }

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
  /** What stands around like everything else, but isn't. */
  readonly crates = new Container();
  #glows = new Container();
  #fire = new Fires();
  /** The light that each fire gives. */
  #fires = new Map<Fire, (Light & { most: number })[]>();
  #walls = new Map<Wall, Container>();
  #patches: { view: Container; area: Rect }[] = [];
  #lights: Light[] = [];
  #flames: { at: Vec; glow: Sprite; turn: number; size: number; roof: boolean }[] = [];
  #beams = new Map<Beam, Sprite>();
  #doors: { bars: Sprite; light: Light; /** How much of the bars is still there. */ left: number }[] = [];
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
    if (w.room.ambient !== undefined) return w.room.ambient;
    const region = w.room.chamber?.district ?? w.room.layers?.[w.layer].id;
    return DARK[region ?? ''] ?? 0x1e1e24;
  }

  build(room: Room): void {
    this.#room = room;
    this.#fire.build(room.width, room.height);
    const kept: Container[] = [this.#fire.bed, this.#fire.flames];
    for (const layer of [this.#glows, this.stains, this.crates, this.over]) layer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.ground.removeChildren().forEach((c) => c !== this.stains && c !== this.crates && c.destroy({ children: true }));
    this.tops.removeChildren().forEach((c) => !kept.includes(c) && c.destroy({ children: true }));
    this.lights.addChild(this.#glows);
    this.#fires.clear();
    this.#walls.clear();
    this.#beams.clear();
    [this.#patches, this.#lights, this.#flames, this.#grates] = [[], [], [], []];

    const here = room.chamber;
    const { hall } = room.places;
    const base = room.floors[0].floor;
    const floors = new Container();
    for (const f of room.floors) {
      const view = new TilingSprite({ texture: once(f.floor, ground.FLOORS[f.floor]), width: f.w, height: f.h, position: { x: f.x, y: f.y } });
      // The pattern goes on from one patch to the next.
      view.tilePosition.set(-f.x, -f.y);
      floors.addChild(view);
      this.#patches.push({ view, area: f });
      if (f.floor === 'rug') floors.addChild(masonry.hem(f));
    }
    if (hall) floors.addChild(this.#carpet(hall, here?.doors[0] ?? { x: hall.x, y: hall.y + hall.h / 2, dx: -1, dy: 0 }));
    if (here) floors.addChild(masonry.litter(room, (at) => this.#light(at, 130, 0.35, 0x54c4c8)));
    const things = new Container();
    this.#links(room, things);
    for (const d of here?.doors ?? []) {
      if (!d.hatch) continue;
      const hatch = (texture: Texture): Sprite => things.addChild(new Sprite({ texture, anchor: 0.5, position: { x: d.x, y: d.y } }));
      this.#grates.push({ closed: hatch(once('grate', ground.grate)), open: hatch(once('stairs', ground.stairs)) });
    }

    const seams = new Graphics();
    const tops = new Container();
    const low = new Container();
    const rims = new Container();
    const onRoofs: masonry.Flame[] = [];
    const streets = here && base === 'cobbles';
    for (const wall of room.walls) {
      // A round thing throws no square shadow.
      if (!isLow(wall) || wall.looks === 'basket' || wall.looks === 'table') for (const wide of [7, 15]) seams.rect(wall.x - wide, wall.y - wide, wall.w + 2 * wide, wall.h + 2 * wide).fill({ color: 0x000000, alpha: 0.32 });
      // The houses all around are drawn as houses, wherever the wall itself is cut.
      if (streets && wall.outer) continue;
      const view = isLow(wall) ? masonry.low(wall) : wall.looks === 'house' ? masonry.house(wall, !!wall.alight, onRoofs) : masonry.top(wall);
      (isLow(wall) ? low : tops).addChild(view);
      this.#walls.set(wall, view);
      this.#patches.push({ view, area: wall });
    }
    if (streets) {
      for (const piece of masonry.terraces(room, onRoofs)) {
        tops.addChild(piece.view);
        this.#patches.push(piece);
      }
    }
    // What belongs to a pillar goes away together with it.
    const loose = (e: Edge): Wall | undefined => (hall ? room.walls.find((b) => b.x > hall.x && b.x + b.w < hall.x + hall.w && b.y > hall.y && b.y + b.h < hall.y + hall.h && e.x0 >= b.x && e.x1 <= b.x + b.w && e.y0 >= b.y && e.y1 <= b.y + b.h) : undefined);
    const fixed = room.edges.filter((e) => {
      const own = loose(e);
      if (own) this.#walls.get(own)!.addChild(masonry.fronts([e]), masonry.borders([e], 0));
      return !own;
    });
    rims.addChild(masonry.fronts(fixed));
    this.#doors = [];
    for (const d of here?.doors ?? []) {
      if (!d.gate) continue;
      rims.addChild(masonry.passage(d, base));
      const bars = rims.addChild(new Sprite({ texture: once('bars', ground.bars), anchor: 0.5, position: { x: d.x - d.dx * 14, y: d.y - d.dy * 14 }, rotation: d.dx ? 0 : Math.PI / 2 }));
      this.#doors.push({ bars, light: this.#light({ x: d.x + d.dx * 10, y: d.y + d.dy * 10 }, 340, 0, 0xffc890), left: 1 });
    }
    const around = room.walls[0]?.looks;
    const verges = around === 'house' ? [] : (here?.doors ?? []).flatMap((d) => (d.gate ? masonry.verges(d, around) : []));
    rims.addChild(masonry.fronts(verges), masonry.borders([...fixed, ...verges], here?.id ?? 0));
    if (here) rims.addChild(masonry.veil(room));
    const [flames, high] = [new Container(), new Container()];
    const inBasket = (at: Vec): boolean => room.walls.some((b) => b.looks === 'basket' && at.x > b.x && at.x < b.x + b.w && at.y > b.y && at.y < b.y + b.h);
    const [inside, burning]: Flame[][] = [[], []];
    for (const [i, at] of room.torches.entries()) {
      const basket = inBasket(at);
      this.#torch(at, basket ? flames : high);
      const own = (i * 0.618) % 1;
      // In a basket the flame stays low, within its iron.
      if (basket) inside.push({ at: { x: at.x, y: at.y + 13 }, wide: 40, high: 32, kind: 'lamp', own });
      else burning.push({ at: { x: at.x, y: at.y + 10 }, wide: 24, high: 34, kind: 'lamp', own });
    }
    for (const at of room.crystals ?? []) {
      this.#light(at, 720, 0.6, 0x54c4c8);
      high.addChild(new Sprite({ texture: once('crystal', ground.crystal), anchor: 0.5, scale: 1.1, position: { x: at.x, y: at.y } }));
    }
    onRoofs.forEach(({ at, size }, i) => {
      this.#torch(at, high, size, true);
      burning.push({ at: { x: at.x, y: at.y + 14 * size }, wide: 58 * size, high: 76 * size, kind: 'roof', own: (i * 0.618) % 1 });
      if (i % 3 === 1) this.#light({ x: at.x, y: at.y + 50 }, 820, 0.42, 0xff8038);
    });
    flames.addChild(this.#fire.blazes(inside), ...room.torches.filter(inBasket).map((at) => new Sprite({ texture: once('cage', ground.cage), anchor: 0.5, position: { x: at.x, y: at.y } })));
    high.addChild(this.#fire.blazes(burning));
    this.#gate = new Sprite({ texture: once('bars', ground.bars), anchor: 0.5, visible: false });
    if (room.gate && !here) this.#gate.position.set(room.gate.x + room.gate.w / 2, room.gate.y + room.gate.h / 2);
    this.ground.addChild(floors, things, this.stains, seams, low, this.crates, flames);
    // Fire is bright enough to show even where nobody can see the ground.
    this.tops.addChild(this.#fire.bed, tops, rims, this.#gate, this.#fire.flames, high);

    for (const b of room.beams) {
      const view = new Sprite({ texture: once('timber', ground.timber), anchor: 0.5, position: { x: b.x + b.w / 2, y: b.y + b.h / 2 } });
      this.over.addChild(view);
      // World keeps its own copies, in the same order.
      this.#beams.set(b, view);
    }
    this.#key = new Sprite({ texture: this.#sign(), anchor: 0.5, visible: false });
    this.over.addChild(this.#key);
  }

  /** From the door to where the king should sit, and it still smoulders. */
  #carpet(hall: Rect, door: Vec & { dx: number; dy: number }): Graphics {
    const [x, y, w, h] = [-SQUARE / 2, -52, (door.dx ? hall.w : hall.h) - SQUARE * 3, 104];
    const g = new Graphics().rect(x, y, w, h).fill(0x5e1616).rect(x, y + 7, w, 4).rect(x, y + h - 11, w, 4).fill(0xc08a3a);
    for (let i = 0; i < 26; i++) g.circle(x + ((i * 97) % w), y + (i % 2 ? h : 0), 6 + (i % 5) * 2);
    g.fill(0x0b0606).position.set(door.x, door.y);
    g.rotation = Math.atan2(-door.dy, -door.dx);
    return g;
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

  /** On a roof it is larger, and gets its light from the whole of it. */
  #torch(at: Vec, flames: Container, size = 1, roof = false): void {
    // Next to a fire it hardly counts, and both together would wash out the colour of the light.
    const outshone = this.#room?.fires.some((f) => at.x > f.x - 90 && at.x < f.x + f.w + 90 && at.y > f.y - 90 && at.y < f.y + f.h + 90);
    if (!roof) this.#light(at, this.#room?.chamber ? 640 : 480, outshone ? 0.15 : 0.62, 0xffb873);
    const glow = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: roof ? 0xff8a3c : 0xffc27a, blendMode: 'add', alpha: roof ? 1 : 0.6, position: { x: at.x, y: at.y } });
    flames.addChild(glow);
    this.#flames.push({ at, glow, turn: Math.random() * 9, size, roof });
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
      f.glow.visible = shows;
      f.glow.setSize(74 * wave(f.turn) * f.size);
      if (shows && f.roof && Math.random() < dt * 2) this.#ember(w, player, f.at.x + random(-5, 5), f.at.y);
    }
    this.#burn(w, dt, player, near);
    this.#drawBeams(w);
    this.#drawLink(w, now, dt);
    this.#gate.visible = !w.room.chamber && !!w.boss && w.boss.stage !== 'sits';
    this.#cast(w, player, Math.hypot(half.x, half.y) + 200);
  }

  #ember(w: World, player: Vec, x: number, y: number): void {
    // Nothing flies where nobody can see it.
    const toward = Math.atan2(player.y - y, player.x - x);
    if (!clear(player, { x: x + Math.cos(toward) * 46, y: y + Math.sin(toward) * 46 }, w.tall)) return;
    this.particles.add({ x, y, vx: random(-10, 14), vy: random(-52, -20), size: random(1.6, 3), texture: once('dot', paint.dot), color: EMBER, life: random(0.9, 2), glows: true });
  }

  #burn(w: World, dt: number, player: Vec, near: (x: number, y: number, more: number) => boolean): void {
    const molten = w.room.chamber?.district === 'caves';
    this.#fire.draw(w.fires, molten, dt);
    const still = new Set<Fire>();
    for (const f of w.fires) {
      if (!near(f.x + f.w / 2, f.y + f.h / 2, Math.max(f.w, f.h) / 2 + 160)) continue;
      still.add(f);
      let lights = this.#fires.get(f);
      if (!lights) this.#fires.set(f, (lights = this.#kindle(f, molten)));
      for (const l of lights) l.strong = l.most * strength(f);
      if (!f.starts && Math.random() < dt * 0.6 * (f.w * f.h) / SQUARE ** 2) this.#ember(w, player, f.x + random(0, f.w), f.y + random(0, f.h));
    }
    for (const [f, lights] of this.#fires) {
      if (still.has(f)) continue;
      for (const l of lights) l.sprite.destroy();
      this.#lights = this.#lights.filter((l) => !(lights as Light[]).includes(l));
      this.#fires.delete(f);
    }
  }

  /** The floor all around has to be lit by it, or it would look like it isn't there. Molten rock only lights what is close. */
  #kindle(f: Fire, molten: boolean): (Light & { most: number })[] {
    const lights: (Light & { most: number })[] = [];
    const shine = (at: Vec, size: number, most: number): number => lights.push(Object.assign(this.#light(at, size, most, 0xff5a20), { most }));
    const middle = { x: f.x + f.w / 2, y: f.y + f.h / 2 };
    if (f.w < SQUARE) shine(middle, 190, 0.5);
    else if (molten || f.w * f.h <= SQUARE ** 2 * 1.5) {
      for (let y = f.y; y < f.y + f.h; y += SQUARE) for (let x = f.x; x < f.x + f.w; x += SQUARE) {
        // Every other square is enough, or a large fire would bleach everything around it.
        if ((Math.floor(x / SQUARE) + Math.floor(y / SQUARE)) % 2 === 0) shine({ x: x + SQUARE / 2, y: y + SQUARE / 2 }, molten ? 340 : 460, 0.6);
      }
    } else shine(middle, 760 + 1.5 * (f.w + f.h), 1);
    return lights;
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

  #drawLink(w: World, now: number, dt: number): void {
    for (const g of this.#grates) [g.closed.visible, g.open.visible] = [!w.shortcut, w.shortcut];
    for (const d of this.#doors) {
      // They sink into the ground, and then the way is lit.
      d.left = clamp(d.left + (w.open ? -dt : dt) * 3.2, 0, 1);
      d.bars.visible = d.left > 0;
      d.bars.scale.x = 0.35 + 0.65 * d.left;
      d.bars.alpha = Math.min(1, d.left * 2);
      d.light.strong = 0.75 * (1 - d.left);
    }
    if (w.room.chamber) {
      // Doors are walked through. Only the grate needs a hand.
      const door = w.door?.hatch && w.player.act !== 'dead' ? w.door : null;
      this.#key.visible = !!door;
      if (door) this.#key.position.set(door.x, door.y - 66 + Math.sin(now * 2.4) * 2);
      return;
    }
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
