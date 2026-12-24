import { Vertical } from '../../bindings/questline/core/projects/models.js';

/** The three parts of life that projects belong to, always in this order. */
export const VERTICALS = [
  { value: Vertical.Life, label: 'Life', tone: 'var(--vertical-life)' },
  { value: Vertical.Work, label: 'Work', tone: 'var(--vertical-work)' },
  { value: Vertical.Tech, label: 'Tech', tone: 'var(--vertical-tech)' },
];

export const toneOf = (vertical: string): string => VERTICALS.find((v) => v.value === vertical)?.tone ?? 'var(--line)';
