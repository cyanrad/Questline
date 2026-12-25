import { Container, Sprite, Texture } from 'pixi.js';
import { ENEMY, type EnemyData, type EnemyKind } from '../data/enemies.ts';
import type { Enemy } from '../rules/enemies.ts';
import { rad } from '../rules/geometry.ts';
import { swept, type Player } from '../rules/player.ts';
import { COMBO, DASH, PLAYER, SLASH } from '../tuning.ts';
import * as paint from './textures.ts';

const ease = (t: number): number => 1 - (1 - Math.min(Math.max(t, 0), 1)) ** 3;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const cache = new Map<string, Texture>();
/** Everything of one kind shares its picture. */
export function once(name: string, make: () => Texture): Texture {
  let t = cache.get(name);
  if (!t) cache.set(name, (t = make()));
  return t;
}
export function forgetTextures(): void {
  for (const t of cache.values()) t.destroy(true);
  cache.clear();
}

/** A glowing dot with a line of light for a weapon. */
class Actor {
  readonly view = new Container();
  /** Stretches without the glow. */
  protected body = new Container();
  protected lit = 1;
  #core: Sprite;
  #glow: Sprite;
  /** Where it is so bright that it has no color anymore. */
  #heart: Sprite;
  #weapon: Sprite;
  #long: number;
  #thick: number;
  #radius: number;
  #color: number;
  #flash = 0;

