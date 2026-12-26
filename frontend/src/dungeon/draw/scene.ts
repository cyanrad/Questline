import { Application, Container, Graphics, RenderTexture, Sprite, type Texture } from 'pixi.js';
import { Shaker } from '../../reward/shake.ts';
import { ENEMY, isBoss } from '../data/enemies.ts';
import { AIMS_UNTIL, type Enemy } from '../rules/enemies.ts';
import { TAU, clamp, clear, rad, type Vec } from '../rules/geometry.ts';
import { swept } from '../rules/player.ts';
import type { Happening, World } from '../rules/world.ts';
import { RARITY_TONES } from '../data/describe.ts';
import { RESOURCES } from '../data/goods.ts';
import type { Orb } from '../rules/hero.ts';
import { posing } from '../rules/tricks.ts';
import { BEAM, BLAST, BLOWS, FLAME, PLAYER, SENSES, VIEW, WIDEST } from '../tuning.ts';
import { Foe, Warrior, allTextures, forgetTextures, once, useTextures } from './actors.ts';
import { bench, crown, peek, thing } from './ground.ts';
import { Arcane, PALE, VIOLET } from './arcane.ts';
import { Gazes } from './gaze.ts';
import { Particles } from './particles.ts';
import { Place } from './place.ts';
import { chain, glints, marks, stance } from './signs.ts';
import * as paint from './textures.ts';

const DANGER = 0xff3b3b;
const EMBER = 0xff7a45;
const GOLD = 0xffd08a;
const BLESSED = 0xcfd6ff;
const EARTH = [0x6b5140, 0x4d3a2e, 0x8a6b54];
const PLANKS = [0x8a6440, 0xa07850, 0x5a4029];
const WHITE = 0xffffff;
const random = (from: number, to: number): number => from + Math.random() * (to - from);
const DOT = (): Texture => once('dot', paint.dot);
/** The glass that everything glows on. */
const BLACK = 0x060607;
const MOST_STAINS = 40;
/** How dark it gets where the player can't see. The place still shows a little, but nobody in it does. */
const SHADE = 0.6;
/** How much of the light goes away while the player sneaks, so that what others see stands out. */
const DIMS = 0.42;
const dimmed = (color: number, part: number): number =>
  [16, 8, 0].reduce((all, shift) => all | (Math.round(((color >> shift) & 255) * part) << shift), 0);
/** The upper wall stays this many pixels below the edge, or it would run through the bars. */
const BARS = 60;

/** Draws a world. It only reads from it, and keeps whatever is just for show by itself. */
export class Scene {
  /** Draws the shapes that the rules use. */
  shapes = false;
  #app = new Application();
  #lit = RenderTexture.create({ width: 8, height: 8, resolution: 0.5, dynamic: true });
  /** Shadows overlap, so they are drawn into one picture first, and only that is see-through. */
  #hidden = RenderTexture.create({ width: 8, height: 8, dynamic: true });
  #stains: Sprite[] = [];
  /** Goes from 1 to 0 after the stairs. */
  #blink = 0;
  #dark = new Graphics();
  #missiles = new Container();
  #kegs = new Container();
  /** Those who still stand around as crates. */
  #crates = new Map<number, Sprite>();
  /** What the player lets fly, and what lies around. */
  #bolts = new Container();
  #finds = new Map<string, Container>();
  /** Rolls to the feet of whoever has beaten the king. */
  #crown: { sprite: Sprite; from: Vec; t: number } | null = null;
  /** What the dead dropped, which comes to the player. */
  #orbs: { sprite: Sprite; from: Vec; t: number }[] = [];
  /** What a perfect dodge left behind. */
  #decoy: Sprite | null = null;
  #glinted = false;
  #room = new Container();
  #tells = new Graphics();
  #foes = new Container();
  #trail = new Graphics();
  #chain = new Graphics();
  #bars = new Graphics();
  #debug = new Graphics();
  #particles = new Particles();
  #place = new Place(this.#particles);
  #arcane = new Arcane();
  #gazes = new Gazes();
  #shaker = new Shaker();
  #warrior!: Warrior;
  #views = new Map<number, Foe>();
  #marks: { sprite: Sprite; id: number; age: number }[] = [];
  /** Not anywhere yet before the first frame of a world, so that it starts where it belongs instead of moving there. */
  #placed = false;
  #camera: Vec = { x: 0, y: 0 };
  #scale = 1;
  #world: World | null = null;
  #displayed: World['room'] | null = null;
  /** Where the last one died. */
  #fell: Vec = { x: 0, y: 0 };
  #sinceGhost = 0;
  /** How strongly blows shake the picture, from 0 to 1. */
  shake = 1;
  #ready = false;

  /** Lets everybody be seen from everywhere, for pictures of a whole room. */
  reveals = false;
  /** Shows exactly this much and stays there, for the previews. */
  frame: { center: Vec; width: number } | null = null;

