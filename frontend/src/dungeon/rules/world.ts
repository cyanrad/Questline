import type { AbilityId } from '../data/abilities.ts';
import type { ItemId } from '../data/items.ts';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import type { Made } from '../data/made.ts';
import { CONSUMABLES } from '../data/goods.ts';
import { isLow, type Beam, type Door, type Fire, type Link, type Room, type Wall } from '../data/rooms.ts';
import { AWAKE, BEAM, BUFFER, EFFECTS, FLASK, HIT_STOP, REACH, STEP } from '../tuning.ts';
import { calmDown, stepHook, type Hook } from './abilities.ts';
import { heavy, marked, stun } from './combat.ts';
import { hitEnemy, newEnemy, stepEnemies, type Enemy } from './enemies.ts';
import { angleTo, clamp, dice, distance, pushOut, rad, type Circle, type Rect, type Vec } from './geometry.ts';
import { DEEDS, FEATS } from './feats.ts';
import { stepBolts, type Bolt } from './made/bolts.ts';
import { happen, stepLater, type Later } from './made/engine.ts';
import { Boss, stepMissiles, type Missile } from './boss.ts';
import { makeKit, type Kit } from './kit.ts';
import { chamber } from './map.ts';
import { Paths } from './paths.ts';
import { hurtPlayer, newPlayer, stepPlayer, uninterruptible, type Player } from './player.ts';
import { newArcane, stepArcane, type Arcane } from './wizard.ts';
import { TRAITS, type Hooks, type Trait } from './traits.ts';
import { posing, stepKegs, type Keg } from './tricks.ts';

export type Action = 'slash' | 'dash' | 'heal' | 'interact' | 'defend' | 'move' | 'ranged' | 'special' | 'use';

/** What is held down. Single presses go through World.press. */
export interface Controls {
  move: Vec;
  /** Where the pointer is in the room. */
  aim: Vec;
  run: boolean;
  sneak: boolean;
  /** The slash is still held down. */
  hold?: boolean;
}

/** Whatever can be seen. The rules only tell what happened, and don't know how it looks. */
export type Happening =
  | { type: 'swing'; combo: number; x: number; y: number }
  | { type: 'guard' | 'throw' | 'caught' | 'vault' | 'charge' | 'ready' | 'beat' | 'dash' | 'dodge' | 'dead' | 'drink' | 'turn' | 'collapse' | 'won' | 'shut' | 'grate' | 'open' | 'travel'; x: number; y: number }
  | { type: 'hit' | 'die'; id: number; kind: EnemyKind; x: number; y: number; angle: number; finisher: boolean; behind: boolean }
  | { type: 'hurt'; x: number; y: number; angle: number; damage: number }
  | { type: 'tell' | 'strike'; kind: EnemyKind; attack: string; time: number; x: number; y: number }
  | { type: 'suspect' | 'notice'; id: number; kind: EnemyKind; x: number; y: number }
  | { type: 'crack'; x: number; y: number; /** Whether nothing is left of it. */ gone: boolean }
  | { type: 'deflect'; x: number; y: number; angle: number }
  | { type: 'land'; x: number; y: number; hard: boolean }
  | { type: 'plunge' | 'reckoning' | 'burst' | 'blast' | 'smash'; x: number; y: number; reach: number }
  | { type: 'block'; x: number; y: number; angle: number; /** The shield was knocked aside. */ broken: boolean }
  | { type: 'ward'; x: number; y: number; radius: number; /** It has stopped a blow. */ gone: boolean }
  | { type: 'dig' | 'emerge' | 'unfold'; x: number; y: number; radius: number }
  | { type: 'sweep'; x: number; y: number; angle: number; reach: number; arc: number }
  | { type: 'found' | 'used'; what: Made; x: number; y: number }
  | { type: 'lane'; x: number; y: number; angle: number; reach: number }
  | { type: 'ray'; x: number; y: number; angle: number; reach: number; /** How many stars it was made of, or six for the Death Ray. */ stars: number; half: number; /** It came out of a prism. */ split: boolean }
  | { type: 'star'; count: number; x: number; y: number }
  | { type: 'blink' | 'banish'; x: number; y: number; to: Vec }
  | { type: 'rift' | 'shatter'; x: number; y: number; reach: number }
  | { type: 'prism'; x: number; y: number }
  | { type: 'dust'; id: number; x: number; y: number; radius: number }
  | { type: 'pull'; x: number; y: number; good: boolean }
  | { type: 'feat'; item: ItemId; x: number; y: number }
  | { type: 'splinter'; x: number; y: number; angle: number }
  | ({ type: 'beam' } & Rect);

