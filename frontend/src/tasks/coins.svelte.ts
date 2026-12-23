import { Tasks } from '../../bindings/questline/services/index.js';

/** Asks Go what a task would earn, and keeps the answer current as its inputs change. */
export function previewCoins(
  initial: number,
  inputs: () => { importance: number; impedance: number; minutes: number | null },
) {
  let coins = $state(initial);
  $effect(() => {
    const { importance, impedance, minutes } = inputs();
    if (!minutes) {
      coins = 0;
      return;
    }
    let stale = false;
    Tasks.Coins(importance, impedance, minutes).then(
      (n) => {
        if (!stale) coins = n;
      },
      () => {
        if (!stale) coins = 0;
      },
    );
    return () => {
      stale = true;
    };
  });
  return {
    get value() {
      return coins;
    },
  };
}
