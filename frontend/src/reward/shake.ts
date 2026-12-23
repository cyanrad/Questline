const TAU = Math.PI * 2;
/** How much of its strength a shake loses each second, as an exponent. */
const FADE = 6;

/**
 * Shakes like something heavy that was hit: it is thrown one way, swings back past the middle, and
 * settles. Jumping to random places instead would look like dropped frames, however fast it ran.
 */
export class Shaker {
  #strength = 0;
  #time = 0;
  #angle = 0;

  kick(strength: number): void {
    // A clearly harder hit throws it a new way. Anything else feeds the swing it is already in.
    if (strength > this.#strength * 1.5 + 1) {
      this.#angle = Math.random() * TAU;
      this.#time = 0;
    }
    this.#strength = Math.max(this.#strength, strength);
  }

  /** Moves on by dt seconds and returns where the shaken thing is now. */
  step(dt: number): [x: number, y: number] {
    this.#time += dt;
    this.#strength *= Math.exp(-dt * FADE);
    if (this.#strength < 0.3) return [0, 0];
    // One swing along the blow and a slower, smaller one across it, so it never quite repeats.
    const along = Math.cos(this.#time * TAU * 9) * this.#strength;
    const across = Math.sin(this.#time * TAU * 6.3) * this.#strength * 0.45;
    const [cos, sin] = [Math.cos(this.#angle), Math.sin(this.#angle)];
    return [along * cos - across * sin, along * sin + across * cos];
  }
}

/** A smooth tremble between -1 and 1. Things with different seeds tremble differently. */
export function tremble(milliseconds: number, seed: number): number {
  const t = (milliseconds / 1000) * TAU;
  return Math.sin(t * 8.3 + seed * 2.4) * 0.62 + Math.sin(t * 12.1 + seed * 5.1) * 0.38;
}