/** What stays from earlier runs. */
export interface Before {
  /** The grate between the outskirts and the cellars is open. */
  shortcut?: boolean;
  /** The bosses who have been seen, so they take less time to stand up. */
  met?: readonly EnemyKind[];
  /** Enemies killed with fire so far. */
  burnt?: number;
  /** What hangs at the belt, and how many of them. */
  belt?: { what: Made; left: number } | null;
}

/** Within this distance in each direction, walls count. Nobody further away is awake. */
const NEAR = AWAKE + 200;

/**
 * A place and everything in it. It knows nothing about the screen, and the same presses at the same steps always
 * give the same fight.
 */
export class World {
  room: Room;
  readonly visited = new Set<number>();
  // Only spent beams persist in a cleared room. No actors or simulation are kept alive.
  #fallen = new Map<number, number[]>();
  #met: (kind: EnemyKind) => boolean;
  kit: Kit;
  readonly random: () => number;
  player: Player;
  enemies: Enemy[] = [];
  /** Those who are close enough to do anything. */
  awake: Enemy[] = [];
  boss: Boss | null = null;
  fires: Fire[] = [];
  beams: Beam[] = [];
  missiles: Missile[] = [];
  /** What is about to blow up. */
  kegs: Keg[] = [];
  /** What the player lets fly, and what is still going to happen. */
  bolts: Bolt[] = [];
  later: Later[] = [];
  /** Where the pointer was in the last step. */
  aim: Vec = { x: 0, y: 0 };
  lastHurt = -99;
  belt: { what: Made; left: number } | null;
  /** What lies in this room, and what was already picked up in any. */
  finds: (Vec & { what: Made; id: string })[] = [];
  readonly taken = new Set<string>();
  /** The walls around here, and together with the fires whatever nobody wants to walk through. */
  walls: Wall[] = [];
  /** Those that nobody sees through. */
  tall: Wall[] = [];
  blocks: Rect[] = [];
  shortcut: boolean;
  /** How many layers down the player has been. */
  depth = 0;
  won = false;
  /** The boss of this run, once he has stood up. */
  met: EnemyKind | null = null;
  happenings: Happening[] = [];
  /** Seconds since the start, without those that stood still. */
  time = 0;
  /** Everything stands still for this long, which gives a hit its weight. */
  stopped = 0;
  /** When the last attack of an enemy started. */
  lastAttack = -1;
  /** What a trait remembers: things that last for a while, amounts, and how often something was done in this run. */
  readonly timers = new Map<string, number>();
  readonly kept: Record<string, number> = {};
  readonly count: Record<string, number> = {};
  readonly lately: Record<string, number[]> = {};
  wounds: { at: number; lost: number }[] = [];
  hook: { charges: number; hits: number; needs: number; out: Hook | null };
  /** What the wizard has put into the world. */
  arcane: Arcane = newArcane();
  /** What the player left behind for enemies to attack. */
  decoy: (Circle & { left: number }) | null = null;
  grudge: Enemy | null = null;
  heel: Enemy | null = null;
  lastAbility: AbilityId | null = null;
  sinceFight = 0;
  swings = 0;
  lastFinisher = -1;
  burnt: number;
  /** Items whose feat was done. */
  readonly earned = new Set<ItemId>();
  #hooks: Hooks[] = [];
  /** For testing: nothing hurts. */
  safe = false;
  #all: Wall[] = [];
  /** The bars in the doors of this room. */
  #bars: Wall[] = [];
  #around: Vec = { x: Infinity, y: 0 };
  #paths = new Paths();
  #pathsAt = -1;
  #pressed = new Map<Action, number>();
  #ids = 0;

  constructor(room: Room, seed = 1, kit: Kit = makeKit(), before: Before = {}) {
    this.room = room;
    this.#met = (kind) => !!before.met?.includes(kind);
    this.kit = kit;
    this.hook = { charges: kit.hook.charges, hits: 0, needs: kit.hook.hits, out: null };
    this.burnt = before.burnt ?? 0;
    this.belt = before.belt ? { ...before.belt } : null;
    this.learn(kit);
    this.random = dice(seed);
    this.shortcut = !!before.shortcut;
    this.player = newPlayer(room.start, kit);
    this.#populate(room);
  }