  constructor(radius: number, color: number, long: number, thick: number) {
    [this.#radius, this.#color, this.#long, this.#thick] = [radius, color, long, thick];
    this.#glow = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5, tint: color, blendMode: 'add' });
    this.#weapon = new Sprite({ texture: Texture.WHITE, anchor: { x: 0, y: 0.5 }, tint: color });
    this.#core = new Sprite({ texture: once('dot', paint.dot), anchor: 0.5, tint: color });
    this.#core.setSize(radius * 2);
    this.#heart = new Sprite({ texture: once('glow', paint.glow), anchor: 0.5 });
    this.#heart.setSize(radius * 2);
    this.body.addChild(this.#weapon, this.#core, this.#heart);
    this.view.addChild(this.#glow, this.body);
  }

  flash(): void {
    this.#flash = 1;
  }

  /** `strong` is how brightly it shines, where 1 is normal. */
  protected shine(dt: number, strong = 1): void {
    this.#flash = Math.max(0, this.#flash - dt * 8);
    this.#core.tint = this.#weapon.tint = this.#flash > 0.35 ? 0xffffff : this.#color;
    this.#glow.setSize(this.#radius * (7 + 3 * this.#flash + (strong - 1) * 2.5));
    this.#glow.alpha = Math.min(1, (0.72 + 0.4 * this.#flash) * strong) * this.lit;
    this.#heart.alpha = 0.6 * Math.min(1, strong);
    this.body.alpha = this.lit;
  }

  /** Holds the weapon in some direction, some way from the middle. */
  protected hold(angle: number, hand: number, size = 1): void {
    const turn = angle - this.body.rotation;
    this.#weapon.rotation = turn;
    this.#weapon.position.set(Math.cos(turn) * hand, Math.sin(turn) * hand);
    this.#weapon.setSize(this.#long * size, this.#thick * size);
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}

const SWORD = 44;

export class Warrior extends Actor {
  /** Where the blade points, relative to where the player looks. */
  #blade = 0.9;
  #hand = PLAYER.radius;

  constructor() {
    super(PLAYER.radius, 0xf4f4f5, SWORD, 2);
  }

  update(p: Player, x: number, y: number, dt: number): void {
    this.view.position.set(x, y);
    const s = COMBO[p.combo];
    const half = rad(s.arc) / 2;
    const rest = PLAYER.radius * 0.8;
    let [to, hand, quick] = [0.95, rest, 16];
    if (p.act === 'slash') {
      const tip = s.reach - SWORD;
      if (p.part === 'windup') [to, hand, quick] = [-p.side * (half + 0.45), rest, 45];
      else if (p.part === 'active') [to, hand, quick] = [p.side * (-half + 2 * half * swept(p)), tip, Infinity];
      else if (p.t < s.recovery * SLASH.chain) [to, hand, quick] = [p.side * (half + 0.2), tip * 0.8, 18];
    } else if (p.act === 'dash') [to, hand] = [2.6, rest];
    this.#blade = mix(this.#blade, to, 1 - Math.exp(-dt * quick));
    this.#hand = mix(this.#hand, hand, 1 - Math.exp(-dt * quick));

    const dashing = p.act === 'dash' && p.t <= DASH.time;
    const far = dashing ? Math.sin((p.t / DASH.time) * Math.PI) : 0;
    this.body.rotation = dashing ? p.dashAngle : 0;
    const gathers = p.act === 'slash' && s.finisher && p.part === 'windup' ? ease(p.t / s.windup) : 0;
    this.body.scale.set(1 + far * 0.45 - gathers * 0.1, 1 - far * 0.3 - gathers * 0.1);
    // Nothing can touch it now, and that has to show.
    this.lit = dashing ? 0.45 : p.mercy > 0 && Math.sin(p.mercy * 60) > 0 ? 0.45 : 1;
    this.hold(p.angle + this.#blade, this.#hand);
    this.shine(dt, 1 + gathers * 0.8);
    this.view.visible = p.act !== 'dead';
  }
}

/** Length and thickness of what they hold. */
const WEAPONS: Record<EnemyData['look']['weapon'], [long: number, thick: number]> = { knife: [10, 1.6], cleaver: [19, 2.6], trunk: [50, 6] };
/** How long somebody that was hit stays swollen. */
const POP = 0.16;

export class Foe extends Actor {
  readonly kind: EnemyKind;
  #blade = 0.7;
  #hand = 0;
  #size = 1;
  #swell = 1;
  #pop = 0;

  constructor(kind: EnemyKind) {
    const { radius, look } = ENEMY[kind];
    super(radius, look.color, ...WEAPONS[look.weapon]);
    this.kind = kind;
  }

  override flash(): void {
    super.flash();
    this.#pop = POP;
  }

  update(e: Enemy, x: number, y: number, dt: number): void {
    this.view.position.set(x, y);
    this.#pop = Math.max(0, this.#pop - dt);
    const r = e.radius;
    let [to, hand, size, swell, quick, strong] = [0.75, r * 0.8, 1, 1, 14, 1];
    if (e.act === 'attack') {
      const a = e.attack;
      const t = Math.min(1, e.t / a[e.part]);
      if (e.part === 'windup') strong = 1 + t;
      if ('radius' in a.shape && a.shape.ahead) {
        // Drawn in over the head for a long moment, and then slammed down.
        if (e.part === 'windup') [to, hand, size, swell, quick] = [mix(0.75, 0, ease(t)), mix(r * 0.8, -r, ease(t)), 1 + 0.25 * ease(t), 1 + 0.16 * ease(t), 30];
        else [to, hand, swell, quick] = [0, r * 0.95, 0.95, 60];
      } else if ('radius' in a.shape) {
        [to, swell] = e.part === 'windup' ? [2.2, 1 - 0.18 * ease(t)] : e.part === 'active' ? [-0.3, 1.25] : [0.75, 1];
        quick = 40;
      } else if (a.leap && a.leap > 60) {
        // Drawn back, and then thrust.
        [to, hand, quick] = e.part === 'windup' ? [0, mix(r * 0.8, -r * 0.6, ease(t)), 30] : e.part === 'active' ? [0, r * 1.3, 80] : [0.2, r, 10];
      } else {
        const half = rad(a.shape.arc) / 2;
        if (e.part === 'windup') [to, hand, quick] = [-(half + 0.7) * ease(t * 1.6), r, 30];
        else if (e.part === 'active') [to, hand, quick] = [mix(-half, half, t), a.shape.reach - WEAPONS[ENEMY[this.kind].look.weapon][0], Infinity];
        else [to, hand, quick] = [half, r, 10];
      }
    } else if (e.act === 'flinch') [to, strong] = [1.7, 0.6];
    else if (e.mood !== 'hunting') strong = 0.6;
    const part = 1 - Math.exp(-dt * quick);
    this.#blade = mix(this.#blade, to, part);
    this.#hand = mix(this.#hand, hand, part);
    this.#size = mix(this.#size, size, part);
    this.#swell = mix(this.#swell, swell, part);
    this.body.scale.set(this.#swell * (1 + 0.25 * (this.#pop / POP)));
    this.hold(e.angle + this.#blade, this.#hand, this.#size);
    this.shine(dt, strong);
  }
}
