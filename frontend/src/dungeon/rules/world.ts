import { STARTING_GEAR, type Gear } from '../data/items.ts';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import type { Room } from '../data/rooms.ts';
import { BUFFER, STEP } from '../tuning.ts';
import { newEnemy, stepEnemies, type Enemy } from './enemies.ts';
import { clamp, dice, distance, pushOut, rad, type Vec } from './geometry.ts';
import { newPlayer, stepPlayer, uninterruptible, type Player } from './player.ts';

export type Action = 'slash' | 'dash';

/** What is held down. Single presses go through World.press. */
export interface Controls {
  move: Vec;
  /** Where the pointer is in the room. */
  aim: Vec;
  run: boolean;
  sneak: boolean;
}

/** Whatever can be seen or heard. The rules only tell what happened, and don't know how it looks. */
export type Happening =
  | { type: 'swing'; combo: number; x: number; y: number }
  | { type: 'dash' | 'dodge' | 'dead'; x: number; y: number }
  | { type: 'hit' | 'die'; id: number; kind: EnemyKind; x: number; y: number; angle: number; finisher: boolean; behind: boolean }
  | { type: 'hurt'; x: number; y: number; angle: number; damage: number }
  | { type: 'tell' | 'strike'; kind: EnemyKind; attack: string; time: number; x: number; y: number }
  | { type: 'suspect' | 'notice'; id: number; kind: EnemyKind; x: number; y: number };

/**
 * One room and everything in it. It knows nothing about the screen, and the same presses at the same steps always
 * give the same fight.
 */
export class World {
  readonly room: Room;
  readonly gear: Gear;
  readonly random: () => number;
  player: Player;
  enemies: Enemy[] = [];
  happenings: Happening[] = [];
  /** Seconds since the start, without those that stood still. */
  time = 0;
  /** Everything stands still for this long, which gives a hit its weight. */
  stopped = 0;
  /** When the last attack of an enemy started. */
  lastAttack = -1;
  /** For testing: nothing hurts. */
  safe = false;
  #pressed = new Map<Action, number>();
  #ids = 0;

  constructor(room: Room, seed = 1, gear = STARTING_GEAR) {
    this.room = room;
    this.gear = gear;
    this.random = dice(seed);
    this.player = newPlayer(room.start, gear.armor.health);
    for (const e of room.enemies) this.add(e.kind, e.x, e.y, rad(e.facing));
  }

  add(kind: EnemyKind, x: number, y: number, facing = 0): Enemy {
    const enemy = newEnemy(++this.#ids, kind, x, y, facing, this.random);
    pushOut(enemy, this.room.walls);
    this.enemies.push(enemy);
    return enemy;
  }

  press(action: Action): void {
    this.#pressed.set(action, BUFFER);
  }

  /** Whether something was pressed a moment ago. Asking uses the press up. */
  take(action: Action): boolean {
    return this.#pressed.delete(action);
  }

  wants = (action: Action): boolean => this.#pressed.has(action);

  tell(happening: Happening): void {
    this.happenings.push(happening);
  }

  stop(seconds: number): void {
    this.stopped = Math.max(this.stopped, seconds);
  }

  step(controls: Controls): void {
    for (const it of [this.player, ...this.enemies]) [it.px, it.py] = [it.x, it.y];
    // Presses don't grow old while everything stands still, so none is lost to a hit.
    if (this.stopped > 0) {
      this.stopped -= STEP;
      return;
    }
    this.time += STEP;
    stepPlayer(this, controls);
    stepEnemies(this);
    this.#makeRoom();
    for (const [action, left] of this.#pressed) {
      // A dash pressed in the middle of a swing waits for its end, however long that is.
      if (action === 'dash' && uninterruptible(this.player)) continue;
      if (left <= STEP) this.#pressed.delete(action);
      else this.#pressed.set(action, left - STEP);
    }
  }

  /** Nobody stands inside anybody else. They give way softly, by their size. */
  #makeRoom(): void {
    const all = this.enemies;
    const most = 420 * STEP;
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) this.#part(all[i], all[j], all[j].radius ** 2 / (all[i].radius ** 2 + all[j].radius ** 2), most);
      // A dash goes through everybody.
      if (this.player.act !== 'dash' && this.player.act !== 'dead') this.#part(this.player, all[i], ENEMY[all[i].kind].light < 0.5 ? 1 : 0.35, most);
    }
    pushOut(this.player, this.room.walls);
    for (const e of all) pushOut(e, this.room.walls);
  }

  /** The first gives way by some part of what is needed, and the second by the rest. */
  #part(a: Player | Enemy, b: Enemy, part: number, most: number): void {
    const d = distance(a, b) || 0.01;
    const overlap = clamp(a.radius + b.radius - d, 0, most);
    if (!overlap) return;
    const [x, y] = [((b.x - a.x || 0.01) / d) * overlap, ((b.y - a.y) / d) * overlap];
    a.x -= x * part;
    a.y -= y * part;
    b.x += x * (1 - part);
    b.y += y * (1 - part);
  }
}