  #populate(room: Room): void {
    this.room = room;
    const id = room.chamber?.id;
    this.#all = [...room.walls];
    this.fires = room.fires.map((f) => ({ ...f }));
    this.beams = room.beams.map((b) => ({ ...b }));
    this.enemies = [];
    this.boss = null;
    this.bolts = [];
    this.later = [];
    this.kegs = [];
    this.finds = (room.finds ?? []).map((f, i) => ({ ...f, id: `${id} ${i}` })).filter((f) => !this.taken.has(f.id));
    if (id !== undefined && this.visited.has(id)) {
      for (const i of this.#fallen.get(id) ?? []) {
        const b = this.beams[i];
        b.state = 'lies';
        this.fires.push({ x: b.x, y: b.y, w: b.w, h: b.h, left: Infinity });
      }
    } else {
      if (id !== undefined) this.visited.add(id);
      for (const e of room.enemies) Object.assign(this.add(e.kind, e.x, e.y, rad(e.facing)), { group: e.group ?? 0, rounds: e.rounds ?? null });
      if (room.places.hall) this.boss = new Boss(this, room.places.hall, room.boss ?? 'king', this.#met(room.boss ?? 'king'));
    }
    // Nobody leaves before the fight is over.
    this.#bars = this.open ? [] : (room.chamber?.doors ?? []).flatMap((d) => (d.gate ? [{ ...d.gate, looks: 'bricks' as const }] : []));
    this.#all.push(...this.#bars);
    this.#pathsAt = -1;
    this.#gather(true);
  }

