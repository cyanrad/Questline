import { Container, Sprite, Texture } from 'pixi.js';

export interface Bit {
  x: number;
  y: number;
  /** Units per second, and how much of that is lost each second, as an exponent. */
  vx?: number;
  vy?: number;
  drag?: number;
  size: number;
  /** Stretched along its way, by this many times. */
  streak?: number;
  color: number;
  life: number;
  alpha?: number;
  /** Shown as this instead of a square, and how much larger it gets until its end. */
  texture?: Texture;
  grow?: number;
  spin?: number;
  glows?: boolean;
}

interface Live extends Required<Omit<Bit, 'x' | 'y'>> { sprite: Sprite; age: number; base: number }

const MOST = 700;

/** Short-lived things that fly around. Their sprites are used again and again. */
export class Particles {
  readonly view = new Container();
  #live: Live[] = [];
  #free: Sprite[] = [];

  add(b: Bit): void {
    if (this.#live.length >= MOST) return;
    const sprite = this.#free.pop() ?? this.view.addChild(new Sprite({ anchor: 0.5 }));
    const texture = b.texture ?? Texture.WHITE;
    sprite.texture = texture;
    sprite.visible = true;
    sprite.tint = b.color;
    sprite.position.set(b.x, b.y);
    sprite.blendMode = b.glows ? 'add' : 'normal';
    const [vx, vy] = [b.vx ?? 0, b.vy ?? 0];
    sprite.rotation = b.streak ? Math.atan2(vy, vx) : b.spin ? Math.random() * 6 : 0;
    this.#live.push({ vx, vy, drag: 0, streak: 0, alpha: 1, grow: 0, spin: 0, glows: false, ...b, texture, sprite, age: 0, base: 1 / texture.width });
  }

  clear(): void {
    for (const { sprite } of this.#live) {
      sprite.visible = false;
      this.#free.push(sprite);
    }
    this.#live.length = 0;
  }

  step(dt: number): void {
    let kept = 0;
    for (const p of this.#live) {
      p.age += dt;
      if (p.age >= p.life) {
        p.sprite.visible = false;
        this.#free.push(p.sprite);
        continue;
      }
      const slower = Math.exp(-p.drag * dt);
      p.vx *= slower;
      p.vy *= slower;
      const { sprite } = p;
      sprite.x += p.vx * dt;
      sprite.y += p.vy * dt;
      sprite.rotation += p.spin * dt;
      const t = p.age / p.life;
      const size = p.grow ? p.size * (1 + p.grow * (1 - (1 - t) ** 3)) : p.size * (1 - t * t * 0.7);
      sprite.scale.set(size * p.base * (p.streak ? 1 + p.streak * (1 - t) : 1), size * p.base);
      sprite.alpha = p.alpha * (p.grow ? 1 - t : 1 - t * t);
      this.#live[kept++] = p;
    }
    this.#live.length = kept;
  }
}
