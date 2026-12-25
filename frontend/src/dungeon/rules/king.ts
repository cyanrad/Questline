import { ENEMY } from '../data/enemies.ts';
import type { Fire, Wall } from '../data/rooms.ts';
import { HIT_STOP, KING, SQUARE, STEP, type Attack } from '../tuning.ts';
import { AIMS_UNTIL, face, hitEnemy, reaches, type Enemy } from './enemies.ts';
import { angleTo, approach, clamp, clear, distance, turnTo, type Rect, type Vec } from './geometry.ts';
import { stun } from './combat.ts';
import { hurtPlayer } from './player.ts';
import type { World } from './world.ts';

/** Something that flies or runs over the ground until it hits. */
export interface Missile extends Vec {
  kind: 'bench' | 'ember';
  px: number;
  py: number;
  angle: number;
  speed: number;
  radius: number;
  damage: number;
  push: number;
  landed: boolean;
  /** Was deflected, and flies at him now. */
  back?: boolean;
  /** How far it has come since it last left some fire. */
  since: number;
}

export interface Pillar { wall: Wall; cracks: number }

const attack = (name: string): Attack => ENEMY.king.attacks.find((a) => a.name === name)!;

/** The Ogre King: how he wakes, what he does next, and what happens to his hall. */
export class King {
  readonly enemy: Enemy;
  readonly hall: Rect;
  stage: 'sits' | 'rises' | 'fights' | 'turns' = 'sits';
  /** Seconds in this stage. */
  t = 0;
  phase: 1 | 2 = 1;
  pillars: Pillar[];
  #rises: number;
  #away = 0;
  #before: string[] = [];
  #creeps = 0;
  /** Where his slams have blown the fire out, and for how much longer it stays out. */
  #blown: (Vec & { left: number })[] = [];

  constructor(w: World, hall: Rect, again: boolean) {
    this.hall = hall;
    this.#rises = again ? KING.risesAgain : KING.rises;
    this.enemy = w.add('king', hall.x + hall.w - SQUARE * 4.5, hall.y + hall.h / 2, 0);
    this.enemy.mood = 'calm';
    this.pillars = w.room.walls
      .filter((b) => b.looks === 'bricks' && b.x > hall.x && b.y > hall.y && b.x + b.w < hall.x + hall.w && b.y + b.h < hall.y + hall.h)
      .map((wall) => ({ wall, cracks: 0 }));
  }

  /** Whether anything can hurt him. */
  get open(): boolean {
    return this.stage === 'fights';
  }

  /** How far he has risen, from 0 to 1. */
  get risen(): number {
    return this.stage === 'sits' ? 0 : this.stage === 'rises' ? this.t / this.#rises : 1;
  }

  step(w: World): void {
    const e = this.enemy;
    const p = w.player;
    this.t += STEP;
    e.t += STEP;
    e.rest = Math.max(0, e.rest - STEP);
    if (this.stage === 'sits') {
      const { x, y, w: wide, h } = this.hall;
      if (p.act === 'dead' || p.x < x + SQUARE * 1.5 || p.x > x + wide || p.y < y || p.y > y + h) return;
      this.#go('rises');
      w.shut();
    } else if (this.stage === 'rises') {
      // He finishes eating before he turns around.
      if (this.risen > 0.55) face(e, angleTo(e, p));
      if (this.t < this.#rises) return;
      e.mood = 'hunting';
      e.noticed = true;
      e.rest = 0.5;
      this.#go('fights');
    } else if (this.stage === 'turns') {
      approach(e.velocity, 0, 0, 900 * STEP);
      face(e, angleTo(e, p));
      if (this.t - STEP < KING.turns * 0.4 && this.t >= KING.turns * 0.4) this.#collapse(w);
      if (this.t < KING.turns) return;
      e.rest = 0.4;
      this.#go('fights');
    } else this.#fight(w);
    if (this.phase === 2) this.#creep(w);
    e.x += e.velocity.x * STEP;
    e.y += e.velocity.y * STEP;
  }

  #go(stage: King['stage']): void {
    this.stage = stage;
    this.t = 0;
  }