  /** `whole` gets every picture ready, so that a fight never has to wait for one. */
  async open(canvas: HTMLCanvasElement, most = 1.25, whole = true): Promise<void> {
    useTextures();
    await this.#app.init({
      canvas, preference: 'webgl', powerPreference: 'high-performance', antialias: false, autoStart: false, sharedTicker: false, background: BLACK,
      resolution: most > 1.25 ? most : Math.min(devicePixelRatio, most), autoDensity: true, width: canvas.clientWidth || 800, height: canvas.clientHeight || 600,
    });
    this.#warrior = new Warrior();
    this.#app.stage.addChild(this.#place.ground, new Sprite({ texture: this.#hidden, tint: 0x000000, alpha: SHADE }), this.#place.tops, new Sprite({ texture: this.#lit, blendMode: 'multiply' }), this.#room, this.#dark);
    this.resize(canvas.clientWidth, canvas.clientHeight, true);
    if (whole) for (const t of allTextures()) this.#app.renderer.texture.initSource(t.source);
    this.#ready = true;
  }

  /** What is written on the key that uses things. */
  set key(name: string) {
    this.#place.key = name;
  }

  close(): void {
    if (!this.#ready) return;
    this.#ready = false;
    this.#lit.destroy(true);
    this.#hidden.destroy(true);
    this.#app.destroy({ removeView: false }, { children: true });
    forgetTextures();
  }

  resize(width: number, height: number, first = false): void {
    if (!(this.#ready || first) || !width || !height) return;
    this.#app.renderer.resize(width, height);
    this.#lit.resize(width, height);
    // Half as fine is enough for a shadow, makes its edge soft, and spares the graphics chip a fifth of all its work.
    this.#hidden.resize(width, height, this.#app.renderer.resolution / 2);
  }

  /** Where a point of the screen is in the room. The shake doesn't count, or the aim would shake as well. */
  toRoom(x: number, y: number): Vec {
    const { width, height } = this.#app.screen;
    return { x: this.#camera.x + (x - width / 2) / this.#scale, y: this.#camera.y + (y - height / 2) / this.#scale };
  }

  /** Begins with another world. */
  show(world: World): void {
    this.#world = world;
    this.#displayed = world.room;
    this.#particles.clear();
    this.#gazes.clear();
    for (const v of this.#views.values()) v.destroy();
    this.#views.clear();
    for (const m of this.#marks) m.sprite.destroy();
    this.#marks = [];
    this.#room.removeChildren();
    this.#warrior.light.removeFromParent();
    this.#stains = [];
    this.#crown?.sprite.destroy();
    this.#crown = null;
    for (const f of this.#finds.values()) f.destroy({ children: true });
    this.#finds.clear();
    for (const o of this.#orbs) o.sprite.destroy();
    this.#orbs = [];
    this.#warrior.dress(world.kit.worn, world.kit.class.id);
    this.#arcane.clear();
    this.#decoy ??= new Sprite({ anchor: 0.5, blendMode: 'add', tint: 0xbcd2ff });
    this.#decoy.texture = once(world.kit.worn.armor, () => paint.warrior(PLAYER.radius, world.kit.worn.armor));
    this.#crates.clear();
    this.#place.build(world.room);
    this.#room.addChild(this.#gazes.air, this.#arcane.under, this.#tells, this.#kegs, this.#foes, this.#missiles, this.#bolts, this.#decoy, this.#chain, this.#trail, this.#warrior.view, this.#arcane.over, this.#place.over, this.#particles.view, this.#bars, this.#debug);
    this.#camera = { x: world.player.x, y: world.player.y };
    this.#placed = false;
    this.#place.lights.addChildAt(this.#warrior.light, 1);
  }

  #stain(x: number, y: number, size: number, color: number): void {
    const stain = new Sprite({ texture: once(`splash ${this.#stains.length % 4}`, () => paint.splash(this.#stains.length % 4)), anchor: 0.5, tint: color, alpha: 0.95, position: { x, y }, rotation: Math.random() * 6 });
    stain.setSize(size);
    this.#place.stains.addChild(stain);
    this.#stains.push(stain);
    if (this.#stains.length > MOST_STAINS) this.#stains.shift()!.destroy();
  }

  /** What the lights reach is worked out in a picture of its own, and the ground is darkened by it. */
  #shine(w: World): void {
    for (const layer of [this.#place.ground, this.#place.tops, this.#place.lights, this.#place.shade]) {
      layer.scale.copyFrom(this.#room.scale);
      layer.position.copyFrom(this.#room.position);
    }
    this.#app.renderer.render({ container: this.#place.lights, target: this.#lit, clear: true, clearColor: dimmed(this.#place.dark(w), 1 - DIMS * this.#gazes.focus) });
    this.#place.shade.visible = !this.reveals;
    this.#app.renderer.render({ container: this.#place.shade, target: this.#hidden, clear: true, clearColor: [0, 0, 0, 0] });
  }

  /**
   * Draws one frame. `part` is how far the time is between the last two steps, and `aim` where the pointer is on the
   * screen, counted from its middle.
   */
  draw(dt: number, part: number, aim: Vec): void {
    const w = this.#world;
    if (!w || !this.#ready) return;
    if (w.room !== this.#displayed) this.show(w);
    // Rewards are already credited. Leave any last sparks and blood on the other side.
    let arrival = 0;
    for (let i = 0; i < w.happenings.length; i++) if (w.happenings[i].type === 'travel') arrival = i;
    for (let i = arrival; i < w.happenings.length; i++) this.#react(w, w.happenings[i]);
    w.happenings = [];

    const at = (thing: { x: number; y: number; px: number; py: number }): Vec => ({ x: thing.px + (thing.x - thing.px) * part, y: thing.py + (thing.y - thing.py) * part });
    const player = at(w.player);
    this.#follow(w, player, dt, aim);
    this.#tells.clear();
    this.#bars.clear();
    this.#drawFoes(w, at, dt);
    this.#gazes.draw(w, this.#place.lights, at, dt);
    this.#warrior.update(w.player, player.x, player.y, dt);
    if (w.player.burns && Math.random() < dt * 40) this.#particles.add({ x: player.x + random(-10, 10), y: player.y + random(-10, 10), vy: random(-80, -35), size: random(2, 5), texture: DOT(), color: EMBER, life: 0.5, glows: true });
    if (w.player.act === 'drink' && Math.random() < dt * 34) this.#particles.add({ x: player.x + random(-16, 16), y: player.y + 12, vy: random(-60, -30), size: random(1.8, 3.4), texture: DOT(), color: 0xffffff, life: 0.6, glows: true });
    this.#drawTrail(w, player);
    stance(this.#tells, w, player);
    chain(this.#chain.clear(), w, player, part);
    this.#arcane.draw(w, player, dt);
    this.#drawDecoy(w);
    this.#drawBlade(w, dt);
    this.#drawOrbs(player, dt);
    this.#drawGhosts(w, player, dt);
    this.#drawMarks(w, dt);
    this.#drawBeams(w);
    this.#drawMissiles(w, part, dt);
    this.#drawKegs(w, dt);
    this.#drawBolts(w, part, dt);
    this.#drawFinds(w);
    this.#drawCrown(player, dt);
    const [halfW, halfH] = [this.#app.screen.width / this.#scale / 2, this.#app.screen.height / this.#scale / 2];
    this.#place.draw(w, dt, player, { x: halfW, y: halfH }, this.#camera);
    this.#particles.step(dt);
    this.#shine(w);
    this.#blink = Math.max(0, this.#blink - dt * 2.6);
    this.#dark.clear();
    if (this.#blink) this.#dark.rect(0, 0, this.#app.screen.width, this.#app.screen.height).fill({ color: 0x000000, alpha: this.#blink });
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
    let [x, y] = [player.x + (aim.x / this.#scale) * 0.13, player.y + (aim.y / this.#scale) * 0.13];
    let slow = 9;
    if (w.boss && (w.boss.stage === 'rises' || w.boss.stage === 'turns')) {
      // Everybody looks at the boss.
      const { enemy } = w.boss;
      [x, y, slow] = [player.x + (enemy.x - player.x) * 0.5, player.y + (enemy.y - player.y) * 0.5, 2.5];
    }
    [x, y] = [within(x, halfW, w.room.width), within(y, halfH, w.room.height, BARS / this.#scale)];
    if (this.frame) {
      this.#scale = width / this.frame.width;
      [x, y, slow] = [this.frame.center.x, this.frame.center.y, Infinity];
    }
    const quick = this.#placed ? 1 - Math.exp(-dt * slow) : 1;
    this.#placed = true;
    this.#camera.x += (x - this.#camera.x) * quick;
    this.#camera.y += (y - this.#camera.y) * quick;
    const [sx, sy] = this.#shaker.step(dt).map((v) => v * this.shake);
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
        this.#place.lights.addChildAt(view.light, 1);
        view.seen = 0;
      }
      const { x, y } = at(e);
      this.#drawCrate(w, e);
      if (posing(e)) {
        view.view.visible = view.light.visible = false;
        view.seen = 1;
        continue;
      }
      // Whoever is behind a wall isn't shown.
      const shows = this.reveals || Math.hypot(x - w.player.x, y - w.player.y) < 1400 && (clear(w.player, e, w.tall) || Math.hypot(x - w.player.x, y - w.player.y) < 60);
      view.seen = clamp(view.seen + (shows ? dt : -dt) * 6, 0, 1);
      view.view.visible = view.light.visible = view.seen > 0;
      if (!view.seen) continue;
      if (w.boss?.enemy === e) view.reign(w.boss.risen, w.boss.phase === 2);
      view.update(e, x, y, dt);
      if (e.under) {
        view.view.visible = view.light.visible = false;
        this.#drawMound(e, x, y, view.seen, dt);
        if (e.act === 'attack') this.#drawTell(e, x, y);
        continue;
      }
      // The fuse is lit as soon as it knows where to run.
      if (ENEMY[e.kind].leaves && e.mood === 'hunting' && Math.random() < dt * 60) this.#sparks(x - Math.cos(e.angle) * e.radius * 1.6, y - Math.sin(e.angle) * e.radius * 1.6, 1, e.angle + Math.PI, 1.2, 150, 3.4, 0.35, [GOLD, WHITE]);
      if (e.burns && Math.random() < dt * 26) this.#particles.add({ x: x + random(-e.radius, e.radius), y: y + random(-e.radius, e.radius), vy: random(-70, -30), size: random(2, 4.5), texture: DOT(), color: EMBER, life: 0.5, glows: true });
      if (e.act === 'attack' && e.part !== 'recovery') this.#drawTell(e, x, y);
      marks(this.#bars, w, e, x, y);
      if (e.marks.warded) this.#drawWard(w, e, x, y);
      const most = ENEMY[e.kind].health;
      if (e.health >= most || isBoss(e.kind)) continue;
      // What is left of it, as a ring that runs out.
      const r = e.radius + 5;
      this.#bars.moveTo(x, y - r).arc(x, y, r, -TAU / 4, -TAU / 4 + (TAU * e.health) / most).stroke({ color: ENEMY[e.kind].look.color, width: 1.4, alpha: 0.8 });
    }
    for (const [id, view] of this.#views) {
      if (seen.has(id)) continue;
      view.destroy();
      this.#views.delete(id);
    }
    for (const id of this.#crates.keys()) if (!seen.has(id)) this.#uncrate(id);
  }

  /** It stands there like all the others. Now and then something looks out, and more often once nobody else is left. */
  #drawCrate(w: World, e: Enemy): void {
    let crate = this.#crates.get(e.id);
    if (!posing(e)) return this.#uncrate(e.id);
    if (!crate) {
      crate = new Sprite({ texture: once('crates', () => thing('crates')), anchor: 0.5, position: { x: e.x, y: e.y } });
      crate.addChild(new Sprite({ texture: once('peek', peek), anchor: 0.5 }));
      this.#place.crates.addChild(crate);
      this.#crates.set(e.id, crate);
    }
    const alone = w.enemies.length === 1;
    const [every, open] = alone ? [2.2, 0.8] : [6.5, 0.45];
    const t = (w.time + e.quirk * every) % every;
    crate.children[0].visible = t < open && !(t > open * 0.45 && t < open * 0.6);
    crate.rotation = alone && t < 0.3 ? Math.sin(t * 60) * 0.03 : 0;
  }

  #uncrate(id: number): void {
    this.#crates.get(id)?.destroy({ children: true });
    this.#crates.delete(id);
  }

  /** The ground bulges where somebody digs, and crumbs roll off. */
  #drawMound(e: Enemy, x: number, y: number, alpha: number, dt: number): void {
    const g = this.#tells;
    const r = e.radius;
    g.circle(x, y + 2, r * 1.15).fill({ color: 0x1d1510, alpha: 0.55 * alpha });
    for (let i = 0; i < 7; i++) {
      // Each clod stays with the ground for a moment, so the mound seems to roll along.
      const a = (i / 7) * TAU + (x + y) * 0.02;
      g.circle(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.5, r * (0.4 + 0.12 * ((i * 5) % 3))).fill({ color: EARTH[i % 3], alpha });
    }
    g.circle(x, y - 2, r * 0.6).fill({ color: EARTH[2], alpha });
    if (alpha === 1 && Math.random() < dt * (e.act === 'attack' ? 120 : 45)) this.#soil(x, y, 1, r, e.act === 'attack' ? 170 : 80);
  }

  #soil(x: number, y: number, count: number, r: number, fast: number): void {
    for (let i = 0; i < count; i++) {
      const [a, v] = [random(0, TAU), fast * random(0.4, 1)];
      this.#particles.add({ x: x + Math.cos(a) * r * 0.7, y: y + Math.sin(a) * r * 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 5, size: random(3, 7), texture: DOT(), color: EARTH[i % 3], life: random(0.35, 0.8), glows: false });
    }
  }

  /** Three arcs of light that turn slowly around whoever is safe from one blow. */
  #drawWard(w: World, e: Enemy, x: number, y: number): void {
    const r = e.radius + 10;
    const alpha = Math.min(1, e.marks.warded * 2) * (0.75 + 0.2 * Math.sin(w.time * 5 + e.quirk * TAU));
    for (let i = 0; i < 3; i++) {
      const a = w.time * 1.4 + (i * TAU) / 3;
      this.#bars.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r).arc(x, y, r, a, a + 1.55).stroke({ color: BLESSED, width: 2.2, alpha, cap: 'round' });
    }
    this.#bars.circle(x, y, r - 3).fill({ color: BLESSED, alpha: alpha * 0.1 });
  }

  /** A circle on the floor that fills up until something happens in all of it. */
  #drawZone(x: number, y: number, reach: number, t: number): void {
    const fixed = t >= AIMS_UNTIL;
    this.#tells.circle(x, y, reach).fill({ color: DANGER, alpha: 0.05 }).stroke({ color: DANGER, alpha: fixed ? 0.9 : 0.35, width: fixed ? 1.8 : 1.2 });
    this.#tells.circle(x, y, reach * clamp(t, 0, 1)).fill({ color: DANGER, alpha: 0.1 + 0.16 * t });
  }

  #drawKegs(w: World, dt: number): void {
    while (this.#kegs.children.length < w.kegs.length) this.#kegs.addChild(new Sprite({ texture: once('keg', paint.keg), anchor: 0.5 }));
    this.#kegs.children.forEach((c, i) => {
      const k = w.kegs[i];
      c.visible = !!k;
      if (!k) return;
      const t = 1 - k.left / k.whole;
      c.position.set(k.x, k.y);
      c.scale.set(1 + 0.12 * t * (0.5 + 0.5 * Math.sin(k.left * 60)));
      this.#drawZone(k.x, k.y, BLAST.reach, t);
      if (Math.random() < dt * 90) this.#sparks(k.x, k.y - 4, 1, -TAU / 4, 0.9, 190, 3.6, 0.35, [GOLD, WHITE]);
    });
  }

  /** Shows on the floor exactly where a blow will land. It fills up until it does, and its edge lights up once the aim is fixed. */
  #drawTell(e: Enemy, x: number, y: number): void {
    const g = this.#tells;
    const a = e.attack;
    const windup = e.part === 'windup';
    const t = windup ? e.t / a.windup : 1;
    const fixed = t >= AIMS_UNTIL;
    if (a.shoots?.what === 'flask') {
      if (windup && e.spot) this.#drawZone(e.spot.x, e.spot.y, FLAME.reach, t * 0.6);
      return;
    }
    if (a.wards) {
      // This one hurts nobody, so it isn't red.
      if (windup) g.circle(x, y, a.wards * t).stroke({ color: BLESSED, width: 1.6, alpha: 0.55 * (1 - t * 0.5) });
      return;
    }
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
    const left = windup ? (a.leap ?? 0) : a.charges ? Math.max(0, a.leap! - a.charges * e.t) : (a.leap ?? 0) * (1 - e.t / a.active);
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
    const s = p.slash;
    const fade = p.part === 'active' ? 1 : 1 - p.t / 0.13;
    if (fade <= 0) return;
    if (s.arc < 100 && s !== BLOWS.cut) return this.#drawThrust(g, at, p.angle, s.reach, fade, s.finisher);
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

  /** A thrust is one line of light, thin at both ends. */
  #drawThrust(g: Graphics, at: Vec, angle: number, reach: number, fade: number, finisher: boolean): void {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const line = (from: number, wide: number): number[] => {
      const middle = from + (reach - from) * 0.72;
      return [at.x + cos * from, at.y + sin * from, at.x + cos * middle - sin * wide, at.y + sin * middle + cos * wide, at.x + cos * reach, at.y + sin * reach, at.x + cos * middle + sin * wide, at.y + sin * middle - cos * wide];
    };
    g.poly(line(10, finisher ? 13 : 9)).fill({ color: finisher ? EMBER : WHITE, alpha: 0.35 * fade });
    g.poly(line(24, finisher ? 5 : 3)).fill({ color: finisher ? GOLD : WHITE, alpha: fade });
  }

  /** Fire on the blade, and the glint that says when. */
  #drawBlade(w: World, dt: number): void {
    const { tip } = this.#warrior;
    const p = w.player;
    if (w.on('alight') && p.act !== 'dead' && Math.random() < dt * 70) {
      const t = Math.random() * 0.7;
      this.#particles.add({ x: tip.x + (p.x - tip.x) * t, y: tip.y + (p.y - tip.y) * t, vy: random(-60, -20), size: random(2.5, 5.5), texture: DOT(), color: Math.random() < 0.4 ? GOLD : EMBER, life: 0.35, glows: true });
    }
    const now = glints(w);
    if (now && !this.#glinted) {
      this.#particles.add({ x: tip.x, y: tip.y, size: 62, texture: once('glow', paint.glow), color: WHITE, alpha: 1, life: 0.22, glows: true });
      this.#wave(tip.x, tip.y, 8, 2.6, WHITE, 0.9, 0.2);
    }
    this.#glinted = now;
  }

  #drawDecoy(w: World): void {
    const [sprite, d] = [this.#decoy!, w.decoy];
    // The wizard's is a prism, which is there anyway.
    sprite.visible = !!d && w.kit.class.abilities.ranged !== 'prism';
    if (!d) return;
    sprite.position.set(d.x, d.y);
    sprite.alpha = 0.3 + 0.25 * Math.sin(w.time * 40) * Math.min(1, d.left * 4);
  }

  /** Drops an orb where somebody fell. */
  orb(orb: Orb, x: number, y: number): void {
    const color = Number.parseInt(RARITY_TONES[orb].slice(1), 16);
    const sprite = new Sprite({ texture: DOT(), anchor: 0.5, tint: color, position: { x, y } });
    sprite.setSize(13);
    const glow = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: color, blendMode: 'add' });
    glow.setSize(700);
    sprite.addChild(glow);
    this.#room.addChild(sprite);
    this.#orbs.push({ sprite, from: { x: x + random(-26, 26), y: y + random(-26, 26) }, t: 0 });
    this.#wave(x, y, 20, 3, color, 0.8, 0.5);
  }

  /** It jumps out, lies there for a moment, and then comes along. */
  #drawOrbs(player: Vec, dt: number): void {
    this.#orbs = this.#orbs.filter((o) => {
      o.t += dt;
      const out = Math.min(1, o.t / 0.3);
      const back = clamp((o.t - 0.9) / 0.45, 0, 1) ** 2;
      const hop = Math.sin(out * Math.PI) * 18 + Math.sin(o.t * 5) * 1.6;
      o.sprite.position.set(o.from.x + (player.x - o.from.x) * back, o.from.y - hop * (1 - back) + (player.y - o.from.y) * back);
      if (back > 0 && back < 1) this.#particles.add({ x: o.sprite.x, y: o.sprite.y, size: 9, texture: DOT(), color: o.sprite.tint, life: 0.25, alpha: 0.6, glows: true });
      if (back < 1) return true;
      this.#wave(player.x, player.y, 24, 1.6, o.sprite.tint, 0.9, 0.35);
      o.sprite.destroy({ children: true });
      return false;
    });
  }

  levelUp(): void {
    const p = this.#world?.player;
    if (!p) return;
    this.#warrior.flash();
    for (const [grow, life] of [[5, 0.6], [9, 1]]) this.#wave(p.x, p.y, 30, grow, GOLD, 0.9, life);
    for (let i = 0; i < 26; i++) this.#particles.add({ x: p.x + random(-30, 30), y: p.y + random(-14, 26), vy: random(-130, -40), drag: 0.8, size: random(2, 4.5), texture: DOT(), color: i % 3 ? GOLD : WHITE, life: random(0.6, 1.3), glows: true });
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

  /** Where a loose beam comes down. */
  #drawBeams(w: World): void {
    for (const b of w.beams) {
      if (b.state !== 'falls') continue;
      const t = b.t / BEAM.falls;
      this.#tells.rect(b.x, b.y, b.w, b.h).fill({ color: DANGER, alpha: 0.05 }).stroke({ color: DANGER, alpha: t > AIMS_UNTIL ? 0.9 : 0.4, width: 1.5 });
      this.#tells.rect(b.x + (b.w / 2) * (1 - t), b.y + (b.h / 2) * (1 - t), b.w * t, b.h * t).fill({ color: DANGER, alpha: 0.1 + 0.16 * t });
    }
  }

  #drawMissiles(w: World, part: number, dt: number): void {
    while (this.#missiles.children.length < w.missiles.length) this.#missiles.addChild(new Sprite({ anchor: 0.5 }));
    this.#missiles.children.forEach((c, i) => {
      const sprite = c as Sprite;
      const m = w.missiles[i];
      sprite.visible = !!m;
      if (!m) return;
      const [x, y] = [m.px + (m.x - m.px) * part, m.py + (m.y - m.py) * part];
      sprite.position.set(x, y);
      if (m.kind === 'bench') {
        sprite.texture = once('bench', bench);
        sprite.tint = WHITE;
        sprite.scale.set(1);
        sprite.rotation += dt * 13;
        return;
      }
      if (m.to) {
        // It goes up and comes down again, and only the ground says where.
        const t = Math.min(1, m.since / m.to.far);
        const high = Math.sin(t * Math.PI);
        sprite.texture = once('flask', paint.flask);
        sprite.tint = WHITE;
        sprite.scale.set(0.8 + 0.5 * high);
        sprite.rotation += dt * 11;
        sprite.y = y - high * 46;
        this.#tells.ellipse(x, y, 7, 5).fill({ color: 0x000000, alpha: 0.4 });
        this.#drawZone(m.to.x, m.to.y, FLAME.reach, 0.6 + 0.4 * t);
        if (Math.random() < dt * 70) this.#sparks(x, y - high * 46, 1, -TAU / 4, 1, 90, 3.4, 0.3, [EMBER, GOLD]);
        return;
      }
      sprite.texture = once('glow', paint.glow);
      if (m.kind === 'shot') {
        // A small light with a tail, in the color of whoever sent it.
        const { color } = ENEMY[m.from.kind].look;
        sprite.tint = color;
        sprite.setSize(52);
        this.#particles.add({ x, y, size: 10, texture: DOT(), color: WHITE, alpha: 0.9, life: 0.05, glows: true });
        if (Math.random() < dt * 90) this.#particles.add({ x, y, size: random(3, 7), texture: DOT(), color, life: 0.3, glows: true });
        return;
      }
      sprite.tint = EMBER;
      sprite.setSize(90);
      this.#sparks(x, y, 1, m.angle + Math.PI, 0.9, 260, 4, 0.4, [EMBER, GOLD]);
    });
  }

  /** A light that flies, with the color of the class that sent it. */
  #drawBolts(w: World, part: number, dt: number): void {
    while (this.#bolts.children.length < w.bolts.length) {
      const bolt = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, blendMode: 'add' });
      bolt.addChild(new Sprite({ texture: DOT(), anchor: 0.5 }));
      this.#bolts.addChild(bolt);
    }
    const color = w.kit.class.light ?? WHITE;
    this.#bolts.children.forEach((c, i) => {
      const [sprite, b] = [c as Sprite, w.bolts[i]];
      sprite.visible = !!b;
      if (!b) return;
      const [x, y] = [b.px + (b.x - b.px) * part, b.py + (b.y - b.py) * part];
      const tint = b.how.burns ? EMBER : b.how.finisher ? GOLD : color;
      sprite.position.set(x, y);
      sprite.rotation = b.angle;
      sprite.tint = tint;
      sprite.setSize(b.radius * 9);
      const core = sprite.children[0] as Sprite;
      core.scale.set((b.radius * 3.4) / sprite.scale.x / 128, (b.radius * 1.3) / sprite.scale.y / 128);
      if (Math.random() < dt * 80) this.#particles.add({ x, y, size: random(2, 5), texture: DOT(), color: tint, life: 0.22, glows: true });
    });
  }

  /** What can be picked up floats a little above its own light. */
  #drawFinds(w: World): void {
    for (const f of w.finds) {
      let view = this.#finds.get(f.id);
      if (!view) {
        const glow = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: GOLD, blendMode: 'add', alpha: 0.55 });
        glow.setSize(76);
        view = new Container({ position: { x: f.x, y: f.y } });
        view.addChild(glow, new Sprite({ texture: once(`find ${f.what}`, () => paint.thing(RESOURCES[f.what]?.look ?? [])), anchor: 0.5 }));
        this.#finds.set(f.id, view);
        this.#room.addChildAt(view, 3);
      }
      view.children[1].y = Math.sin(w.time * 2.4 + f.x) * 2.4;
      view.visible = this.reveals || clear(w.player, f, w.tall);
    }
    for (const [id, view] of this.#finds) if (!w.finds.some((f) => f.id === id)) {
      view.destroy({ children: true });
      this.#finds.delete(id);
    }
  }

  /** A cut that goes through the air by itself. */
  #sweep(h: Extract<Happening, { type: 'sweep' }>, color: number): void {
    const half = rad(h.arc) / 2;
    const count = Math.max(6, Math.round(h.arc / 7));
    for (let i = 0; i <= count; i++) {
      const a = h.angle - half + (i / count) * half * 2;
      for (const [r, size, alpha] of [[h.reach - 4, 10, 1], [h.reach * 0.72, 18, 0.35]] as const) this.#particles.add({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, vx: Math.cos(a) * 40, vy: Math.sin(a) * 40, size, texture: DOT(), color: i % 3 ? WHITE : color, alpha, life: 0.1 + 0.16 * (i / count), glows: true });
    }
  }

  #drawCrown(player: Vec, dt: number): void {
    const c = this.#crown;
    if (!c) return;
    c.t += dt;
    // It takes its time to come to rest at the feet of the player.
    const t = 1 - (1 - clamp((c.t - 0.7) / 2.2, 0, 1)) ** 2.4;
    const to = { x: player.x + 34, y: player.y + 10 };
    c.sprite.position.set(c.from.x + (to.x - c.from.x) * t, c.from.y + (to.y - c.from.y) * t);
    c.sprite.rotation = t * 15;
  }

  #drawMarks(w: World, dt: number): void {
    this.#marks = this.#marks.filter((m) => {
      m.age += dt;
      const e = w.enemies.find((other) => other.id === m.id);
      if (!e || m.age > 0.9) {
        m.sprite.destroy();
        return false;
      }
      // A sign in the shade would give away who is there.
      m.sprite.visible = !!this.#views.get(e.id)?.seen;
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

  /** A blow all around, which reaches exactly this far. */
  #blast(x: number, y: number, reach: number, color: number): void {
    const size = 40;
    this.#wave(x, y, size, (reach * 2) / size - 1, color, 1, 0.34);
    this.#wave(x, y, size, (reach * 1.5) / size - 1, WHITE, 0.5, 0.26);
    this.#sparks(x, y, Math.round(12 + reach / 6), 0, Math.PI, reach * 6, 4, 0.45, [color, WHITE]);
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
      this.#fell = { x: h.x, y: h.y };
      // The light goes out: it breaks into small ones.
      this.#sparks(h.x, h.y, 8 + Math.round(radius * 0.9), h.angle, 1.6, 300, 3 + radius * 0.14, 0.8, [look.color]);
      // Dust leaves nothing on the floor.
      if (!w.happenings.some((o) => o.type === 'dust' && o.id === h.id)) this.#stain(h.x + Math.cos(h.angle) * radius, h.y + Math.sin(h.angle) * radius, radius * 5.5, look.color);
      this.#particles.add({ x: h.x, y: h.y, size: radius * 7, texture: once('glow', paint.glow), color: look.color, alpha: 0.8, life: 0.3, glows: true });
    } else if (h.type === 'hurt') {
      this.#warrior.flash();
      this.#shaker.kick(3 + h.damage * 0.2);
      this.#sparks(h.x, h.y, 12, h.angle, 1, 380, 3.6, 0.4, [DANGER, 0xffffff]);
    } else if (h.type === 'dodge') {
      this.#wave(h.x, h.y, 26, 2.6, 0xbcd2ff, 0.9, 0.34);
    } else if (h.type === 'deflect') {
      this.#warrior.flash();
      this.#shaker.kick(5);
      this.#particles.add({ x: h.x, y: h.y, size: 120, texture: once('glow', paint.glow), color: WHITE, alpha: 1, life: 0.16, glows: true });
      this.#wave(h.x, h.y, 16, 3.4, WHITE, 0.9, 0.28);
      for (const side of [-1, 1]) this.#sparks(h.x, h.y, 9, h.angle + side * 1.5, 0.45, 620, 3.4, 0.4, [WHITE, GOLD]);
    } else if (h.type === 'throw') this.#sparks(h.x, h.y, 4, w.player.angle, 0.3, 260, 2.6, 0.2, [0xc4c6d2]);
    else if (h.type === 'caught') this.#sparks(h.x, h.y, 9, 0, Math.PI, 260, 3, 0.3, [WHITE, 0xc4c6d2]);
    else if (h.type === 'pull') {
      this.#sparks(h.x, h.y, h.good ? 18 : 6, 0, Math.PI, h.good ? 380 : 160, 3.4, 0.4, [h.good ? GOLD : 0x8a8a94]);
      if (h.good) this.#wave(h.x, h.y, 40, 1.6, GOLD, 0.8, 0.35);
    } else if (h.type === 'vault') this.#wave(h.x, h.y, 22, 1.4, WHITE, 0.35, 0.3);
    else if (h.type === 'land') {
      if (!h.hard) this.#wave(h.x, h.y, 24, 1, WHITE, 0.3, 0.25);
    } else if (h.type === 'plunge' || h.type === 'burst') {
      this.#shaker.kick(7);
      this.#blast(h.x, h.y, h.reach, h.type === 'burst' ? EMBER : WHITE);
    } else if (h.type === 'blast') {
      this.#shaker.kick(13);
      this.#blast(h.x, h.y, h.reach, EMBER);
      this.#particles.add({ x: h.x, y: h.y, size: h.reach * 3.2, texture: once('glow', paint.glow), color: GOLD, alpha: 1, life: 0.3, glows: true });
      for (let i = 0; i < 16; i++) {
        const [a, v] = [random(0, TAU), random(60, 260)];
        this.#particles.add({ x: h.x, y: h.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, drag: 3, size: random(12, 26), texture: DOT(), color: i % 2 ? 0x2b2523 : 0x3d3430, alpha: 0.55, life: random(0.5, 1.1), glows: false });
      }
      this.#stain(h.x, h.y, h.reach * 1.9, 0x15100e);
    } else if (h.type === 'smash') {
      this.#shaker.kick(2.5);
      this.#wave(h.x, h.y, 24, (h.reach * 2) / 24 - 1, EMBER, 0.8, 0.28);
      this.#sparks(h.x, h.y, 10, 0, Math.PI, 300, 3.4, 0.45, [0xbfeee0, WHITE]);
      this.#sparks(h.x, h.y, 14, -TAU / 4, 1.5, 240, 5, 0.5, [EMBER, GOLD]);
    } else if (h.type === 'block') {
      this.#shaker.kick(h.broken ? 5 : 2);
      for (const side of [-1, 1]) this.#sparks(h.x, h.y, h.broken ? 10 : 5, h.angle + side * 1.3, 0.5, h.broken ? 460 : 340, 3.2, 0.34, [WHITE, GOLD]);
      if (h.broken) this.#sparks(h.x, h.y, 12, h.angle, 1.4, 260, 5, 0.6, PLANKS);
      else this.#wave(h.x, h.y, 12, 1.6, WHITE, 0.8, 0.18);
    } else if (h.type === 'ward') {
      this.#wave(h.x, h.y, (h.radius + 10) * 2, h.gone ? 1.1 : 0.12, BLESSED, 1, h.gone ? 0.35 : 0.3);
      if (h.gone) this.#sparks(h.x, h.y, 16, 0, Math.PI, 320, 3.4, 0.45, [BLESSED, WHITE]);
    } else if (h.type === 'dig' || h.type === 'emerge') {
      this.#shaker.kick(h.type === 'dig' ? 1.5 : 6);
      this.#soil(h.x, h.y, h.type === 'dig' ? 14 : 30, h.radius, h.type === 'dig' ? 170 : 380);
      if (h.type === 'emerge') this.#stain(h.x, h.y, h.radius * 5, 0x2a1f18);
    } else if (h.type === 'unfold') {
      this.#shaker.kick(5);
      this.#sparks(h.x, h.y, 22, 0, Math.PI, 360, 6, 0.6, PLANKS);
      this.#wave(h.x, h.y, 30, 1.8, 0xd9b36a, 0.7, 0.3);
    } else if (h.type === 'reckoning') {
      this.#warrior.spin();
      this.#shaker.kick(12);
      this.#blast(h.x, h.y, h.reach, GOLD);
      this.#particles.add({ x: h.x, y: h.y, size: h.reach * 3, texture: once('glow', paint.glow), color: GOLD, alpha: 0.8, life: 0.4, glows: true });
    } else if (h.type === 'lane') {
      const [dx, dy] = [Math.cos(h.angle), Math.sin(h.angle)];
      this.#particles.add({ x: h.x + dx * h.reach * 0.55, y: h.y + dy * h.reach * 0.55, vx: dx * 90, vy: dy * 90, size: 14, streak: h.reach / 14, texture: DOT(), color: WHITE, alpha: 0.9, life: 0.24, glows: true });
    } else if (h.type === 'ray') {
      this.#arcane.ray(h);
      const [x, y] = [h.x + Math.cos(h.angle) * h.reach, h.y + Math.sin(h.angle) * h.reach];
      if (!h.split) this.#shaker.kick(h.stars > 5 ? 15 : h.stars === 5 ? 6 : 1.2 * h.stars);
      this.#sparks(x, y, 3 + h.stars * 3, h.angle + Math.PI, 1.3, 180 + h.stars * 70, 3.6, 0.4, [PALE, VIOLET]);
      if (h.stars < 5) return;
      this.#particles.add({ x, y, size: h.stars > 5 ? 320 : 170, texture: once('glow', paint.glow), color: VIOLET, alpha: 0.9, life: 0.3, glows: true });
      // Light that comes loose along the way.
      for (let d = 40; d < h.reach; d += h.stars > 5 ? 12 : 24) this.#sparks(h.x + Math.cos(h.angle) * d, h.y + Math.sin(h.angle) * d, 1, h.angle + (d % 48 ? 1.57 : -1.57), 0.7, h.stars > 5 ? 260 : 130, 3.4, 0.6, [d % 72 ? VIOLET : PALE]);
    } else if (h.type === 'star') this.#sparks(h.x, h.y - 33, 2 + h.count, -TAU / 4, 1.4, 90 + h.count * 14, 2.4, 0.3, [PALE, VIOLET]);
    else if (h.type === 'blink' || h.type === 'banish') {
      const color = h.type === 'blink' ? PALE : VIOLET;
      for (const at of [{ x: h.x, y: h.y }, h.to]) {
        this.#wave(at.x, at.y, 18, 2.4, color, 0.8, 0.3);
        this.#sparks(at.x, at.y, 14, 0, Math.PI, 260, 3.4, 0.4, [PALE, VIOLET]);
      }
      const [dx, dy] = [h.to.x - h.x, h.to.y - h.y];
      const far = Math.hypot(dx, dy) || 1;
      for (let d = 0; d < far; d += 13) this.#particles.add({ x: h.x + (dx * d) / far, y: h.y + (dy * d) / far, size: 16, texture: once('glow', paint.glow), color, alpha: 0.55, life: 0.16 + 0.2 * (d / far), glows: true });
      if (h.type === 'blink') this.#warrior.flash();
    } else if (h.type === 'rift' || h.type === 'shatter') {
      this.#shaker.kick(5);
      // It goes inward, not outward.
      for (let i = 0; i < 34; i++) {
        const [a, r] = [random(0, TAU), h.reach * random(0.6, 1)];
        const [way, fast] = h.type === 'rift' ? [a + Math.PI, r * 5] : [a, 380];
        const from = h.type === 'rift' ? r : 8;
        this.#particles.add({ x: h.x + Math.cos(a) * from, y: h.y + Math.sin(a) * from, vx: Math.cos(way) * fast, vy: Math.sin(way) * fast, drag: 4, size: random(3, h.type === 'rift' ? 4.6 : 8), streak: h.type === 'rift' ? 3 : 0, texture: DOT(), color: i % 3 ? VIOLET : h.type === 'rift' ? 0x7fe8dc : PALE, life: random(0.25, 0.45), glows: true });
      }
      if (h.type === 'shatter') this.#blast(h.x, h.y, h.reach, VIOLET);
      this.#particles.add({ x: h.x, y: h.y, size: h.reach * 1.6, texture: once('glow', paint.glow), color: VIOLET, alpha: 0.8, life: 0.26, glows: true });
    } else if (h.type === 'prism') {
      this.#wave(h.x, h.y, 20, 2.6, VIOLET, 0.8, 0.32);
      this.#sparks(h.x, h.y + 8, 12, -TAU / 4, 1.1, 260, 3.4, 0.45, [PALE, VIOLET]);
    } else if (h.type === 'dust') {
      // For a moment there is still somebody, made of dust. Then it drifts away.
      const count = Math.round(26 + h.radius * 2);
      for (let i = 0; i < count; i++) {
        const [a, r] = [random(0, TAU), h.radius * Math.sqrt(Math.random())];
        this.#particles.add({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, vx: Math.cos(w.player.angle) * random(10, 120) + random(-24, 24), vy: Math.sin(w.player.angle) * random(10, 120) - random(6, 46), drag: 1.1, size: random(2, 5), texture: DOT(), color: i % 4 ? 0x8b8296 : PALE, life: random(0.7, 1.9), glows: i % 4 === 0 });
      }
      this.#wave(h.x, h.y, h.radius * 2, 2.4, PALE, 1, 0.4);
    } else if (h.type === 'sweep') {
      this.#shaker.kick(3);
      this.#sweep(h, w.kit.class.light ?? GOLD);
    } else if (h.type === 'found' || h.type === 'used') {
      const color = h.type === 'found' ? GOLD : WHITE;
      this.#wave(h.x, h.y, 22, 1.8, color, 0.8, 0.35);
      this.#sparks(h.x, h.y, 12, -TAU / 4, 1.5, 190, 3, 0.5, [color, WHITE]);
    } else if (h.type === 'beat' || h.type === 'ready') this.#wave(h.x, h.y, 26, 0.9, h.type === 'beat' ? 0xb9a8ff : 0x7fe8dc, 0.8, 0.24);
    else if (h.type === 'strike' && ENEMY[h.kind].light < 0.5) {
      const e = w.enemies.find((other) => other.kind === h.kind && Math.hypot(other.x - h.x, other.y - h.y) < 4);
      if (!e || !('ahead' in e.attack.shape) || (!e.attack.shape.ahead && !isBoss(e.kind))) return;
      const { ahead, radius } = e.attack.shape;
      const [x, y] = [e.x + Math.cos(e.angle) * ahead, e.y + Math.sin(e.angle) * ahead];
      this.#shaker.kick(isBoss(h.kind) ? 11 : 8);
      const { color } = ENEMY[h.kind].look;
      this.#wave(x, y, radius * 1.6, 0.9, color, 0.7, 0.4);
      this.#sparks(x, y, 18, 0, Math.PI, 420, 4, 0.55, [color, 0x6b6b76]);
    } else if (h.type === 'dead') {
      this.#shaker.kick(10);
      this.#wave(h.x, h.y, 30, 7, 0xffffff, 0.7, 0.8);
      this.#sparks(h.x, h.y, 40, 0, Math.PI, 330, 4.4, 1.5, [0xf4f4f5]);
    } else if (h.type === 'suspect' || h.type === 'notice') this.#mark(h.id, h.type === 'notice');
    else if (h.type === 'travel') [this.#blink, this.#placed] = [1.15, false];
    else if (h.type === 'crack') {
      this.#shaker.kick(h.gone ? 12 : 9);
      this.#place.crack(w, h);
      this.#sparks(h.x, h.y, h.gone ? 34 : 16, 0, Math.PI, 420, h.gone ? 9 : 6, 0.9, [0x8a8580, 0x5c5854, 0xb5aca4]);
      this.#wave(h.x, h.y, 60, 2, 0xb5aca4, 0.5, 0.4);
    } else if (h.type === 'beam') {
      this.#shaker.kick(8);
      this.#sparks(h.x + h.w / 2, h.y + h.h / 2, 30, 0, Math.PI, 420, 5, 0.8, [EMBER, GOLD, 0x5c4030]);
    } else if (h.type === 'splinter') this.#sparks(h.x, h.y, 16, h.angle + Math.PI, 1.3, 330, 5, 0.6, [0x8a5a35, 0xb9834f]);
    else if (h.type === 'open') {
      for (const d of w.room.chamber?.doors ?? []) if (d.gate) this.#sparks(d.x, d.y, 14, Math.atan2(-d.dy, -d.dx), 1.2, 200, 3, 0.5, [0xb8b8c4, GOLD]);
    } else if (h.type === 'shut' || h.type === 'grate') {
      this.#shaker.kick(6);
      this.#sparks(h.x, h.y, 18, 0, Math.PI, 240, 3.4, 0.5, [0xb8b8c4, GOLD]);
    } else if (h.type === 'turn') this.#wave(h.x, h.y, 70, 9, EMBER, 0.8, 1);
    else if (h.type === 'collapse') this.#shaker.kick(16);
    else if (h.type === 'won') {
      this.#shaker.kick(14);
      const from = this.#fell;
      const sprite = new Sprite({ texture: once('crown', crown), anchor: 0.5, position: { x: from.x, y: from.y } });
      this.#room.addChildAt(sprite, 1);
      this.#crown = { sprite, from, t: 0 };
      this.#wave(from.x, from.y, 90, 5, GOLD, 0.6, 1.1);
    }
  }

  /** The bare shapes that decide everything, and what everybody hears and sees. */
  #drawShapes(w: World): void {
    const g = this.#debug;
    const p = w.player;
    g.circle(p.x, p.y, p.radius).stroke({ color: 0x4ade80, width: 1 });
    if (p.noise) g.circle(p.x, p.y, p.noise).stroke({ color: 0x60a5fa, width: 1, alpha: 0.7 });
    if (p.act === 'slash') {
      const s = p.slash;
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
