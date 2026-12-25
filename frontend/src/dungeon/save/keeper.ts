import { newHero, readHero, type Hero } from '../rules/hero.ts';

/** A version of the save on the server. */
export interface Version { id: string; base: string; device: string; data: string; savedAt: number }
export interface Remote {
  state: (about: string[]) => Promise<{ latest: Version | null; known: string[] }>;
  save: (version: Version) => Promise<{ latest: Version | null; known: string[] }>;
}
export interface Disk { read: () => Promise<string>; write: (text: string) => Promise<void> }

/** What is in the file on this device: the save, and how it belongs to the ones on the server. */
interface File {
  hero: Hero;
  /** The version on the server that this one continues, or empty if there is none. */
  base: string;
  /** Counts what changed here, and up to where the server has it. */
  changes: number;
  synced: number;
  /** What was sent, as long as nobody knows whether it arrived. */
  sent: { id: string; changes: number }[];
  /** The save of another device that was played apart from this one. */
  apart: Version | null;
}

/**
 * Keeps one save on this device, and a copy of it on the server whenever that can be reached. Playing never waits
 * for any of it. If two devices were played apart from each other, both saves stay as they are, and that is for the
 * user to solve.
 */
export class Keeper {
  #file: File;
  #disk: Disk;
  #name: () => string;
  #writing: Promise<void> = Promise.resolve();
  #talking: Promise<void> | null = null;

  private constructor(file: File, disk: Disk, name: () => string) {
    this.#file = file;
    this.#disk = disk;
    this.#name = name;
  }

  /** `name` makes names that nobody else ever makes. */
  static async open(disk: Disk, name: () => string, fresh: (origin: string) => Hero = newHero): Promise<Keeper> {
    const text = await disk.read();
    if (!text) return new Keeper({ hero: fresh(name()), base: '', changes: 0, synced: 0, sent: [], apart: null }, disk, name);
    const file = JSON.parse(text) as File;
    return new Keeper({ ...file, hero: readHero(JSON.stringify(file.hero)) }, disk, name);
  }

  get hero(): Hero {
    return this.#file.hero;
  }
  get apart(): Version | null {
    return this.#file.apart;
  }
  /** Whether something here isn't on the server yet. */
  get ahead(): boolean {
    return this.#file.changes !== this.#file.synced;
  }

  /** Something about the hero has changed. */
  save(hero: Hero = this.hero): Promise<void> {
    this.#file.hero = hero;
    this.#file.changes++;
    return this.#write();
  }

  /** One after the other, so that an older one never comes last. */
  #write(): Promise<void> {
    const text = JSON.stringify(this.#file);
    return (this.#writing = this.#writing.catch(() => {}).then(() => this.#disk.write(text)));
  }

  /**
   * Brings this device and the server together. Fails if the server can't be reached, and then nothing has changed.
   * `take` puts another hero in the place of this one, and tells whether it did, which it doesn't while somebody plays.
   */
  sync(remote: Remote, device: string, take: (hero: Hero) => boolean): Promise<void> {
    return (this.#talking ??= this.#sync(remote, device, take).finally(() => (this.#talking = null)));
  }

  async #sync(remote: Remote, device: string, take: (hero: Hero) => boolean): Promise<void> {
    const f = this.#file;
    const { latest, known } = await remote.state(f.sent.map((s) => s.id));
    this.#arrived(known);
    if (latest && latest.id !== f.base) {
      const theirs = readHero(latest.data);
      // Nobody has played here, or what was played here is all part of what is there.
      const mine = this.ahead || (f.base && theirs.origin !== f.hero.origin);
      if (mine) {
        f.apart = latest;
        return this.#write();
      }
      f.apart = null;
      if (!take(theirs)) return this.#write();
      Object.assign(f, { base: latest.id, hero: theirs, synced: f.changes, sent: [] });
      return this.#write();
    }
    f.apart = null;
    // A server that has forgotten everything gets it again.
    if (!this.ahead && (latest || !f.base)) return this.#write();
    // Written down before it goes, because the answer may never come.
    const id = this.#name();
    f.sent.push({ id, changes: f.changes });
    const version: Version = { id, base: f.base, device, data: JSON.stringify(f.hero), savedAt: 0 };
    await this.#write();
    const answer = await remote.save(version);
    // One that was sent earlier may have come in between, and then the rest just goes the next time.
    if (!this.#arrived([answer.latest?.id ?? ''])) f.apart = answer.latest;
    return this.#write();
  }

  /** Tells whether any of what was sent is known by now, and goes on from the last one that is. */
  #arrived(known: string[]): boolean {
    const f = this.#file;
    const last = f.sent.findLast((s) => known.includes(s.id));
    if (last) Object.assign(f, { base: last.id, synced: last.changes, sent: [] });
    return !!last;
  }
}
