import { ENEMY, type EnemyData, type EnemyKind } from '../data/enemies.ts';
import type { Fire, Wall } from '../data/rooms.ts';
import { HIT_STOP, SQUARE, STEP, type Attack, type BossNumbers } from '../tuning.ts';
import { AIMS_UNTIL, face, hitEnemy, reaches, type Enemy } from './enemies.ts';
import { angleTo, approach, clamp, clear, distance, rad, turnTo, type Rect, type Vec } from './geometry.ts';
import { stun } from './combat.ts';
import { hurtPlayer } from './player.ts';
import { spill } from './tricks.ts';
import type { World } from './world.ts';

/** Something that flies or runs over the ground until it hits. */
export interface Missile extends Vec {
  kind: 'bench' | 'ember' | 'shot' | 'flask';
  /** Who let go of it. */
  from: Enemy;
  low: boolean;
  px: number;
  py: number;
  angle: number;
  speed: number;
  radius: number;
  damage: number;
  push: number;
  landed: boolean;
  /** Was deflected, and flies at whoever it came from. */
  back?: boolean;
  /** How far it has come since it last left some fire. */
  since: number;
  /** Where it comes down, and how far that is. Until then it is above everybody. */
  to?: Vec & { far: number };
}

export interface Pillar { wall: Wall; cracks: number }

/** Somebody lets go of whatever their attack throws. Several of them spread out evenly. */
export function shoot(w: World, e: Enemy, a: Attack): void {
  const { what, speed, count = 1, spread = 0 } = a.shoots!;
  for (let i = 0; i < count; i++) {
    const angle = e.angle + rad(spread) * (i - (count - 1) / 2);
    const [x, y] = [e.x + Math.cos(angle) * (e.radius + 14), e.y + Math.sin(angle) * (e.radius + 14)];
    const m: Missile = { kind: what, from: e, low: !!a.low, x, y, px: x, py: y, angle, speed, radius: what === 'shot' ? 7 : 16, damage: a.damage, push: a.push, landed: false, since: 0 };
    if (what === 'flask' && e.spot) Object.assign(m, { angle: angleTo(m, e.spot), to: { ...e.spot, far: distance(m, e.spot) } });
    w.missiles.push(m);
  }
}

/** Somebody with a hall of his own: how he wakes, what he does next, and what happens to that hall. */
export class Boss {
  readonly enemy: Enemy;
  readonly hall: Rect;
  readonly data: EnemyData;
  readonly numbers: BossNumbers;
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

  constructor(w: World, hall: Rect, kind: EnemyKind, again: boolean) {
    this.hall = hall;
    this.data = ENEMY[kind];
    this.numbers = this.data.boss!;
    this.#rises = again ? this.numbers.risesAgain : this.numbers.rises;
    // He has his back to the door.
    const seat = w.room.seat ?? { x: hall.x + hall.w - SQUARE * 4.5, y: hall.y + hall.h / 2 };
    const door = w.room.chamber?.doors[0];
    this.enemy = w.add(kind, seat.x, seat.y, door ? Math.atan2(-door.dy, -door.dx) : 0);
    this.enemy.mood = 'calm';
    this.pillars = w.room.walls
      .filter((b) => b.looks === 'bricks' && b.x > hall.x && b.y > hall.y && b.x + b.w < hall.x + hall.w && b.y + b.h < hall.y + hall.h)
      .map((wall) => ({ wall, cracks: 0 }));
  }

