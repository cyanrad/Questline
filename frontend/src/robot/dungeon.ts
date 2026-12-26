import type { Idea } from '../../bindings/questline/core/ideas/models.js';
import type { Trial } from '../../bindings/questline/core/event/models.js';
import { cutOff, depict } from '../dungeon/draw/picture.ts';
import type { MadeKind } from '../dungeon/data/made/schema.ts';
import { check } from '../dungeon/rules/made/check.ts';
import type { Piece } from '../dungeon/rules/made/install.ts';
import { content, pieceOf, possible } from '../dungeon/save/content.svelte.js';
import { progress } from '../dungeon/save/progress.svelte.js';
import { run } from '../dungeon/run.svelte.js';
import { game } from '../game.svelte.js';

// Everything that the robot and its page need from the dungeon. It is large, so it is only loaded once it is needed.

/** What isn't an idea yet has a number that no idea will ever have. */
const NEW = 2_000_000_000;

const now = () => content.pieces;

/** Lets the game try something out. It either has something to say against it, or a picture of it. */
export async function tryOut({ kind, key, content: raw }: Trial): Promise<{ picture: HTMLCanvasElement | null; complaints: string[] }> {
  const others = possible(game.ideas);
  const piece = { id: key || NEW, kind: kind as MadeKind, content: raw as unknown };
  const complaints = check(piece, others, content.pieces);
  // In the middle of a fight there is no time to paint.
  if (complaints.length || run.active) return { picture: null, complaints };
  const picture = await depict(piece as Piece, others, now, true);
  const sides = kind === 'world' ? cutOff(picture) : [];
  if (sides.length) return { picture: null, complaints: [`island: it is cut off ${sides.join(' and ')}. All of it has to fit into 700 by 570, with some room around it`] };
  return { picture, complaints };
}

/** Lets the user try something out before it is really there. */
export function play(idea: Idea): void {
  if (progress.running) throw new Error('finish your run in the dungeon first');
  game.playing = idea;
  game.go('dungeon');
}

const cards = new Map<number, Promise<string>>();

/** What the card of an idea shows. */
export function cardOf(idea: Idea): Promise<string> {
  let card = cards.get(idea.id);
  if (!card) {
    card = depict(pieceOf(idea), possible(game.ideas), now, false).then(
      (picture) => new Promise<string>((done, fail) => picture.toBlob((blob) => (blob ? done(URL.createObjectURL(blob)) : fail(new Error('There is no picture.'))), 'image/webp', 0.92)),
    );
    cards.set(idea.id, card);
    // The next time may go better.
    card.catch(() => cards.delete(idea.id));
  }
  return card;
}
