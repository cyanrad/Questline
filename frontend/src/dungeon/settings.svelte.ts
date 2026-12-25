import { COMMANDS, DEFAULT_KEYS, bind, readKeys, type Command, type Keys } from './data/keys.ts';

const STORE = 'dungeon';

/** How the game is played on this device. None of it belongs to the save, because another device has other keys. */
class Settings {
  keys = $state.raw<Keys>({ ...DEFAULT_KEYS });
  /** How strongly blows shake the picture, from 0 to 1. */
  shake = $state(1);
  /** What was done at least once, and needs no explanation anymore. */
  learned = $state.raw<readonly Command[]>([]);
  /** Which command waits for its new key. Until it has come, no key does anything else. */
  asking = $state<Command | null>(null);
  readonly changed = $derived(COMMANDS.some((c) => this.keys[c] !== DEFAULT_KEYS[c]));
  readonly #commands = $derived(new Map(COMMANDS.map((c) => [this.keys[c], c])));

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}') as { keys?: unknown; shake?: unknown; learned?: unknown } | null;
      this.keys = readKeys(raw?.keys);
      if (typeof raw?.shake === 'number') this.shake = Math.min(1, Math.max(0, raw.shake));
      if (Array.isArray(raw?.learned)) this.learned = COMMANDS.filter((c) => (raw.learned as unknown[]).includes(c));
    } catch {
      // Nothing worth keeping. The usual settings are fine.
    }
  }

  commandOf(code: string): Command | undefined {
    return this.#commands.get(code);
  }

  bind(command: Command, code: string): void {
    this.keys = bind(this.keys, command, code);
    this.#store();
  }

  reset(): void {
    this.keys = { ...DEFAULT_KEYS };
    this.#store();
  }

  setShake(shake: number): void {
    this.shake = shake;
    this.#store();
  }

  learn(command: Command): void {
    if (this.learned.includes(command)) return;
    this.learned = [...this.learned, command];
    this.#store();
  }

  #store(): void {
    localStorage.setItem(STORE, JSON.stringify({ keys: this.keys, shake: this.shake, learned: this.learned }));
  }
}

export const settings = new Settings();