  #fight(w: World): void {
    const e = this.enemy;
    const p = w.prey;
    if (this.phase === 1 && e.health <= ENEMY.king.health * KING.turnsAt && e.act !== 'attack') {
      this.phase = 2;
      e.act = 'free';
      this.#go('turns');
      w.tell({ type: 'turn', x: e.x, y: e.y });
      return;
    }
    if (e.act === 'attack') return this.#attack(w);
    if (e.act === 'flinch') {
      approach(e.velocity, 0, 0, 2500 * STEP);
      if (e.t >= e.flinch) e.act = 'free';
      return;
    }
    const d = distance(e, p);
    e.hugged = d < e.radius + p.radius + 30 ? e.hugged + STEP : Math.max(0, e.hugged - STEP);
    this.#away = d > KING.far ? this.#away + STEP : Math.max(0, this.#away - 2 * STEP);
    face(e, angleTo(e, p));
    const speed = d > 95 && w.player.act !== 'dead' ? ENEMY.king.speed * (this.phase === 2 ? 1.12 : 1) : 0;
    approach(e.velocity, Math.cos(e.angle) * speed, Math.sin(e.angle) * speed, 700 * STEP);
    if (e.rest || w.player.act === 'dead') return;
    const next = this.#choose(w, d);
    if (next && Math.abs(turnTo(e.angle, angleTo(e, p))) < (next.hugged ? 9 : 0.5)) this.#begin(w, next);
  }

  /** Every attack answers something that the player does, and none comes three times in a row. */
  #choose(w: World, d: number): Attack | null {
    const e = this.enemy;
    const stomp = attack('stomp');
    if (e.hugged >= stomp.hugged!) return stomp;
    const seen = clear(e, w.player, w.walls);
    if (this.#away >= KING.waits) {
      this.#away = 0;
      if (this.phase === 2) return seen ? attack('rake') : null;
      return !seen || w.random() < 0.65 ? attack('charge') : attack('bench');
    }
    const near = (this.phase === 1 ? ['sweep', 'slam'] : ['sweep', 'slam', 'left']).filter((name) => d <= attack(name).to);
    const fresh = near.filter((name) => !this.#before.every((b) => b === name) || this.#before.length < 2);
    if (!fresh.length) return null;
    return attack(fresh[Math.floor(w.random() * fresh.length)]);
  }

  #begin(w: World, a: Attack): void {
    const e = this.enemy;
    if (!a.name.includes('right') && !a.name.includes('late')) this.#before = [...this.#before.slice(-1), a.name];
    Object.assign(e, { act: 'attack', attack: a, part: 'windup', t: 0, landed: false, hugged: 0 });
    e.velocity = { x: 0, y: 0 };
    w.tell({ type: 'tell', kind: 'king', attack: a.name, time: a.windup, x: e.x, y: e.y });
  }

  #attack(w: World): void {
    const e = this.enemy;
    const p = w.player;
    const a = e.attack;
    e.velocity = { x: 0, y: 0 };
    const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
    if (e.part === 'windup') {
      if (e.t < a.windup * AIMS_UNTIL) face(e, angleTo(e, w.prey), 0.8);
      // What is shown on the ground ends where he will.
      if (a.name === 'charge') e.attack = { ...a, leap: this.#free(w, e.angle) };
      if (e.t < a.windup) return;
      e.part = 'active';
      e.t = 0;
      w.tell({ type: 'strike', kind: 'king', attack: a.name, time: a.active, x: e.x, y: e.y });
      if (a.name === 'bench' || a.name === 'rake') {
        const kind = a.name === 'bench' ? 'bench' : 'ember';
        const [x, y] = [e.x + cos * (e.radius + 14), e.y + sin * (e.radius + 14)];
        w.missiles.push({ kind, x, y, px: x, py: y, angle: e.angle, speed: KING[kind], radius: 16, damage: a.damage, push: a.push, landed: false, since: 0 });
      }
      if (a.name.includes('slam')) this.#blow(w, { x: e.x + cos * 104, y: e.y + sin * 104 });
    } else if (e.part === 'active') {
      if (a.name === 'charge') return this.#charge(w, a);
      if (a.name !== 'bench' && a.name !== 'rake') {
        if (a.leap) e.velocity = { x: (cos * a.leap) / a.active, y: (sin * a.leap) / a.active };
        if (!e.landed && reaches(e, a, p) && clear(e, p, w.walls)) e.landed = hurtPlayer(w, a.damage, angleTo(e, p), a.push, e, a);
        if (e.act !== 'attack') return;
      }
      if (e.t < a.active) return;
      if (a.next) return this.#begin(w, attack(a.next));
      this.#recover(w, a.recovery);
    } else if (e.t >= a.recovery) e.act = 'free';
  }

  #recover(w: World, recovery: number): void {
    const e = this.enemy;
    e.part = 'recovery';
    e.t = 0;
    const [least, most] = ENEMY.king.rest;
    e.rest = recovery + (least + w.random() * (most - least)) * (this.phase === 2 ? 0.7 : 1);
  }

  /** How far he can run in some direction. */
  #free(w: World, angle: number): number {
    const e = this.enemy;
    let far = 0;
    while (far < 1600 && clear(e, { x: e.x + Math.cos(angle) * (far + 30), y: e.y + Math.sin(angle) * (far + 30) }, w.walls, e.radius * 0.8)) far += 30;
    return Math.max(80, far);
  }

  #charge(w: World, a: Attack): void {
    const e = this.enemy;
    const p = w.player;
    e.velocity = { x: Math.cos(e.angle) * KING.charge, y: Math.sin(e.angle) * KING.charge };
    if (!e.landed && distance(e, p) < e.radius + p.radius + 4) e.landed = hurtPlayer(w, a.damage, angleTo(e, p), a.push, e, a);
    if (e.act !== 'attack') return;
    const nose = { x: e.x + Math.cos(e.angle) * 14, y: e.y + Math.sin(e.angle) * 14, radius: e.radius };
    const hits = (b: Rect): boolean => Math.hypot(nose.x - clamp(nose.x, b.x, b.x + b.w), nose.y - clamp(nose.y, b.y, b.y + b.h)) < nose.radius;
    const pillar = this.pillars.find((q) => hits(q.wall));
    if (pillar) {
      pillar.cracks++;
      Object.assign(e, { act: 'flinch', flinch: KING.dazed, t: 0 });
      e.velocity = { x: 0, y: 0 };
      e.rest = KING.dazed;
      const { wall } = pillar;
      w.stop(HIT_STOP.heavyKill);
      w.tell({ type: 'crack', x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, gone: pillar.cracks >= KING.cracks });
      if (pillar.cracks >= KING.cracks) this.#breakDown(w, [pillar]);
    } else if (w.walls.some(hits)) {
      w.tell({ type: 'crack', x: nose.x + Math.cos(e.angle) * e.radius, y: nose.y + Math.sin(e.angle) * e.radius, gone: false });
      this.#recover(w, a.recovery);
    } else if (e.t >= a.active) this.#recover(w, a.recovery);
  }

  #breakDown(w: World, gone: Pillar[]): void {
    this.pillars = this.pillars.filter((q) => !gone.includes(q));
    w.remove(gone.map((q) => q.wall));
  }

  /** The roof comes down, and the edge of the hall begins to burn. */
  #collapse(w: World): void {
    for (const { wall } of this.pillars) w.tell({ type: 'crack', x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, gone: true });
    this.#breakDown(w, this.pillars);
    w.tell({ type: 'collapse', x: this.enemy.x, y: this.enemy.y });
    const { x, y, w: wide, h } = this.hall;
    for (let sy = y; sy < y + h; sy += SQUARE) {
      for (let sx = x; sx < x + wide; sx += SQUARE) {
        if (sx > x && sy > y && sx + SQUARE < x + wide && sy + SQUARE < y + h) continue;
        this.#light(w, sx, sy, 0.6 + w.random() * 2);
      }
    }
  }

  #light(w: World, x: number, y: number, starts: number): void {
    w.fires.push({ x, y, w: SQUARE, h: SQUARE, left: Infinity, starts });
  }

  /** The fire comes closer square by square, from where it already burns. */
  #creep(w: World): void {
    for (const b of this.#blown) b.left -= STEP;
    this.#blown = this.#blown.filter((b) => b.left > 0);
    this.#creeps += STEP;
    if (this.stage !== 'fights' || this.#creeps < KING.creeps) return;
    this.#creeps = 0;
    const { x, y, w: wide, h } = this.hall;
    const burns = new Set(w.fires.filter((f) => f.left === Infinity && f.x >= x && f.x < x + wide && f.y >= y && f.y < y + h).map((f) => `${f.x} ${f.y}`));
    if (burns.size >= (1 - KING.free) * (wide / SQUARE) * (h / SQUARE)) return;
    const next: Vec[] = [];
    for (let sy = y; sy < y + h; sy += SQUARE) {
      for (let sx = x; sx < x + wide; sx += SQUARE) {
        if (burns.has(`${sx} ${sy}`) || this.#blown.some((b) => distance(b, { x: sx + SQUARE / 2, y: sy + SQUARE / 2 }) < KING.blows)) continue;
        const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => {
          const [nx, ny] = [sx + dx * SQUARE, sy + dy * SQUARE];
          return burns.has(`${nx} ${ny}`) || nx < x || ny < y || nx >= x + wide || ny >= y + h;
        }).length;
        // Corners fill up first, so that the edge stays smooth and nobody gets caught in a pocket.
        for (let i = 0; i < beside * beside; i++) next.push({ x: sx, y: sy });
      }
    }
    if (!next.length) return;
    const one = next[Math.floor(w.random() * next.length)];
    this.#light(w, one.x, one.y, KING.warns);
  }

  #blow(w: World, at: Vec): void {
    if (this.phase === 1) return;
    this.#blown.push({ ...at, left: KING.stays });
    w.fires = w.fires.filter((f) => distance(at, { x: f.x + f.w / 2, y: f.y + f.h / 2 }) >= KING.blows);
  }
}

