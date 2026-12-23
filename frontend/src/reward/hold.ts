/**
 * Holds every looping effect inside an element still, and returns a function that lets them go on
 * from where they were. Behind a dimmed screen nobody misses them, and the browser stops spending
 * half of every frame on them. Pausing them one by one avoids restyling the whole page.
 */
export function hold(root: Element): () => void {
  const held = document
    .getAnimations()
    .filter(
      (a) =>
        a instanceof CSSAnimation &&
        a.playState === 'running' &&
        a.effect instanceof KeyframeEffect &&
        root.contains(a.effect.target),
    );
  for (const a of held) a.pause();
  return () => {
    for (const a of held) if (a.playState === 'paused') a.play();
  };
}
