import { Application, Container, Graphics, RenderTexture, Sprite, TilingSprite, type Texture } from 'pixi.js';
import { Shaker } from '../../reward/shake.ts';
import { ENEMY } from '../data/enemies.ts';
import type { Room } from '../data/rooms.ts';
import { AIMS_UNTIL, type Enemy } from '../rules/enemies.ts';
import { TAU, clamp, rad, type Vec } from '../rules/geometry.ts';
import { swept } from '../rules/player.ts';
import type { Happening, World } from '../rules/world.ts';
import { COMBO, PLAYER, SENSES, VIEW, WIDEST } from '../tuning.ts';
import { Foe, Warrior, forgetTextures, once } from './actors.ts';
import { Particles } from './particles.ts';
import * as paint from './textures.ts';

const DANGER = 0xff3b3b;
const EMBER = 0xff7a45;
const GOLD = 0xffd08a;
const random = (from: number, to: number): number => from + Math.random() * (to - from);
const DOT = (): Texture => once('dot', paint.dot);
/** The glass that everything glows on, and a lamp that is off. */
const BLACK = 0x060607;
const OFF = 0x3f3f47;
/** How much of the ground shows where no light is. */
const DARK = 0x1a1a20;
const MOST_STAINS = 40;
/** The upper wall stays this many pixels below the edge, or it would run through the bars. */
const BARS = 60;

/** Draws a world. It only reads from it, and keeps whatever is just for show by itself. */
export class Scene {
  /** Draws the shapes that the rules use. */
  shapes = false;
  #app = new Application();
  #ground = new Container();
  #floor = new Container();
  #lights = new Container();
  #lit = RenderTexture.create({ width: 8, height: 8, resolution: 0.5, dynamic: true });
  #stains: Sprite[] = [];
  #torches: { at: Vec; light: Sprite; flame: Sprite; heart: Sprite; turn: number }[] = [];
  #time = 0;
  #room = new Container();
  #tells = new Graphics();
  #foes = new Container();
  #trail = new Graphics();
  #bars = new Graphics();
  #debug = new Graphics();
  #over = new Container();
  #particles = new Particles();
  #shaker = new Shaker();
  #warrior!: Warrior;
  #views = new Map<number, Foe>();
  #marks: { sprite: Sprite; id: number; age: number }[] = [];
  /** Not anywhere yet before the first frame of a world, so that it starts where it belongs instead of moving there. */
  #placed = false;
  #camera: Vec = { x: 0, y: 0 };
  #scale = 1;
  #world: World | null = null;
  #sinceGhost = 0;
  #ready = false;

