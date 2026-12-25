import { phone } from '../lib/phone.js';

export const HOLD_MS = 620;

/**
 * Makes a button do its work only after being held, by pointer or by key. While it is held it has the
 * class "holding", which styles can use to show how far along it is. A short press is a tap.
 */
export const holdable =
  (options: () => { enabled: boolean; onhold: () => void; ontap: () => void }) =>
  (node: HTMLElement): (() => void) => {
    let timer = 0;

    const start = () => {
      if (timer) return;
      if (!options().enabled) {
        options().ontap();
        return;
      }
      node.classList.add('holding');
      timer = window.setTimeout(() => {
        stop();
        phone?.tick();
        options().onhold();
      }, HOLD_MS);
    };
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
      node.classList.remove('holding');
    };
    const release = () => {
      if (!timer) return;
      stop();
      options().ontap();
    };

    const pointerdown = (e: PointerEvent) => {
      if (e.button === 0) start();
    };
    const keydown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat) start();
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') release();
    };

    node.addEventListener('pointerdown', pointerdown);
    node.addEventListener('pointerup', release);
    node.addEventListener('pointerleave', stop);
    node.addEventListener('pointercancel', stop);
    node.addEventListener('keydown', keydown);
    node.addEventListener('keyup', keyup);
    node.addEventListener('blur', stop);
    return () => {
      stop();
      node.removeEventListener('pointerdown', pointerdown);
      node.removeEventListener('pointerup', release);
      node.removeEventListener('pointerleave', stop);
      node.removeEventListener('pointercancel', stop);
      node.removeEventListener('keydown', keydown);
      node.removeEventListener('keyup', keyup);
      node.removeEventListener('blur', stop);
    };
  };
