import { createSubscriber } from 'svelte/reactivity';

const subscribe = createSubscriber((update) => {
  // Four times a second, so that no timer is ever seen to skip one.
  const timer = setInterval(update, 250);
  return () => clearInterval(timer);
});

/** The time, for as long as something on the screen shows it. */
export const clock = {
  get now(): number {
    subscribe();
    return Date.now();
  },
};
