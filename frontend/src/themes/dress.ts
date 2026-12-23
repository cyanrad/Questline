import { flushSync } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';

/** Changes the theme in a circle that spreads from a point until it covers the window. */
export async function dress(from: { x: number; y: number }, change: () => void): Promise<void> {
  if (prefersReducedMotion.current) {
    change();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(change));
  await transition.ready;
  const reach = Math.hypot(Math.max(from.x, innerWidth - from.x), Math.max(from.y, innerHeight - from.y));
  document.documentElement.animate(
    { clipPath: [`circle(0 at ${from.x}px ${from.y}px)`, `circle(${reach}px at ${from.x}px ${from.y}px)`] },
    { duration: 720, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
  );
  await transition.finished;
}
