import type { Idea } from '../../../bindings/questline/core/ideas/models.js';
import { game } from '../../game.svelte.js';
import { isMade, type Made } from '../data/made.ts';
import { KINDS, type MadeKind } from '../data/made/schema.ts';
import { renewTextures } from '../draw/actors.ts';
import { lacks, settle } from '../rules/hero.ts';
import { shapeOf } from '../rules/made/check.ts';
import { install, keyOf, type Piece } from '../rules/made/install.ts';
import { progress } from './progress.svelte.js';

/** What was approved, on this device too, because the dungeon is played without a server. */
const CACHE = 'dungeon.made';

export const pieceOf = (idea: Idea): Piece => ({ id: idea.dungeon!.key, kind: idea.kind, content: idea.dungeon!.content }) as unknown as Piece;
const fits = (p: Piece): boolean => p.kind in KINDS && !shapeOf(p.kind as MadeKind, p.content).length;

/** The newest version of everything in the dungeon that counts, by its key. */
function newest(ideas: readonly Idea[], counts: (idea: Idea) => boolean): Map<number, Piece> {
  const found = new Map<number, Piece>();
  for (const idea of ideas) if (idea.dungeon && counts(idea)) found.set(idea.dungeon.key, pieceOf(idea));
  return found;
}
const fitting = (all: Map<number, Piece>): Piece[] => [...all.values()].filter(fits);
/** What is in the game, and that together with what could be. */
const approved = (ideas: readonly Idea[]): Piece[] => fitting(newest(ideas, (i) => i.approved));
export const possible = (ideas: readonly Idea[]): Piece[] => fitting(newest(ideas, (i) => i.approved || !i.decided));

function cached(): Piece[] {
  try {
    const list = JSON.parse(localStorage.getItem(CACHE) ?? '[]') as Piece[];
    return Array.isArray(list) ? list.filter(fits) : [];
  } catch {
    return [];
  }
}

/** Puts what was made into the game. While a run is going on nothing changes under its feet. */
class Pieces {
  /** Goes up whenever something else is in the game than before. */
  version = $state(0);
  /** What is in the game right now. */
  pieces: readonly Piece[] = [];
  /** What the server knows, once it was asked. */
  #known: readonly Idea[] | null = null;
  #next: Piece[];
  /** Somebody tries something out that isn't in the game yet. */
  #trial: Piece[] | null = null;

  constructor() {
    this.#next = cached();
    this.apply();
  }

  /** Takes over what the server says. */
  take(ideas: readonly Idea[]): void {
    this.#known = ideas;
    this.#next = approved(ideas);
    try {
      localStorage.setItem(CACHE, JSON.stringify(this.#next));
    } catch { /* Storage can be disabled. */ }
    this.apply();
  }

  /** Lets something in for a while, with everything else that isn't decided yet. */
  try(ideas: readonly Idea[] | null): void {
    this.#trial = ideas && possible(ideas);
    this.apply();
  }

  apply(): void {
    if (progress.running) return;
    const next = this.#trial ?? this.#next;
    if (this.version && JSON.stringify(next) === JSON.stringify(this.pieces)) return;
    this.pieces = next;
    install(next);
    renewTextures();
    this.version++;
  }

  /**
   * Whether the hero can play with what is here. What was taken out of the game for good is taken off, but if it is
   * only this device that doesn't know something, nobody touches it.
   */
  suits(): boolean {
    const { hero } = progress;
    if (!hero || this.#trial) return true;
    const missing = lacks(hero);
    if (!missing.length) return true;
    const there = this.#known && newest(this.#known, (i) => i.approved);
    const gone = (id: Made): boolean => {
      const key = Number(/^made-(\d+)/.exec(id)?.[1]);
      return !!there && !there.has(key) && this.#known!.some((i) => i.dungeon?.key === key && i.decided);
    };
    if (progress.running || !missing.every((id) => isMade(id) && gone(id))) return false;
    settle(hero);
    progress.changed();
    return true;
  }
}

export const content = new Pieces();
export { keyOf };

// For as long as the app runs, whatever is approved anywhere gets here.
$effect.root(() => {
  $effect(() => {
    if (game.ready) content.take(game.ideas);
  });
});
