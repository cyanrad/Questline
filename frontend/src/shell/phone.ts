import { game } from '../game.svelte.js';
import { phone } from '../lib/phone.js';

/** Leaves room for the bars of the phone. */
function cover(sides: number[]): void {
  ['top', 'right', 'bottom', 'left'].forEach((side, i) => document.documentElement.style.setProperty(`--cover-${side}`, `${sides[i]}px`));
}

/** Goes one step back, and returns false when the only step left is out of the app. */
function back(): boolean {
  // Whatever Escape does on a computer is a step back. What acts on it says so by preventing the default.
  const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(escape);
  if (escape.defaultPrevented || game.award) return true;
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) return !dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  if (game.page === 'tasks') return false;
  game.go('tasks');
  return true;
}

/** Listens to the app around the page. On a computer there is none. */
export function attend(): () => void {
  if (!phone) return () => {};
  window.questline = { cover, back };
  cover(JSON.parse(phone.covered()) as number[]);
  // A long press picks things up. It only opens a menu where there is text to be had.
  const quiet = (e: Event) => {
    if (!(e.target as Element).closest('input, textarea, [contenteditable], .robot, .user')) e.preventDefault();
  };
  window.addEventListener('contextmenu', quiet);
  return () => window.removeEventListener('contextmenu', quiet);
}

/** Tells the phone whether the theme is a light one. */
export function matchBars(): void {
  if (!phone) return;
  phone.look(getComputedStyle(document.documentElement).colorScheme === 'light');
}
