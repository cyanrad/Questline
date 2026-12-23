/** 16-unit stroke paths. */
export const ICONS = {
  add: 'M8 3v10M3 8h10',
  check: 'M3 8.5 6.5 12 13 4.5',
  trash: 'M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5',
  coins: 'M2.5 8a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0M8 5.5v5',
  importance: 'M4 8.5 8 4.5l4 4M4 12.5l4-4 4 4',
  impedance: 'M.5 8h2l1-3.5 2 7 2-7 2 7 2-7 1 3.5h3',
  duration: 'M2.5 8a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0M8 5v3l2 1.5',
  created: 'M2.5 4h11v9.5h-11ZM2.5 7h11M5.5 2.5v3M10.5 2.5v3',
  project: 'M2.5 2.5h4.5v4.5H2.5ZM9 2.5h4.5v4.5H9ZM2.5 9h4.5v4.5H2.5ZM9 9h4.5v4.5H9Z',
  tag: 'M2.5 2.5h5.5l5.5 5.5-5.5 5.5L2.5 8ZM5.5 5.5v.01',
  minimise: 'M3 8.5h10',
  maximise: 'M3 3h10v10H3Z',
  restore: 'M5.5 5.5V3H13v7.5h-2.5M3 5.5h7.5V13H3Z',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
} as const;

export type IconName = keyof typeof ICONS;