  async open(canvas: HTMLCanvasElement): Promise<void> {
    await this.#app.init({
      canvas, preference: 'webgl', antialias: true, autoStart: false, sharedTicker: false, background: BLACK,
      resolution: Math.min(devicePixelRatio, 2), autoDensity: true, width: canvas.clientWidth || 800, height: canvas.clientHeight || 600,
    });
    this.#warrior = new Warrior();
    this.#app.stage.addChild(this.#ground, new Sprite({ texture: this.#lit, blendMode: 'multiply' }), this.#room);
    this.resize(canvas.clientWidth, canvas.clientHeight, true);
    this.#ready = true;
  }

  close(): void {
    if (!this.#ready) return;
    this.#ready = false;
    this.#lit.destroy(true);
    this.#app.destroy({ removeView: false }, { children: true });
    forgetTextures();
  }

  resize(width: number, height: number, first = false): void {
    if (!(this.#ready || first) || !width || !height) return;
    this.#app.renderer.resize(width, height);
    this.#lit.resize(width, height);
  }

  /** Where a point of the screen is in the room. The shake doesn't count, or the aim would shake as well. */
  toRoom(x: number, y: number): Vec {
    const { width, height } = this.#app.screen;
    return { x: this.#camera.x + (x - width / 2) / this.#scale, y: this.#camera.y + (y - height / 2) / this.#scale };
  }

  /** Begins with another world. */
  show(world: World): void {
    this.#world = world;
    for (const v of this.#views.values()) v.destroy();
    this.#views.clear();
    for (const m of this.#marks) m.sprite.destroy();
    this.#marks = [];
    this.#room.removeChildren();
    this.#over.removeChildren().forEach((c) => c.destroy());
    this.#warrior.light.removeFromParent();
    this.#build(world.room);
    this.#room.addChild(this.#tells, this.#over, this.#foes, this.#trail, this.#warrior.view, this.#particles.view, this.#bars, this.#debug);
    this.#camera = { x: world.player.x, y: world.player.y };
    this.#placed = false;
    this.#lights.addChild(this.#warrior.light);
  }

  /** Stone that is black until some light falls on it, and the torches that do that. */
  #build({ width, height, walls, torches }: Room): void {
    for (const layer of [this.#ground, this.#lights]) layer.removeChildren().forEach((c) => c.destroy());
    this.#stains = [];
    this.#torches = [];
    this.#ground.addChild(new TilingSprite({ texture: once('slabs', paint.slabs), width, height }));
    this.#ground.addChild(this.#floor = new Container());
    const edges = new Graphics();
    const lamps = new Graphics();
    for (const w of walls) {
      const top = new TilingSprite({ texture: once('bricks', paint.bricks), width: w.w, height: w.h });
      top.position.set(w.x, w.y);
      // It stands on the floor, so there is a dark seam around it, and its edge catches the light.
      edges.rect(w.x - 7, w.y - 7, w.w + 14, w.h + 14).fill({ color: 0x000000, alpha: 0.55 });
      this.#ground.addChild(top);
    }
    this.#ground.addChildAt(edges, 2);
    const rims = new Graphics();
    const row = (x0: number, y0: number, x1: number, y1: number): void => {
      const count = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 14));
      for (let i = 0; i < count; i++) lamps.circle(x0 + ((x1 - x0) * i) / count, y0 + ((y1 - y0) * i) / count, 1.7);
    };
    const outline = (x: number, y: number, w: number, h: number): void => {
      rims.rect(x, y, w, h);
      row(x, y, x + w, y);
      row(x + w, y, x + w, y + h);
      row(x + w, y + h, x, y + h);
      row(x, y + h, x, y);
    };
    outline(-3, -3, width + 6, height + 6);
    for (const w of walls) if (w.x >= 0 && w.y >= 0 && w.x < width && w.y < height) outline(w.x + 3, w.y + 3, w.w - 6, w.h - 6);
    this.#ground.addChild(rims.stroke({ color: 0xffffff, width: 2, alpha: 0.5 }));
    this.#over.addChild(lamps.fill(OFF));
    for (const at of torches) {
      const light = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: 0xff9a4a, blendMode: 'add', position: at });
      const flame = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: 0xff8a3c, blendMode: 'add', position: at });
      const heart = new Sprite({ texture: once('dot', paint.dot), anchor: 0.5, tint: 0xffdca0, position: at });
      this.#lights.addChild(light);
      this.#over.addChild(flame, heart);
      this.#torches.push({ at, light, flame, heart, turn: Math.random() * 9 });
    }
  }

  #burn(dt: number): void {
    this.#time += dt;
    for (const t of this.#torches) {
      // Several slow waves together look like a flame, and never jitter.
      const now = this.#time + t.turn;
      const high = 1 + 0.09 * Math.sin(now * 5.3) + 0.06 * Math.sin(now * 8.9 + 1) + 0.04 * Math.sin(now * 2.1);
      t.light.setSize(620 * high);
      t.light.alpha = 0.85 * high;
      t.flame.setSize(64 * high);
      t.heart.setSize(9 * high, 11 * high * high);
      if (Math.random() < dt * 2.4) this.#particles.add({ x: t.at.x + random(-4, 4), y: t.at.y, vx: random(-10, 14), vy: random(-46, -18), size: random(1.6, 3), texture: DOT(), color: EMBER, life: random(0.9, 2), glows: true });
    }
    for (const s of this.#stains) s.alpha = Math.max(0.16, s.alpha - dt * 0.12);
  }

  #stain(x: number, y: number, size: number, color: number): void {
    const stain = new Sprite({ texture: once(`splash ${this.#stains.length % 4}`, () => paint.splash(this.#stains.length % 4)), anchor: 0.5, tint: color, alpha: 0.95, position: { x, y }, rotation: Math.random() * 6 });
    stain.setSize(size);
    this.#floor.addChild(stain);
    this.#stains.push(stain);
    if (this.#stains.length > MOST_STAINS) this.#stains.shift()!.destroy();
  }

  /** What the lights reach is worked out in a picture of its own, and the ground is darkened by it. */
  #shine(): void {
    for (const layer of [this.#ground, this.#lights]) {
      layer.scale.copyFrom(this.#room.scale);
      layer.position.copyFrom(this.#room.position);
    }
    this.#app.renderer.render({ container: this.#lights, target: this.#lit, clear: true, clearColor: DARK });
  }

  /**
   * Draws one frame. `part` is how far the time is between the last two steps, and `aim` where the pointer is on the
   * screen, counted from its middle.
   */
  draw(dt: number, part: number, aim: Vec): void {
    const w = this.#world;
    if (!w || !this.#ready) return;
    for (const h of w.happenings) this.#react(w, h);
    w.happenings = [];

    const at = (thing: { x: number; y: number; px: number; py: number }): Vec => ({ x: thing.px + (thing.x - thing.px) * part, y: thing.py + (thing.y - thing.py) * part });
    const player = at(w.player);
    this.#follow(w, player, dt, aim);
    this.#tells.clear();
    this.#bars.clear();
    this.#drawFoes(w, at, dt);
    this.#warrior.update(w.player, player.x, player.y, dt);
    this.#drawTrail(w, player);
    this.#drawGhosts(w, player, dt);
    this.#drawMarks(w, dt);
    this.#burn(dt);
    this.#particles.step(dt);
    this.#shine();
    this.#debug.clear();
    if (this.shapes) this.#drawShapes(w);
    this.#app.render();
  }

  #follow(w: World, player: Vec, dt: number, aim: Vec): void {
    const { width, height } = this.#app.screen;
    this.#scale = Math.max(height / VIEW, width / WIDEST);
    const [halfW, halfH] = [width / this.#scale / 2, height / this.#scale / 2];
    // It looks a little ahead to where the player aims, and never far beyond the walls.
    const within = (v: number, half: number, size: number, before = 40): number =>
      size + before + 40 < half * 2 ? (size + 40 - before) / 2 : clamp(v, half - before, size + 40 - half);
    const x = within(player.x + (aim.x / this.#scale) * 0.13, halfW, w.room.width);
    const y = within(player.y + (aim.y / this.#scale) * 0.13, halfH, w.room.height, BARS / this.#scale);
    const quick = this.#placed ? 1 - Math.exp(-dt * 9) : 1;
    this.#placed = true;
    this.#camera.x += (x - this.#camera.x) * quick;
    this.#camera.y += (y - this.#camera.y) * quick;
    const [sx, sy] = this.#shaker.step(dt);
    this.#room.scale.set(this.#scale);
    this.#room.position.set(width / 2 - this.#camera.x * this.#scale + sx, height / 2 - this.#camera.y * this.#scale + sy);
  }

  #drawFoes(w: World, at: (e: Enemy) => Vec, dt: number): void {
    const seen = new Set<number>();
    for (const e of w.enemies) {
      seen.add(e.id);
      let view = this.#views.get(e.id);
      if (!view) {
        view = new Foe(e.kind);
        this.#views.set(e.id, view);
        this.#foes.addChild(view.view);
        this.#lights.addChild(view.light);
      }
      const { x, y } = at(e);
      view.update(e, x, y, dt);
      if (e.act === 'attack' && e.part !== 'recovery') this.#drawTell(e, x, y);
      const most = ENEMY[e.kind].health;
      if (e.health >= most) continue;
      // What is left of it, as a ring that runs out.
      const r = e.radius + 5;
      this.#bars.moveTo(x, y - r).arc(x, y, r, -TAU / 4, -TAU / 4 + (TAU * e.health) / most).stroke({ color: ENEMY[e.kind].look.color, width: 1.4, alpha: 0.8 });
    }
    for (const [id, view] of this.#views) {
      if (seen.has(id)) continue;
      view.destroy();
      this.#views.delete(id);
    }
  }

  /** Shows on the floor exactly where a blow will land. It fills up until it does, and its edge lights up once the aim is fixed. */
  #drawTell(e: Enemy, x: number, y: number): void {
    const g = this.#tells;
    const a = e.attack;
    const windup = e.part === 'windup';
    const t = windup ? e.t / a.windup : 1;
    const fixed = t >= AIMS_UNTIL;
    const edge = { color: DANGER, alpha: windup ? (fixed ? 0.9 : 0.35) : 1, width: fixed ? 1.8 : 1.2 };
    const base = { color: DANGER, alpha: windup ? 0.05 : 0.4 };
    const fill = { color: DANGER, alpha: 0.1 + 0.16 * t };
    if ('radius' in a.shape) {
      const { ahead, radius } = a.shape;
      const [cx, cy] = [x + Math.cos(e.angle) * ahead, y + Math.sin(e.angle) * ahead];
      g.circle(cx, cy, radius).fill(base).stroke(edge);
      if (windup) g.circle(cx, cy, radius * t).fill(fill);
      return;
    }
    const { arc, reach } = a.shape;
    const left = windup ? (a.leap ?? 0) : (a.leap ?? 0) * (1 - e.t / a.active);
    if ((a.leap ?? 0) > 60) {
      // A thrust covers a lane as wide as its weapon.
      const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
      const lane = (far: number, half: number): number[] => {
        const points: number[] = [];
        for (let i = 0; i <= 12; i++) {
          const turn = -Math.PI / 2 + (Math.PI * i) / 12;
          const [px, py] = [far - half + Math.cos(turn) * half, Math.sin(turn) * half];
          points.push(x + cos * px - sin * py, y + sin * px + cos * py);
        }
        points.push(x - sin * half, y + cos * half, x + sin * half, y - cos * half);
        return points;
      };
      const [far, half] = [left + reach, reach * Math.sin(rad(arc) / 2)];
      g.poly(lane(far, half)).fill(base).stroke(edge);
      if (windup) g.poly(lane(Math.max(far * t, half), half)).fill(fill);
      return;
    }
    const half = rad(arc) / 2;
    const slice = (r: number): Graphics => g.moveTo(x, y).arc(x, y, r, e.angle - half, e.angle + half).closePath();
    slice(reach + left).fill(base).stroke(edge);
    if (windup) slice((reach + left) * t).fill(fill);
  }

  /** The cut of the blade. Its outer edge is the reach that the rules use. */
  #drawTrail(w: World, at: Vec): void {
    const g = this.#trail.clear();
    const p = w.player;
    if (p.act !== 'slash' || p.part === 'windup') return;
    const s = COMBO[p.combo];
    const fade = p.part === 'active' ? 1 : 1 - p.t / 0.13;
    if (fade <= 0) return;
    const half = rad(s.arc) / 2;
    const steps = 22;
    const inner = s.finisher ? 20 : 30;
    for (let i = 0; i < steps * swept(p); i++) {
      const [a, b] = [i / steps, Math.min((i + 1) / steps, swept(p))].map((t) => p.angle + p.side * (-half + 2 * half * t));
      const strong = ((i + 1) / steps / swept(p)) ** 1.6 * fade;
      const ring = (from: number, to: number): number[] => [
        at.x + Math.cos(a) * from, at.y + Math.sin(a) * from, at.x + Math.cos(a) * to, at.y + Math.sin(a) * to,
        at.x + Math.cos(b) * to, at.y + Math.sin(b) * to, at.x + Math.cos(b) * from, at.y + Math.sin(b) * from,
      ];
      g.poly(ring(inner + (s.reach - inner) * 0.3 * (1 - strong), s.reach)).fill({ color: s.finisher ? EMBER : 0xffffff, alpha: strong * (s.finisher ? 0.5 : 0.3) });
      g.poly(ring(s.reach - (s.finisher ? 8 : 5), s.reach)).fill({ color: s.finisher ? GOLD : 0xffffff, alpha: strong });
    }
  }

  /** Like on an old screen, whoever is fast leaves some light behind. */
  #drawGhosts(w: World, at: Vec, dt: number): void {
    const p = w.player;
    this.#sinceGhost += dt;
    const dashes = p.act === 'dash';
    if (!(dashes || p.running) || w.stopped > 0 || this.#sinceGhost < (dashes ? 0.008 : 0.016)) return;
    this.#sinceGhost = 0;
    this.#particles.add({ x: at.x, y: at.y, size: PLAYER.radius * (dashes ? 3.4 : 2.8), texture: once('glow', paint.glow), color: 0xf4f4f5, alpha: dashes ? 0.35 : 0.12, life: dashes ? 0.32 : 0.24, glows: true });
  }

  #drawMarks(w: World, dt: number): void {
    this.#marks = this.#marks.filter((m) => {
      m.age += dt;
      const e = w.enemies.find((other) => other.id === m.id);
      if (!e || m.age > 0.9) {
        m.sprite.destroy();
        return false;
      }
      m.sprite.position.set(e.x, e.y - e.radius - 13 - 4 * Math.min(1, m.age * 8));
      m.sprite.scale.set(0.6 + 0.4 * Math.max(0, 1 - m.age * 9));
      m.sprite.alpha = Math.min(1, (0.9 - m.age) * 5);
      return true;
    });
  }

  #mark(id: number, alarmed: boolean): void {
    this.#marks = this.#marks.filter((m) => m.id !== id || (m.sprite.destroy(), false));
    const sprite = new Sprite({ texture: alarmed ? once('alarm', paint.alarm) : once('question', paint.question), anchor: 0.5, tint: alarmed ? EMBER : 0xe6c069 });
    this.#room.addChild(sprite);
    this.#marks.push({ sprite, id, age: 0 });
  }

  /** Sparks that fly off in some directions. They are all dots too. */
  #sparks(x: number, y: number, count: number, angle: number, wide: number, fast: number, size: number, life: number, colors: number[]): void {
    for (let i = 0; i < count; i++) {
      const [a, v] = [angle + random(-wide, wide), fast * random(0.25, 1)];
      this.#particles.add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 5, size: size * random(0.6, 1.2), texture: DOT(), color: colors[i % colors.length], life: life * random(0.5, 1), glows: true });
    }
  }

  #wave(x: number, y: number, size: number, grow: number, color: number, alpha: number, life: number): void {
    this.#particles.add({ x, y, size, texture: once('circle', paint.circle), grow, color, alpha, life, glows: true });
  }

  #react(w: World, h: Happening): void {
    if (h.type === 'hit' || h.type === 'die') {
      const { radius, light, look } = ENEMY[h.kind];
      const heavy = light < 0.5;
      this.#views.get(h.id)?.flash();
      this.#shaker.kick(h.type === 'die' && heavy ? 10 : h.finisher ? 4.5 : 1.6);
      const [x, y] = [h.x - Math.cos(h.angle) * radius * 0.7, h.y - Math.sin(h.angle) * radius * 0.7];
      this.#sparks(x, y, h.finisher ? 12 : 6, h.angle, 0.7, h.finisher ? 560 : 380, 3.4, 0.32, [0xffffff, h.finisher ? GOLD : look.color]);
      if (h.finisher || h.behind) this.#wave(x, y, 18, h.finisher ? 3 : 1.8, h.behind ? GOLD : 0xffffff, 0.6, 0.26);
      if (h.type === 'hit') return;
      // The light goes out: it breaks into small ones.
      this.#sparks(h.x, h.y, 8 + Math.round(radius * 0.9), h.angle, 1.6, 300, 3 + radius * 0.14, 0.8, [look.color]);
      this.#stain(h.x + Math.cos(h.angle) * radius, h.y + Math.sin(h.angle) * radius, radius * 5.5, look.color);
      this.#particles.add({ x: h.x, y: h.y, size: radius * 7, texture: once('glow', paint.glow), color: look.color, alpha: 0.8, life: 0.3, glows: true });
    } else if (h.type === 'hurt') {
      this.#warrior.flash();
      this.#shaker.kick(3 + h.damage * 0.2);
      this.#sparks(h.x, h.y, 12, h.angle, 1, 380, 3.6, 0.4, [DANGER, 0xffffff]);
    } else if (h.type === 'dodge') {
      this.#wave(h.x, h.y, 26, 2.6, 0xbcd2ff, 0.9, 0.34);
    } else if (h.type === 'strike' && h.attack === 'slam') {
      const e = w.enemies.find((other) => other.kind === h.kind && Math.hypot(other.x - h.x, other.y - h.y) < 4);
      if (!e || !('ahead' in e.attack.shape)) return;
      const { ahead, radius } = e.attack.shape;
      const [x, y] = [e.x + Math.cos(e.angle) * ahead, e.y + Math.sin(e.angle) * ahead];
      this.#shaker.kick(8);
      this.#wave(x, y, radius * 1.6, 0.9, ENEMY.ogre.look.color, 0.7, 0.4);
      this.#sparks(x, y, 18, 0, Math.PI, 420, 4, 0.55, [ENEMY.ogre.look.color, 0x6b6b76]);
    } else if (h.type === 'dead') {
      this.#shaker.kick(10);
      this.#wave(h.x, h.y, 30, 7, 0xffffff, 0.7, 0.8);
      this.#sparks(h.x, h.y, 40, 0, Math.PI, 330, 4.4, 1.5, [0xf4f4f5]);
    } else if (h.type === 'suspect' || h.type === 'notice') this.#mark(h.id, h.type === 'notice');
  }

  /** The bare shapes that decide everything, and what everybody hears and sees. */
  #drawShapes(w: World): void {
    const g = this.#debug;
    const p = w.player;
    g.circle(p.x, p.y, p.radius).stroke({ color: 0x4ade80, width: 1 });
    if (p.noise) g.circle(p.x, p.y, p.noise).stroke({ color: 0x60a5fa, width: 1, alpha: 0.7 });
    if (p.act === 'slash') {
      const s = COMBO[p.combo];
      const half = rad(s.arc) / 2;
      g.moveTo(p.x, p.y).arc(p.x, p.y, s.reach, p.angle - half, p.angle + half).closePath().stroke({ color: p.part === 'active' ? 0xffffff : 0x6b6b76, width: 1 });
    }
    for (const e of w.enemies) {
      g.circle(e.x, e.y, e.radius).stroke({ color: e.turn ? EMBER : 0xe6c069, width: 1 });
      if (e.mood !== 'hunting') {
        const half = rad(SENSES.cone) / 2;
        g.moveTo(e.x, e.y).arc(e.x, e.y, SENSES.sight, e.angle - half, e.angle + half).closePath().stroke({ color: 0xe6c069, width: 1, alpha: 0.35 });
      }
    }
  }
}
