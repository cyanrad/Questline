import type { Command } from './data/keys.ts';

interface Listeners {
  active: () => boolean;
  /** What a key is for, which can be changed. */
  find: (code: string) => Command | undefined;
  press: (command: Command) => void;
  /** Every other key. Tells whether it knew it. */
  other: (code: string) => boolean;
}

/** Reads keys and the mouse, and keeps the app and the webview from doing anything with them. */
export class Input {
  readonly held = new Set<Command>();
  /** Where the pointer is, counted from the upper left of the box. */
  pointer = { x: 0, y: 0 };
  #box: HTMLElement;
  #on: Listeners;

  constructor(box: HTMLElement, on: Listeners) {
    this.#box = box;
    this.#on = on;
  }

  attach(): () => void {
    const end = new AbortController();
    const { signal } = end;
    window.addEventListener('keydown', this.#down, { capture: true, signal });
    window.addEventListener('keyup', this.#up, { capture: true, signal });
    window.addEventListener('pointermove', this.#point, { signal });
    window.addEventListener('mouseup', (e) => this.#let(`Mouse${e.button}`), { signal });
    window.addEventListener('blur', () => this.held.clear(), { signal });
    // Sneaking holds Ctrl, and that with the wheel would zoom the whole app.
    window.addEventListener('wheel', (e) => this.#on.active() && e.preventDefault(), { signal, passive: false });
    this.#box.addEventListener('mousedown', this.#click, { signal });
    this.#box.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    return () => end.abort();
  }

  #down = (e: KeyboardEvent): void => {
    if (e.altKey || e.metaKey || document.querySelector('dialog[open]')) return;
    if (!this.#on.active()) {
      if (!e.ctrlKey && this.#on.other(e.code)) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const command = this.#on.find(e.code);
    if (!command) {
      this.#on.other(e.code);
      return;
    }
    this.held.add(command);
    this.#on.press(command);
  };

  #up = (e: KeyboardEvent): void => {
    this.#let(e.code);
    if (this.#on.active()) e.preventDefault();
  };

  #let(code: string): void {
    const command = this.#on.find(code);
    if (command) this.held.delete(command);
  }

  #point = (e: PointerEvent): void => {
    const box = this.#box.getBoundingClientRect();
    this.pointer = { x: e.clientX - box.x, y: e.clientY - box.y };
  };

  #click = (e: MouseEvent): void => {
    // The middle button would scroll by itself.
    e.preventDefault();
    this.#point(e as PointerEvent);
    const command = this.#on.find(`Mouse${e.button}`);
    if (command && this.#on.active()) {
      this.held.add(command);
      this.#on.press(command);
    }
  };
}