  add(kind: EnemyKind, x: number, y: number, facing = 0): Enemy {
    const enemy = newEnemy(++this.#ids, kind, x, y, facing, this.random);
    pushOut(enemy, this.#all);
    Object.assign(enemy.home, { x: enemy.x, y: enemy.y });
    this.enemies.push(enemy);
    return enemy;
  }

  /** A new level can come in the middle of a run. */
  learn(kit: Kit): void {
    // A new flask comes full.
    if (this.player) this.player.flasks += kit.flasks - this.kit.flasks;
    this.kit = kit;
    this.#hooks = [...[...kit.traits].map((id) => TRAITS[id]), FEATS, ...DEEDS];
  }

  has(trait: Trait): boolean {
    return this.kit.traits.has(trait);
  }

  /** Tells everything that is worn or learnt that something happened. */
  each<K extends keyof Hooks>(moment: K, ...what: Parameters<NonNullable<Hooks[K]>> extends [World, ...infer Rest] ? Rest : never): void {
    const all = this.on('belt') && this.belt ? [...this.#hooks, CONSUMABLES[this.belt.what].hooks] : this.#hooks;
    for (const hook of all) (hook[moment] as ((w: World, ...rest: unknown[]) => void) | undefined)?.(this, ...what);
  }

  start(what: string, seconds: number): void {
    this.timers.set(what, seconds);
  }
  end(what: string): void {
    this.timers.delete(what);
  }
  on(what: string): boolean {
    return this.timers.has(what);
  }

  /** One step of using what hangs at the belt. It is only gone once it has worked. */
  useBelt(): void {
    const [p, belt] = [this.player, this.belt!];
    const { time, now, lasts } = CONSUMABLES[belt.what];
    if (p.t < time) return;
    p.act = 'free';
    p.t = 0;
    p.takes = null;
    belt.left--;
    this.tell({ type: 'used', what: belt.what, x: p.x, y: p.y });
    for (const effect of now) happen(this, belt.what, effect, {});
    if (lasts) this.start('belt', lasts);
  }

  burst(reach: number): void {
    this.tell({ type: 'burst', x: this.player.x, y: this.player.y, reach });
  }

  /** What the last few seconds have cost. */
  openWounds(): number {
    this.wounds = this.wounds.filter((o) => this.time - o.at < EFFECTS.wounds.lasts);
    return this.wounds.reduce((sum, o) => sum + o.lost, 0);
  }

  /** What one step of drinking gives, and how far it can heal. */
  sip(): number {
    return (FLASK.heals / FLASK.time) * STEP * (this.has('hollow') ? EFFECTS.crown.flasks : 1);
  }
  brim(): number {
    return this.player.most * (this.has('last third') ? EFFECTS.lastThird.part : 1);
  }

  /** Whom enemies go for. */
  get prey(): Circle {
    return this.decoy ?? this.player;
  }

  press(action: Action): void {
    this.#pressed.set(action, BUFFER);
  }

  /** Whether something was pressed a moment ago. Asking uses the press up. */
  take(action: Action): boolean {
    return this.#pressed.delete(action);
  }

  /** How long ago something was pressed. */
  age(action: Action): number {
    return BUFFER - (this.#pressed.get(action) ?? BUFFER);
  }

  wants = (action: Action): boolean => this.#pressed.has(action);

  tell(happening: Happening): void {
    this.happenings.push(happening);
  }

  stop(seconds: number): void {
    this.stopped = Math.max(this.stopped, seconds);
  }

  /** Whether somebody's middle is over something that burns. The player's own fire doesn't hurt them, but it counts if asked for. */
  burning(at: Vec, own = at !== this.player): boolean {
    for (const f of this.fires) if (!f.starts && (own || !f.mine) && at.x > f.x && at.x < f.x + f.w && at.y > f.y && at.y < f.y + f.h) return true;
    return false;
  }

  wayToPlayer(e: Circle): Vec | null {
    if (this.time - this.#pathsAt > 0.2) {
      this.#pathsAt = this.time;
      this.#paths.renew(this.player, this.blocks);
    }
    return this.#paths.next(e, this.blocks);
  }

  /** The stairs, hole or grate that the player stands at, and whether it leads anywhere from this side. */
  get link(): { link: Link; to: Vec; opens: boolean; can: boolean } | null {
    for (const link of this.room.links) {
      const below = distance(this.player, link.b) < REACH && link.kind !== 'hole';
      if (!below && distance(this.player, link.a) >= REACH) continue;
      const closed = link.kind === 'grate' && !this.shortcut;
      return { link, to: below ? link.a : link.b, opens: closed && below, can: !closed || below };
    }
    return null;
  }

  /** Which layer the player is in, counted from the top. */
  get layer(): number {
    const here = this.room.chamber;
    if (here) return here.route[here.id].depth;
    return Math.max(0, this.room.layers?.findIndex(({ area }) => this.player.y >= area.y && this.player.y <= area.y + area.h) ?? 0);
  }

  /** The gate of the hall falls shut. */
  shut(): void {
    const { gate } = this.room;
    if (!gate) return;
    this.#all.push({ ...gate, looks: 'bricks' });
    this.#gather(true);
    // From here on it is his fight.
    this.count.pulls = this.count.drinks = 0;
    this.tell({ type: 'shut', x: gate.x + gate.w / 2, y: gate.y + gate.h / 2 });
  }

  /** Takes walls away for good. */
  remove(walls: Wall[]): void {
    this.#all = this.#all.filter((w) => !walls.includes(w));
    this.#gather(true);
  }

  step(controls: Controls): void {
    for (const it of [this.player, ...this.awake]) [it.px, it.py] = [it.x, it.y];
    // Presses don't grow old while everything stands still, so none is lost to a hit.
    if (this.stopped > 0) {
      this.stopped -= STEP;
      return;
    }
    this.time += STEP;
    this.aim = { ...controls.aim };
    this.#gather();
    for (const [what, left] of this.timers) {
      if (left <= STEP) this.timers.delete(what);
      else this.timers.set(what, left - STEP);
    }
    if (this.decoy && (this.decoy.left -= STEP) <= 0) this.decoy = null;
    stepPlayer(this, controls);
    this.each('step');
    calmDown(this);
    if (this.player.act === 'free') {
      if (this.room.chamber) {
        if (this.#cross(controls.move)) return;
      } else if (this.wants('interact')) this.#use();
    }
    if (this.#bars.length && this.open) {
      this.remove(this.#bars);
      this.#bars = [];
      this.tell({ type: 'open', x: this.player.x, y: this.player.y });
    }
    this.#stepFires();
    stepEnemies(this);
    if (this.boss) {
      this.boss.step(this);
      if (this.boss.stage !== 'sits' && this.boss.risen > 0.75) this.met = this.boss.enemy.kind;
      if (!this.won && !this.enemies.includes(this.boss.enemy)) this.#win();
    }
    stepMissiles(this);
    stepKegs(this);
    stepBolts(this);
    stepLater(this);
    this.#pickUp();
    stepHook(this);
    stepArcane(this);
    this.#makeRoom();
    for (const [action, left] of this.#pressed) {
      // A dash pressed in the middle of a swing waits for its end, however long that is.
      if (action === 'dash' && uninterruptible(this.player)) continue;
      if (left <= STEP) this.#pressed.delete(action);
      else this.#pressed.set(action, left - STEP);
    }
  }

  #pickUp(): void {
    for (const f of this.finds) {
      if (distance(f, this.player) > this.player.radius + 16) continue;
      this.taken.add(f.id);
      this.finds = this.finds.filter((o) => o !== f);
      this.tell({ type: 'found', what: f.what, x: f.x, y: f.y });
    }
  }

  #win(): void {
    const { x, y, w, h } = this.boss!.hall;
    this.won = true;
    // Whoever came to help him is done for as well.
    for (const e of this.enemies) this.tell({ type: 'die', id: e.id, kind: e.kind, x: e.x, y: e.y, angle: angleTo(this.player, e), finisher: false, behind: false });
    this.enemies = [];
    this.boss = null;
    this.missiles = [];
    this.kegs = [];
    this.fires = this.fires.filter((f) => f.x < x - 1 || f.x > x + w || f.y < y - 1 || f.y > y + h);
    this.player.burns = 0;
    this.stop(HIT_STOP.boss);
    this.tell({ type: 'won', x: this.player.x, y: this.player.y });
  }

  get open(): boolean {
    return !this.won && !this.enemies.length && !this.boss;
  }

  get door(): Door | undefined {
    if (!this.open) return;
    const here = this.room.chamber;
    return here?.doors.find((d) => (!d.hatch || this.shortcut || here.id !== 0) && distance(this.player, d) <= 72);
  }

  #cross(move: Vec): boolean {
    const door = this.door;
    const use = this.take('interact');
    if (!door) return false;
    const p = this.player;
    // Walking into the threshold or pressing the interact key opens a door. Grates always need the key.
    if (!use && (door.hatch || move.x * door.dx + move.y * door.dy <= 0 ||
      (p.x - door.x) * door.dx + (p.y - door.y) * door.dy < 10)) return false;
    if (door.hatch && !this.shortcut) {
      this.shortcut = true;
      this.tell({ type: 'grate', x: p.x, y: p.y });
      return false;
    }

    const { route, id } = this.room.chamber!;
    this.#fallen.set(id, this.beams.flatMap((b, i) => b.state === 'lies' ? [i] : []));
    const next = chamber(route, door.to, this.room.chamber!.world);
    const entry = next.chamber!.doors.find((d) => d.to === id)!;
    this.#pressed.clear();
    this.hook.out = null;
    this.arcane = newArcane();
    this.end('way back');
    this.end('kept');
    this.decoy = this.grudge = this.heel = p.at = null;
    this.missiles = [];
    p.burns = p.light = 0;
    p.angle = Math.atan2(door.dy, door.dx);
    [p.x, p.y] = [p.px, p.py] = [entry.inside.x, entry.inside.y];
    p.velocity = { x: 0, y: 0 };
    p.thrust = { x: 0, y: 0 };
    p.mercy = 0.8;
    this.#populate(next);
    this.tell({ type: 'travel', x: p.x, y: p.y });
    this.#descend();
    return true;
  }

  #use(): void {
    this.take('interact');
    const { link } = this;
    if (!link?.can) return;
    const p = this.player;
    if (link.opens) {
      this.shortcut = true;
      this.tell({ type: 'grate', x: p.x, y: p.y });
      return;
    }
    [p.x, p.y] = [p.px, p.py] = [link.to.x, link.to.y];
    p.velocity = { x: 0, y: 0 };
    p.thrust = { x: 0, y: 0 };
    p.mercy = 0.8;
    this.#gather(true);
    this.tell({ type: 'travel', x: p.x, y: p.y });
    this.#descend();
  }

  #descend(): void {
    const p = this.player;
    const layer = this.layer;
    if (layer <= this.depth) return;
    // Getting deeper than ever before is worth something to drink.
    this.depth = layer;
    p.flasks = Math.max(p.flasks, Math.min(this.kit.flasks, p.flasks + 1));
  }

  /** Looks again at what is around the player, once it has gone a little further. */
  #gather(now = false): void {
    const p = this.player;
    if (now || distance(p, this.#around) > 120) {
      this.#around = { x: p.x, y: p.y };
      this.walls = this.#all.filter((w) => w.x < p.x + NEAR && w.x + w.w > p.x - NEAR && w.y < p.y + NEAR && w.y + w.h > p.y - NEAR);
      this.tall = this.walls.filter((w) => !isLow(w));
      this.blocks = [...this.walls, ...this.fires];
    }
    this.awake = [];
    for (const e of this.enemies) {
      if (distance(e, p) < AWAKE) this.awake.push(e);
      else if (e.mood !== 'calm') {
        // Whoever was left behind goes back, and nobody watches.
        Object.assign(e, { noticed: false, x: e.home.x, y: e.home.y, px: e.home.x, py: e.home.y, angle: e.home.angle, mood: 'calm', act: 'free', doubt: 0, turn: false, burns: 0, via: null, under: false });
      }
    }
  }

  #stepFires(): void {
    let changed = false;
    for (const f of this.fires) {
      if (f.starts) f.starts = Math.max(0, f.starts - STEP);
      f.left -= STEP;
      if (f.left <= 0) changed = true;
    }
    if (changed) this.fires = this.fires.filter((f) => f.left > 0);
    const p = this.player;
    for (const b of this.beams) {
      if (b.state === 'lies') continue;
      if (b.state === 'hangs') {
        const near = Math.hypot(p.x - clamp(p.x, b.x, b.x + b.w), p.y - clamp(p.y, b.y, b.y + b.h)) < BEAM.near;
        if (near) b.state = 'falls';
        continue;
      }
      b.t += STEP;
      if (b.t < BEAM.falls) continue;
      b.state = 'lies';
      const under = (c: Circle): boolean => Math.hypot(c.x - clamp(c.x, b.x, b.x + b.w), c.y - clamp(c.y, b.y, b.y + b.h)) < c.radius * 0.8;
      const middle = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      if (under(p)) hurtPlayer(this, BEAM.damage, angleTo(middle, p), 60);
      for (const e of this.awake) if (under(e)) hitEnemy(this, e, { damage: BEAM.damage, angle: angleTo(middle, e), push: 60, finisher: true, behind: false });
      this.fires.push({ x: b.x, y: b.y, w: b.w, h: b.h, left: Infinity });
      this.tell({ type: 'beam', x: b.x, y: b.y, w: b.w, h: b.h });
      changed = true;
    }
    if (changed) this.blocks = [...this.walls, ...this.fires];
  }

