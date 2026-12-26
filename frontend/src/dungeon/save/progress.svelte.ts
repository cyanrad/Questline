import * as Server from '../../../bindings/questline/api/dungeon.js';
import * as Saves from '../../../bindings/questline/client/saves.js';
import { Status, connection } from '../../shell/connection.svelte.js';
import { newHero, readyHero, type Hero } from '../rules/hero.ts';
import { Keeper, type Remote, type Version } from './keeper.ts';

/** The real game, and one where everything is unlocked. They never touch each other. */
export type Slot = 'real' | 'test';

/** So many small changes come together, before they are written down. */
const SOON = 800;
const remote: Remote = {
  state: async (about) => known(await Server.State(about)),
  save: async (version) => known(await Server.Save(version)),
};
const known = ({ latest, known }: Awaited<ReturnType<typeof Server.State>>) => ({ latest, known: known ?? [] });

/** The hero of whoever plays, and where they are kept. */
class Progress {
  hero = $state<Hero | null>(null);
  slot = $state<Slot>('real');
  /** Another device was played apart from this one, and until that is solved nobody plays. */
  apart = $state.raw<Version | null>(null);
  trouble = $state('');
  /** Whether a run is going on. Then nothing but the run itself changes the hero. */
  running = false;
  #keeper: Keeper | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #loading: Promise<void> = Promise.resolve();

  /**
   * Reads the save, one time after the other. Two keepers of the same save would not know what the other one has sent,
   * and take it for the save of another device.
   */
  load(slot?: Slot): Promise<void> {
    return (this.#loading = this.#loading.then(() => this.#load(slot ?? this.slot)));
  }

  /** Reading it again would only lose what isn't written down yet. */
  async #load(slot: Slot): Promise<void> {
    if (this.#keeper && slot === this.slot) return;
    await this.flush();
    try {
      const disk = { read: () => Saves.Read(slot), write: (text: string) => Saves.Write(slot, text) };
      this.#keeper = await Keeper.open(disk, () => crypto.randomUUID(), slot === 'test' ? readyHero : newHero);
      this.slot = slot;
      this.hero = this.#keeper.hero;
      this.apart = this.#keeper.apart;
      this.trouble = '';
    } catch (error) {
      this.#fail(error);
    }
  }

  /** Whatever changed about the hero is saved a moment later. */
  changed(): void {
    this.#timer ??= setTimeout(() => void this.flush(), SOON);
  }

  async flush(): Promise<void> {
    if (!this.#timer) return;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    await this.#keeper!.save($state.snapshot(this.hero) as Hero).catch((error) => this.#fail(error));
  }

  /** Brings the server up to date if it can be reached, and takes over what was played elsewhere unless a run is going on. */
  async sync(): Promise<void> {
    await this.flush();
    const keeper = this.#keeper;
    if (!keeper || this.slot !== 'real' || connection.state.status !== Status.Online) return;
    try {
      await keeper.sync(remote, await Saves.Device(), (hero) => {
        // Something else has just been changed here, which would get lost.
        if (this.running || this.#timer) return false;
        this.hero = hero;
        return true;
      });
    } catch {
      // It is out of reach, or older than this. The next time is soon enough.
    }
    if (keeper === this.#keeper) this.apart = keeper.apart;
  }

  #fail(error: unknown): void {
    this.trouble = error instanceof Error ? error.message : String(error);
  }
}

export const progress = new Progress();
