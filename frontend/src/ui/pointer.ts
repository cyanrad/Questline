import { prefersReducedMotion } from 'svelte/motion';

const REACH = 150;
/** Measuring every card is slow, so positions are reused for this many milliseconds. */
const FRESH = 400;

interface Shiny {
  card: Element;
  box: DOMRect;
  parts: HTMLElement[];
}

/**
 * Tilts the card under the pointer and moves the light on polished coins.
 * Only the elements that use a value are given it: setting one on the board would restyle every card.
 */
export class PointerEffects {
  readonly #root: HTMLElement;
  #frame = 0;
  #card: HTMLElement | null = null;
  #box = new DOMRect();
  #shiny: Shiny[] = [];
  #measured = -Infinity;
  #x = 0;
  #y = 0;

  constructor(root: HTMLElement) {
    this.#root = root;
  }

  move(e: PointerEvent): void {
    // A finger is on its way to somewhere else, and covers what would tilt under it.
    if (e.pointerType === 'touch') return;
    this.#x = e.clientX;
    this.#y = e.clientY;
    const card = e.target instanceof Element ? e.target.closest<HTMLElement>('.tiltable') : null;
    if (card !== this.#card) this.#enter(card);
    if (!this.#frame) this.#frame = requestAnimationFrame(() => this.#apply());
  }

  /** Lets go of the card, for when it is picked up or the pointer leaves. */
  release(): void {
    this.#enter(null);
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.release();
  }

  /** Cards close enough to the pointer for their reflections to be noticed. */
  #near(): Shiny[] {
    const now = performance.now();
    if (now > this.#measured + FRESH) {
      this.#measured = now;
      this.#shiny = [];
      for (const el of this.#root.querySelectorAll('[data-shine]')) {
        const card = el.closest('.tiltable')!;
        if (this.#shiny.at(-1)?.card !== card) this.#shiny.push({ card, box: card.getBoundingClientRect(), parts: [] });
        this.#shiny.at(-1)!.parts.push(el as HTMLElement);
      }
    }
    return this.#shiny.filter(({ box }) => {
      const dx = Math.max(box.left - this.#x, this.#x - box.right, 0);
      const dy = Math.max(box.top - this.#y, this.#y - box.bottom, 0);
      return dx * dx + dy * dy < REACH * REACH;
    });
  }

  #enter(card: HTMLElement | null): void {
    if (this.#card) {
      this.#card.classList.remove('tilted');
      this.#card.style.removeProperty('--on-x');
      this.#card.style.removeProperty('--on-y');
    }
    this.#card = prefersReducedMotion.current ? null : card;
    // Measured once, before it tilts. A tilted card would report a different box every frame.
    if (this.#card) this.#box = this.#card.getBoundingClientRect();
  }

  #apply(): void {
    this.#frame = 0;
    const light = (this.#x / window.innerWidth).toFixed(3);
    for (const { parts } of this.#near()) {
      for (const el of parts) el.style.setProperty('--light', light);
    }
    if (!this.#card) return;
    const within = (at: number, from: number, size: number) => Math.min(Math.max((at - from) / size, 0), 1).toFixed(3);
    this.#card.style.setProperty('--on-x', within(this.#x, this.#box.x, this.#box.width));
    this.#card.style.setProperty('--on-y', within(this.#y, this.#box.y, this.#box.height));
    this.#card.classList.add('tilted');
  }
}