/** Moves what flies. A bench breaks on walls, and embers leave a burning line. */
export function stepMissiles(w: World): void {
  const p = w.player;
  w.missiles = w.missiles.filter((m) => {
    [m.px, m.py] = [m.x, m.y];
    m.x += Math.cos(m.angle) * m.speed * STEP;
    m.y += Math.sin(m.angle) * m.speed * STEP;
    m.since += m.speed * STEP;
    if (m.kind === 'ember' && m.since > 34) {
      m.since = 0;
      const fire: Fire = { x: m.x - 20, y: m.y - 20, w: 40, h: 40, left: 4.5 };
      w.fires.push(fire);
    }
    if (m.back) {
      const e = w.awake.find((o) => w.enemies.includes(o) && distance(o, m) < m.radius + o.radius);
      if (!e) return !w.walls.some((b) => m.x > b.x && m.x < b.x + b.w && m.y > b.y && m.y < b.y + b.h) || broken(w, m);
      if (!hitEnemy(w, e, { damage: m.damage, angle: m.angle, push: m.push, finisher: true, behind: false })) stun(w, e);
      return broken(w, m);
    }
    if (!m.landed && distance(m, p) < m.radius + p.radius) {
      m.landed = hurtPlayer(w, m.damage, m.angle, m.push, m, { low: m.kind === 'ember' });
      if (m.back) return true;
      if (m.landed && m.kind === 'bench' && p.act !== 'dash') return broken(w, m);
    }
    const stands = w.walls.some((b) => m.x > b.x - 8 && m.x < b.x + b.w + 8 && m.y > b.y - 8 && m.y < b.y + b.h + 8);
    return stands ? broken(w, m) : true;
  });
}

function broken(w: World, m: Missile): false {
  if (m.kind === 'bench') w.tell({ type: 'splinter', x: m.x, y: m.y, angle: m.angle });
  return false;
}
