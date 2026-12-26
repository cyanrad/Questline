import { Container, Sprite, type Texture } from 'pixi.js';
import { ENEMY, type EnemyKind } from '../data/enemies.ts';
import { ARMORS, SWORDS } from '../data/looks.ts';
import { CLASSES, type ClassId } from '../data/abilities.ts';
import { STARTING_GEAR, type ItemId, type Worn } from '../data/items.ts';
import type { Enemy } from '../rules/enemies.ts';
import { TAU, rad } from '../rules/geometry.ts';
import { swept, type Player } from '../rules/player.ts';
import { guarded } from '../rules/tricks.ts';
import { BLOWS, DASH, DEATH, PLAYER, RAY, RECKONING, SLASH, VAULT } from '../tuning.ts';
import * as ground from './ground.ts';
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
const swordTexture = (id: ItemId): Texture => once(id, () => paint.sword(id));
const armorTexture = (id: ItemId): Texture => once(id, () => paint.warrior(PLAYER.radius, id));
const weaponTexture = (kind: EnemyKind): Texture => once(ENEMY[kind].look.drawn ? `weapon ${kind}` : ENEMY[kind].look.weapon, () => paint.weaponOf(ENEMY[kind].look));
/** All pictures there are, so that none has to be made in the middle of a fight. */
export function allTextures(): Texture[] {
  return [
    once('glow', paint.glow), once('dot', paint.dot), once('circle', paint.circle), once('question', paint.question), once('alarm', paint.alarm), once('bricks', paint.bricks),
    ...[0, 1, 2, 3].map((i) => once(`splash ${i}`, () => paint.splash(i))),
    ...(Object.keys(ENEMY) as EnemyKind[]).flatMap((kind) => [once(kind, () => paint.enemy(ENEMY[kind])), weaponTexture(kind)]),
    once('timber weapon', paint.WEAPONS.timber), once('keg', paint.keg), once('flask', paint.flask), once('crates', () => ground.thing('crates')),
    ...(Object.keys(SWORDS) as ItemId[]).map(swordTexture), ...(Object.keys(ARMORS) as ItemId[]).map(armorTexture),
    ...(Object.keys(ground.FLOORS) as (keyof typeof ground.FLOORS)[]).map((floor) => once(floor, ground.FLOORS[floor])),
    ...(['roof', 'charred', 'cage', 'stairs', 'hole', 'grate', 'basket', 'timber', 'bench', 'bars', 'crown', 'peek'] as const).map((name) => once(name, ground[name])),
  ];
}

/** The game and the previews in its menu draw with the same pictures, so the last one out puts them away. */
let users = 0;
export function useTextures(): void {
  users++;
}
export function forgetTextures(): void {
  if (--users > 0) return;
  for (const t of [...cache.values(), ...old.splice(0)]) t.destroy(true);
  cache.clear();
}

/** What was made may look different from now on. Whoever still shows the old pictures keeps them until the end. */
const old: Texture[] = [];
export function renewTextures(): void {
  for (const [name, t] of cache) {
    if (!name.includes('made-')) continue;
    cache.delete(name);
    old.push(t);
  }
}

/** A figure that glows, and what it holds. */
class Actor {
  readonly view = new Container();
  /** What it throws on the ground around it. It belongs to the lights of the room. */
  readonly light: Sprite;
  /** Stretches without the glow. */
  protected body = new Container();
  protected figure: Sprite;
  protected lit = 1;
  /** From 0 to 1: whether the player can see it at all. */
  seen = 1;
  #white: Sprite;
  #glow: Sprite;
  #weapon: Sprite;
  #radius: number;
  #reach: number;
  #flash = 0;