  #attack(name: string): Attack {
    return this.data.attacks.find((a) => a.name === name)!;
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
      if (p.act === 'dead' || p.x < x || p.x > x + wide || p.y < y || p.y > y + h) return;
      // Whoever only looks in can still turn around.
      const { gate } = w.room;
      if (gate && Math.hypot(p.x - clamp(p.x, gate.x, gate.x + gate.w), p.y - clamp(p.y, gate.y, gate.y + gate.h)) < SQUARE * 1.5) return;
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
      if (this.t - STEP < this.numbers.turns * 0.4 && this.t >= this.numbers.turns * 0.4) this.#collapse(w);
      if (this.t < this.numbers.turns) return;
      e.rest = 0.4;
      this.#go('fights');
    } else this.#fight(w);
    if (this.phase === 2 && this.numbers.burns) this.#creep(w);
    e.x += e.velocity.x * STEP;
    e.y += e.velocity.y * STEP;
  }

  #go(stage: Boss['stage']): void {
    this.stage = stage;
    this.t = 0;
  }

  #fight(w: World): void {
    const e = this.enemy;
    const p = w.prey;
    if (this.phase === 1 && e.health <= this.data.health * this.numbers.turnsAt && e.act !== 'attack') {
      this.phase = 2;
      e.act = 'free';
      this.#go('turns');
      w.tell({ type: 'turn', x: e.x, y: e.y });
      return;
    }
    if (e.act === 'attack') return this.#strike(w);
    if (e.act === 'flinch') {
      approach(e.velocity, 0, 0, 2500 * STEP);
      if (e.t >= e.flinch) e.act = 'free';
      return;
    }
    const d = distance(e, p);
    e.hugged = d < e.radius + p.radius + 30 ? e.hugged + STEP : Math.max(0, e.hugged - STEP);
    this.#away = d > this.numbers.far ? this.#away + STEP : Math.max(0, this.#away - 2 * STEP);
    face(e, angleTo(e, p));
    const speed = d > 95 && w.player.act !== 'dead' ? this.data.speed * (this.phase === 2 ? 1.12 : 1) : 0;
    approach(e.velocity, Math.cos(e.angle) * speed, Math.sin(e.angle) * speed, 700 * STEP);
    if (e.rest || w.player.act === 'dead') return;
    const next = this.#choose(w, d);
    if (next && Math.abs(turnTo(e.angle, angleTo(e, p))) < (next.hugged ? 9 : 0.5)) this.#begin(w, next);
  }

  /** Every attack answers something that the player does, and none comes three times in a row. */
  #choose(w: World, d: number): Attack | null {
    const e = this.enemy;
    const shakesOff = this.data.attacks.find((a) => a.hugged);
    if (shakesOff && e.hugged >= shakesOff.hugged!) return shakesOff;
    const { waits, near: close, afar } = this.numbers;
    if (this.#away >= waits) {
      this.#away = 0;
      // Whoever hides behind something can only be run down. The first one comes most often.
      const all = afar[this.phase - 1].map((name) => this.#attack(name)).filter((a) => a.charges || clear(e, w.player, w.walls));
      if (all.length < 2) return all[0] ?? null;
      const roll = w.random();
      return roll < 0.65 ? all[0] : all[1 + Math.floor(((roll - 0.65) / 0.35) * (all.length - 1))];
    }
    const near = close[this.phase - 1].filter((name) => d <= this.#attack(name).to);
    const fresh = near.filter((name) => !this.#before.every((b) => b === name) || this.#before.length < 2);
    if (!fresh.length) return null;
    return this.#attack(fresh[Math.floor(w.random() * fresh.length)]);
  }

  #begin(w: World, a: Attack): void {
    const e = this.enemy;
    if (!this.data.attacks.some((b) => b.next === a.name)) this.#before = [...this.#before.slice(-1), a.name];
    Object.assign(e, { act: 'attack', attack: a, part: 'windup', t: 0, landed: false, hugged: 0 });
    e.velocity = { x: 0, y: 0 };
    w.tell({ type: 'tell', kind: e.kind, attack: a.name, time: a.windup, x: e.x, y: e.y });
  }

  #strike(w: World): void {
    const e = this.enemy;
    const p = w.player;
    const a = e.attack;
    e.velocity = { x: 0, y: 0 };
    const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
    if (e.part === 'windup') {
      if (e.t < a.windup * AIMS_UNTIL) face(e, angleTo(e, w.prey), 0.8);
      // What is shown on the ground ends where he will.
      if (a.charges) e.attack = { ...a, leap: this.#free(w, e.angle) };
      if (e.t < a.windup) return;
      e.part = 'active';
      e.t = 0;
      w.tell({ type: 'strike', kind: e.kind, attack: a.name, time: a.active, x: e.x, y: e.y });
      if (a.shoots) shoot(w, e, a);
      if (a.quenches && 'ahead' in a.shape) this.#blow(w, { x: e.x + cos * a.shape.ahead, y: e.y + sin * a.shape.ahead });
    } else if (e.part === 'active') {
      if (a.charges) return this.#charge(w, a);
      if (!a.shoots) {
        if (a.leap) e.velocity = { x: (cos * a.leap) / a.active, y: (sin * a.leap) / a.active };
        if (!e.landed && reaches(e, a, p) && clear(e, p, w.walls)) e.landed = hurtPlayer(w, a.damage, angleTo(e, p), a.push, e, a);
        if (e.act !== 'attack') return;
      }
      if (e.t < a.active) return;
      if (a.next) return this.#begin(w, this.#attack(a.next));
      this.#recover(w, a.recovery);
    } else if (e.t >= a.recovery) e.act = 'free';
  }

  #recover(w: World, recovery: number): void {
    const e = this.enemy;
    e.part = 'recovery';
    e.t = 0;
    const [least, most] = this.data.rest;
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
    e.velocity = { x: Math.cos(e.angle) * a.charges!, y: Math.sin(e.angle) * a.charges! };
    if (!e.landed && distance(e, p) < e.radius + p.radius + 4) e.landed = hurtPlayer(w, a.damage, angleTo(e, p), a.push, e, a);
    if (e.act !== 'attack') return;
    const nose = { x: e.x + Math.cos(e.angle) * 14, y: e.y + Math.sin(e.angle) * 14, radius: e.radius };
    const hits = (b: Rect): boolean => Math.hypot(nose.x - clamp(nose.x, b.x, b.x + b.w), nose.y - clamp(nose.y, b.y, b.y + b.h)) < nose.radius;
    const pillar = this.pillars.find((q) => hits(q.wall));
    if (pillar) {
      pillar.cracks++;
      Object.assign(e, { act: 'flinch', flinch: this.numbers.dazed, t: 0 });
      e.velocity = { x: 0, y: 0 };
      e.rest = this.numbers.dazed;
      const { wall } = pillar;
      w.stop(HIT_STOP.heavyKill);
      w.tell({ type: 'crack', x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, gone: pillar.cracks >= this.numbers.cracks });
      if (pillar.cracks >= this.numbers.cracks) this.#breakDown(w, [pillar]);
    } else if (w.walls.some(hits)) {
      w.tell({ type: 'crack', x: nose.x + Math.cos(e.angle) * e.radius, y: nose.y + Math.sin(e.angle) * e.radius, gone: false });
      this.#recover(w, a.recovery);
    } else if (e.t >= a.active) this.#recover(w, a.recovery);
  }

  #breakDown(w: World, gone: Pillar[]): void {
    this.pillars = this.pillars.filter((q) => !gone.includes(q));
    w.remove(gone.map((q) => q.wall));
  }

  /** The roof comes down, and the second half begins: help comes, the hall burns, or both. */
  #collapse(w: World): void {
    for (const { wall } of this.pillars) w.tell({ type: 'crack', x: wall.x + wall.w / 2, y: wall.y + wall.h / 2, gone: true });
    this.#breakDown(w, this.pillars);
    w.tell({ type: 'collapse', x: this.enemy.x, y: this.enemy.y });
    const { x, y, w: wide, h } = this.hall;
    // Whoever comes to help gets up from the four corners.
    (this.numbers.calls ?? []).forEach((kind, i) => {
      const helper = w.add(kind as EnemyKind, i % 2 ? x + wide - SQUARE * 1.5 : x + SQUARE * 1.5, i % 4 < 2 ? y + SQUARE * 1.5 : y + h - SQUARE * 1.5);
      Object.assign(helper, { mood: 'hunting', noticed: true, known: { x: w.player.x, y: w.player.y }, rest: 1 + i * 0.3 });
    });
    if (!this.numbers.burns) return;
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
    if (this.stage !== 'fights' || this.#creeps < this.numbers.creeps) return;
    this.#creeps = 0;
    const { x, y, w: wide, h } = this.hall;
    const burns = new Set(w.fires.filter((f) => f.left === Infinity && f.x >= x && f.x < x + wide && f.y >= y && f.y < y + h).map((f) => `${f.x} ${f.y}`));
    if (burns.size >= (1 - this.numbers.free) * (wide / SQUARE) * (h / SQUARE)) return;
    const next: Vec[] = [];
    for (let sy = y; sy < y + h; sy += SQUARE) {
      for (let sx = x; sx < x + wide; sx += SQUARE) {
        if (burns.has(`${sx} ${sy}`) || this.#blown.some((b) => distance(b, { x: sx + SQUARE / 2, y: sy + SQUARE / 2 }) < this.numbers.blows)) continue;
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
    this.#light(w, one.x, one.y, this.numbers.warns);
  }

  #blow(w: World, at: Vec): void {
    if (this.phase === 1) return;
    this.#blown.push({ ...at, left: this.numbers.stays });
    w.fires = w.fires.filter((f) => distance(at, { x: f.x + f.w / 2, y: f.y + f.h / 2 }) >= this.numbers.blows);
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
    if (m.to) {
      if (m.since < m.to.far) return true;
      spill(w, m.to);
      return false;
    }
    if (m.back) {
      const e = w.awake.find((o) => w.enemies.includes(o) && !o.under && distance(o, m) < m.radius + o.radius);
      if (!e) return !w.walls.some((b) => m.x > b.x && m.x < b.x + b.w && m.y > b.y && m.y < b.y + b.h) || broken(w, m);
      if (!hitEnemy(w, e, { damage: m.damage, angle: m.angle, push: m.push, finisher: true, behind: false })) stun(w, e);
      return broken(w, m);
    }
    if (!m.landed && distance(m, p) < m.radius + p.radius) {
      m.landed = hurtPlayer(w, m.damage, m.angle, m.push, m, { low: m.low });
      if (m.back) return true;
      if (m.landed && m.kind !== 'ember' && p.act !== 'dash') return broken(w, m);
    }
    // Whatever is thrown by hand goes over tables and fences.
    const stands = (m.kind === 'shot' ? w.tall : w.walls).some((b) => m.x > b.x - 8 && m.x < b.x + b.w + 8 && m.y > b.y - 8 && m.y < b.y + b.h + 8);
    return stands ? broken(w, m) : true;
  });
}

function broken(w: World, m: Missile): false {
  if (m.kind !== 'ember') w.tell({ type: 'splinter', x: m.x, y: m.y, angle: m.angle });
  return false;
}
