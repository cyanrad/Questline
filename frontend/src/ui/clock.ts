import { createSubscriber } from 'svelte/reactivity';

const every = (ms: number) =>
  createSubscriber((update) => {
    const timer = setInterval(update, ms);
    return () => clearInterval(timer);
  });

// Four times a second, so that no second is ever seen to be skipped.
const subscribe = every(250);
const glance = every(10_000);

/** The time, for as long as something on the screen shows it. */
export const clock = {
  get now(): number {
    subscribe();
    return Date.now();
  },
  /** The same for what only shows minutes. */
  get minute(): number {
    glance();
    return Date.now();
  },
};
