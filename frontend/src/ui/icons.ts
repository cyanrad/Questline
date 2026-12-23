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
  scale: 'M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9',
  tasks: 'M3 2.5v11M8 2.5v7M13 2.5v9',
  skills: 'M6.3 3.5a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0M8 5.2V8M8 8l-3.6 2.6M8 8l3.6 2.6M1.6 12a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0M11 12a1.7 1.7 0 1 0 3.4 0 1.7 1.7 0 1 0-3.4 0',
  back: 'M9.5 3.5 5 8l4.5 4.5',
  edit: 'M11 2.5 13.5 5 5.5 13l-3 .5.5-3Z',
  link: 'M6.5 9.5l3-3M7 4.5l1.6-1.6a3.2 3.2 0 0 1 4.5 4.5L11.5 9M4.5 7 2.9 8.6a3.2 3.2 0 0 0 4.5 4.5L9 11.5',
  ticket: 'M2 4.5h12V7a1.2 1.2 0 0 0 0 2v2.5H2V9a1.2 1.2 0 0 0 0-2ZM10 4.5v7',
  project: 'M2.5 2.5h4.5v4.5H2.5ZM9 2.5h4.5v4.5H9ZM2.5 9h4.5v4.5H2.5ZM9 9h4.5v4.5H9Z',
  tag: 'M2.5 2.5h5.5l5.5 5.5-5.5 5.5L2.5 8ZM5.5 5.5v.01',
  minimise: 'M3 8.5h10',
  maximise: 'M3 3h10v10H3Z',
  restore: 'M5.5 5.5V3H13v7.5h-2.5M3 5.5h7.5V13H3Z',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
} as const;

export type IconName = keyof typeof ICONS;