  constructor(radius: number, color: number, reach: number, figure: Texture, weapon: Texture) {
    [this.#radius, this.#reach] = [radius, reach];
    const glow = once('glow', paint.glow);
    this.light = new Sprite({ texture: glow, anchor: 0.5, tint: color, blendMode: 'add' });
    this.light.setSize(reach);
    this.#glow = new Sprite({ texture: glow, anchor: 0.5, tint: color, blendMode: 'add' });
    this.#weapon = new Sprite({ texture: weapon, anchor: { x: 0, y: 0.5 } });
    this.figure = new Sprite({ texture: figure, anchor: 0.5 });
    this.#white = new Sprite({ texture: once('dot', paint.dot), anchor: 0.5, alpha: 0 });
    this.#white.setSize(radius * 2.2);
    this.body.addChild(this.#weapon, this.figure, this.#white);
    this.view.addChild(this.#glow, this.body);
  }

  flash(): void {
    this.#flash = 1;
  }

  /** `strong` is how brightly it shines, where 1 is normal. */
  protected shine(dt: number, strong = 1): void {
    this.#flash = Math.max(0, this.#flash - dt * 8);
    this.#white.alpha = this.#flash;
    this.#glow.setSize(this.#radius * (6 + 2.5 * this.#flash + (strong - 1) * 2.5));
    this.#glow.alpha = Math.min(1, (0.5 + 0.4 * this.#flash) * strong) * this.lit;
    this.light.position.copyFrom(this.view.position);
    this.light.setSize(this.#reach * (0.85 + 0.15 * strong));
    this.light.alpha = Math.min(1, 0.48 * strong + 0.4 * this.#flash) * this.seen;
    this.body.alpha = this.lit;
    this.view.alpha = this.seen;
  }

  /** Looks in one direction, and holds the weapon in another, some way from the middle. It can be tilted there. */
  protected pose(looks: number, angle: number, hand: number, size = 1, tilt = 0): void {
    this.figure.rotation = looks - this.body.rotation;
    const turn = angle - this.body.rotation;
    this.#weapon.rotation = turn + tilt;
    this.#weapon.position.set(Math.cos(turn) * hand, Math.sin(turn) * hand);
    this.#weapon.scale.set(size);
  }

  /** Takes something else into its hand. */
  protected wield(weapon: Texture): void {
    this.#weapon.texture = weapon;
  }

  destroy(): void {
    this.light.destroy();
    this.view.destroy({ children: true });
  }
}

export class Warrior extends Actor {
  /** Where the blade points, relative to where the player looks. */
  #blade = 0.9;
  #hand = PLAYER.radius;
  #tilt = 0;
  #sword: ItemId = STARTING_GEAR.sword;
  /** Holds a staff in front of him instead of a sword at his side. */
  #staff = false;
  /** What is left of a turn around itself, from 1 to 0. */
  #spin = 0;
  /** Where the tip of the blade is in the room. */
  readonly tip = { x: 0, y: 0 };

  constructor() {
    super(PLAYER.radius, 0xf4f4f5, 800, armorTexture(STARTING_GEAR.armor), swordTexture(STARTING_GEAR.sword));
    this.light.tint = 0xfff1dc;
  }

  /** What is worn shows. */
  dress({ sword, armor }: Worn, id: ClassId): void {
    this.#staff = !!CLASSES[id].staff;
    this.light.tint = CLASSES[id].light ?? 0xfff1dc;
    this.#sword = sword;
    this.wield(swordTexture(sword));
    this.figure.texture = armorTexture(armor);
  }

  spin(): void {
    this.#spin = 1;
  }

  update(p: Player, x: number, y: number, dt: number): void {
    this.view.position.set(x, y);
    const s = p.slash;
    const long = paint.swordOf(this.#sword).long;
    const half = rad(s.arc) / 2;
    const rest = PLAYER.radius * 0.8;
    let [to, hand, tilt, quick, strong, size] = [this.#staff ? 0.6 : 0.95, rest, 0, 16, 1, 1];
    if (p.act === 'slash') {
      const tip = s.reach - long;
      if (s.arc < 100 && s !== BLOWS.cut) {
        // Drawn back, and thrust straight ahead.
        if (p.part === 'windup') [to, hand, quick] = [p.side * 0.25, -PLAYER.radius, 40];
        else if (p.part === 'active') [to, hand, quick] = [0, tip * Math.min(1, swept(p) * 2), Infinity];
        else if (p.t < s.recovery * SLASH.chain) [to, hand, quick] = [0.15, tip * 0.6, 18];
      } else if (p.part === 'windup') [to, hand, quick] = [-p.side * (half + 0.45), rest, 45];
      else if (p.part === 'active') [to, hand, quick] = [p.side * (-half + 2 * half * swept(p)), tip, Infinity];
      else if (p.t < s.recovery * SLASH.chain) [to, hand, quick] = [p.side * (half + 0.2), tip * 0.8, 18];
    } else if (p.act === 'dash') [to, hand] = [2.6, rest];
    // Held across, in front.
    else if (p.act === 'guard') [to, hand, tilt, quick] = [0.95, 26, -Math.PI / 2 - 0.95, 70];
    else if (p.act === 'throw') [to, quick] = [2.2, 40];
    else if (p.act === 'reckon') {
      const t = Math.min(1, p.t / RECKONING.windup);
      [to, hand, quick, strong] = [-2.7, rest * (1 + t), 24, 1 + t * 1.8];
    } else if (p.act === 'cast') [to, hand, quick, strong] = [0.12, rest * 0.6, 26, 1 + (p.light / RAY.stars) * 0.7];
    // The ray pushes back.
    else if (p.act === 'spent') [to, hand, quick] = [0, rest * (p.t < 0.12 ? -0.5 : 0.9), p.t < 0.12 ? 90 : 12];
    else if (p.act === 'doom') [to, hand, quick, strong] = [0, rest * 0.4, 30, 1 + (p.t / DEATH.windup) * 1.6];
    else if (p.act === 'made') {
      // It gathers until the blow, and points at it. A defense is held across, like a deflect.
      const { slot, data } = p.cast!;
      const t = Math.min(1, p.t / Math.max(0.01, data.windup));
      if (slot === 'defend') [to, hand, tilt, quick] = [0.95, 26, -Math.PI / 2 - 0.95, 70];
      else if (t < 1) [to, hand, quick, strong] = [slot === 'special' ? -2.7 : this.#staff ? 0.12 : 1.9, rest * (1 + t * 0.4), 24, 1 + t * (slot === 'special' ? 1.8 : 0.8)];
      else [to, hand, quick, strong] = [0, PLAYER.radius * 1.3, 60, 1.3];
    } else if (p.act === 'land') [to, hand, quick] = [0.2, PLAYER.radius, 30];
    let high = 0;
    if (p.act === 'vault') {
      high = Math.sin(Math.min(1, p.t / VAULT.time) * Math.PI);
      if (p.vault?.plunge || p.vault?.sweep) [to, hand, quick, size] = [0, -PLAYER.radius * 0.4, 30, 1 + 0.2 * high];
    }
    const part = 1 - Math.exp(-dt * quick);
    this.#blade = mix(this.#blade, to, part);
    this.#hand = mix(this.#hand, hand, part);
    this.#tilt = mix(this.#tilt, tilt, part);
    this.#spin = Math.max(0, this.#spin - dt * 3.6);

    const dashing = p.act === 'dash' && p.t <= DASH.time;
    const far = dashing ? Math.sin((p.t / DASH.time) * Math.PI) : 0;
    this.body.rotation = dashing ? p.dashAngle : 0;
    const gathers = p.act === 'slash' && s.finisher && p.part === 'windup' ? ease(p.t / s.windup) : 0;
    if (gathers) strong = 1 + gathers * (p.charging ? 1.4 : 0.8);
    // Closer to whoever looks from above.
    const near = 1 + high * 0.55;
    this.body.scale.set(near * (1 + far * 0.45 - gathers * 0.1), near * (1 - far * 0.3 - gathers * 0.1));
    // Nothing can touch it now, and that has to show.
    this.lit = dashing ? 0.45 : p.mercy > 0 && Math.sin(p.mercy * 60) > 0 ? 0.45 : 1;
    const turned = this.#spin ? (1 - ease(1 - this.#spin)) * -TAU : 0;
    const aim = p.angle + this.#blade + turned;
    const reach = this.#spin ? RECKONING.reach * 0.55 : this.#hand;
    this.pose(p.angle + turned, aim, reach, size, this.#tilt);
    this.tip.x = x + (Math.cos(aim) * reach + Math.cos(aim + this.#tilt) * long * size * 0.96) * near;
    this.tip.y = y + (Math.sin(aim) * reach + Math.sin(aim + this.#tilt) * long * size * 0.96) * near;
    this.shine(dt, strong);
    this.view.visible = this.light.visible = p.act !== 'dead';
  }
}

/** How long somebody that was hit stays swollen. */
const POP = 0.16;

export class Foe extends Actor {
  readonly kind: EnemyKind;
  #blade = 0.7;
  #hand = 0;
  #size = 1;
  #swell = 1;
  #pop = 0;
  #crown: Sprite | null = null;
  #long: number;
  #burns = false;

  constructor(kind: EnemyKind) {
    const { radius, look } = ENEMY[kind];
    super(radius, look.color, 90 + radius * 9, once(kind, () => paint.enemy(ENEMY[kind])), weaponTexture(kind));
    this.kind = kind;
    this.#long = paint.lengthOf(look);
    if (kind === 'king') this.body.addChild((this.#crown = new Sprite({ texture: once('crown', ground.crown), anchor: 0.5 })));
  }

  /** The crown lies next to him until he puts it on, and in the second half he fights with a burning beam. */
  reign(risen: number, second: boolean): void {
    if (!this.#crown) return;
    const on = ease((risen - 0.45) / 0.2);
    this.#crown.position.set(mix(26, -8, on), mix(58, 0, on));
    this.#crown.scale.set(0.85 + 0.6 * Math.sin(on * Math.PI));
    if (second && !this.#burns) {
      this.#burns = true;
      this.#long = paint.LENGTH.timber;
      this.wield(once('timber weapon', paint.WEAPONS.timber));
    }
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
    const { shield } = ENEMY[e.kind];
    if (shield) {
      // Held in front, thrust forward, and after that at their side for a moment.
      const t = e.act === 'attack' ? Math.min(1, e.t / e.attack[e.part]) : 0;
      if (guarded(e)) [to, hand] = [0, r * (1.05 - 0.45 * ease(t))];
      else if (e.act === 'attack' && e.part === 'active') [to, hand, quick] = [0, r * 1.5, 60];
      else [to, hand] = [1.5, r * 1.05];
      if (e.act === 'attack' && e.part === 'windup') strong = 1 + t;
      else if (e.act === 'flinch') strong = 0.6;
      else if (e.mood !== 'hunting') strong = 0.6;
    } else if (e.act === 'attack') {
      const a = e.attack;
      const t = Math.min(1, e.t / a[e.part]);
      if (e.part === 'windup') strong = 1 + t;
      if (a.bursts) {
        // It gets rounder and blinks faster until there is no more room in it.
        [to, swell, quick, strong] = [0.75, 1 + 0.4 * ease(t) + 0.06 * Math.sin(e.t * e.t * 70), 40, 1 + 2 * t * (0.5 + 0.5 * Math.sin(e.t * e.t * 70))];
      } else if (a.wards) {
        [to, hand, size, quick] = e.part === 'windup' ? [0, r * (0.8 + 0.5 * ease(t)), 1 + 0.15 * ease(t), 20] : [0, r * 1.1, 1.1, 20];
      } else if ('radius' in a.shape && a.shape.ahead) {
        // Drawn in over the head for a long moment, and then slammed down.
        if (e.part === 'windup') [to, hand, size, swell, quick] = [mix(0.75, 0, ease(t)), mix(r * 0.8, -r, ease(t)), 1 + 0.25 * ease(t), 1 + 0.16 * ease(t), 30];
        else [to, hand, swell, quick] = [0, r * 0.95, 0.95, 60];
      } else if ('radius' in a.shape) {
        [to, swell] = e.part === 'windup' ? [2.2, 1 - 0.18 * ease(t)] : e.part === 'active' ? [-0.3, 1.25] : [0.75, 1];
        quick = 40;
      } else if (a.charges) {
        // Shoulder first.
        [to, hand, quick, strong] = [2.4, r * 0.7, 20, 1.6];
      } else if (a.leap && a.leap > 60) {
        // Drawn back, and then thrust.
        [to, hand, quick] = e.part === 'windup' ? [0, mix(r * 0.8, -r * 0.6, ease(t)), 30] : e.part === 'active' ? [0, r * 1.3, 80] : [0.2, r, 10];
      } else {
        const half = rad(a.shape.arc) / 2;
        if (e.part === 'windup') [to, hand, quick] = [-(half + 0.7) * ease(t * 1.6), r, 30];
        else if (e.part === 'active') [to, hand, quick] = [mix(-half, half, t), a.shape.reach - this.#long, Infinity];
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
    this.pose(e.angle, e.angle + this.#blade, this.#hand, this.#size);
    this.shine(dt, strong);
  }
}
