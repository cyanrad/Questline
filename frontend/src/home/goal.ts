import type { Goal } from '../../bindings/questline/core/home/models.js';

export const share = (g: Goal): number => g.have / g.goal;

/** What is left to do, with how far along it is once there is something to show. */
export const goalNote = (g: Goal): string =>
  g.goal === 1 || g.have === 0 ? g.text : `${g.text} (${g.have.toLocaleString('en')} / ${g.goal.toLocaleString('en')})`;