  /** Nobody stands inside anybody else. They give way softly, by their size. */
  #makeRoom(): void {
    const all = this.awake.filter((e) => !e.under);
    const most = 420 * STEP;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) this.#part(all[i], all[j], all[j].radius ** 2 / (all[i].radius ** 2 + all[j].radius ** 2), most);
      // A dash goes through everybody.
      if (this.player.act !== 'dash' && this.player.act !== 'dead' && this.player.act !== 'vault' && !(this.player.act === 'slash' && this.player.slash.step > 80)) this.#part(this.player, all[i], ENEMY[all[i].kind].light < 0.5 ? 1 : 0.35, most);
    }
    // In the air, whatever is low is no obstacle.
    pushOut(this.player, this.player.act === 'vault' ? this.tall : this.walls);
    for (const e of this.awake) if (pushOut(e, this.walls)) this.#crash(e);
  }

  /** Somebody who was thrown runs into something. */
  #crash(e: Enemy): void {
    if (!marked(e, 'thrown') || heavy(e) || Math.hypot(e.thrust.x, e.thrust.y) < EFFECTS.wall.speed) return;
    e.marks.thrown = 0;
    e.thrust = { x: 0, y: 0 };
    stun(this, e);
    this.tell({ type: 'caught', x: e.x, y: e.y });
  }

  /** The first gives way by some part of what is needed, and the second by the rest. */
  #part(a: Player | Enemy, b: Enemy, part: number, most: number): void {
    const d = distance(a, b) || 0.01;
    const overlap = clamp(a.radius + b.radius - d, 0, most);
    if (!overlap) return;
    // Nobody shoves a crate.
    if (posing(b)) part = 1;
    else if ('kind' in a && posing(a)) part = 0;
    if ('kind' in a) this.#crash(a);
    this.#crash(b);
    const [x, y] = [((b.x - a.x || 0.01) / d) * overlap, ((b.y - a.y) / d) * overlap];
    a.x -= x * part;
    a.y -= y * part;
    b.x += x * (1 - part);
    b.y += y * (1 - part);
  }
}
