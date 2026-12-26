import { game } from '../../game.svelte.js';
import { connection, Status } from '../../shell/connection.svelte.js';
import type { ClassId } from '../data/abilities.ts';
import { progress } from './progress.svelte.js';

// Receipts come only from Home.Buy / Home.State. Keep the last confirmed list for offline play.
const CACHE = 'dungeon.owned';
function cached(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(CACHE) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
let known = $state.raw(cached());
export function rememberClasses(): void {
  const offers = game.home?.classes;
  if (!offers) return;
  // This runs in an effect, which would start itself again by reading what it has just written.
  const owned = Object.keys(offers).filter((id) => offers[id]?.owned);
  known = owned;
  try { localStorage.setItem(CACHE, JSON.stringify(owned)); } catch { /* Storage can be disabled. */ }
}

export const available = (id: ClassId): boolean =>
  id === 'warrior' || progress.slot === 'test' || (game.home?.classes?.[id]?.owned ?? known.includes(id));

export const canBuy = (): boolean => connection.state.status === Status.Online && progress.slot === 'real';
