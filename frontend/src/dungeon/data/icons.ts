import type { AbilityId } from './abilities.ts';
import type { Stroke } from './looks.ts';

/** A painted picture on a sheet of 48 by 48 around the middle, cut out of paper like the items. */
export interface Icon {
  /** The ground that it is painted on: in the light, and at the edges. */
  ground: [string, string];
  strokes: Stroke[];
}

const disc = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const spot = (n: number): number => Math.round(n * 100) / 100;
/** A burst with so many points. */
const burst = (x: number, y: number, far: number, near: number, points: number, turn = 0): string =>
  `M${Array.from({ length: points * 2 }, (_, i) => {
    const a = turn + (i * Math.PI) / points;
    const r = i % 2 ? near : far;
    return `${spot(x + Math.cos(a) * r)} ${spot(y + Math.sin(a) * r)}`;
  }).join('L')}Z`;
const star = (x: number, y: number, r: number): string => burst(x, y, r, r * 0.26, 4, -Math.PI / 2);

/** Somebody from above, like in the dungeon: a round body and a hood, looking up and to the right. */
const hero = (x: number, y: number, r: number, body: string, hood: string): Stroke[] => [
  { d: disc(x, y, r), fill: body },
  { d: `M${x - r * 0.95} ${y + r * 0.3}A${r} ${r} 0 0 1 ${x + r * 0.3} ${y - r * 0.95}Q${x + r * 0.5} ${y + r * 0.5} ${x - r * 0.95} ${y + r * 0.3}Z`, fill: hood },
];

export const ICONS: Partial<Record<AbilityId, Icon>> = {
  // The cut itself is the picture, and the blade only its end.
  slash: { ground: ['#5a3040', '#1d1119'], strokes: [
    { d: 'M-21 9Q-12-19 21-17 1-11-21 9Z', fill: '#8a4450' },
    { d: 'M-19 13Q-7-13 21-17 5-6-19 13Z', fill: '#ff9a78' },
    { d: 'M-17 15Q-2-9 21-17 7-3-17 15Z', fill: '#fff2e2' },
    { d: 'M-13 21 2 6 5 9-10 22Z', fill: '#6a7089' },
    { d: 'M-1 1 11 13 8 15-3 4Z', fill: '#e0b45c' },
    { d: 'M7 6 20-10 19-1 11 10Z', fill: '#cfd4e2' },
    { d: star(14, -17, 5), fill: '#ffffff' },
  ] },
  // Two blades meet, and one of them gives way.
  deflect: { ground: ['#3f5578', '#121826'], strokes: [
    { d: burst(3, -4, 19, 8, 9, 0.2), fill: '#6d86ad' },
    { d: 'M23-22 5-6 9-2 24-17Z', fill: '#9b3f3a' },
    { d: 'M23-22 5-6 6.6-4.4Z', fill: '#d8695a' },
    { d: 'M-9-22-4-23 6 8 1 10Z', fill: '#f7f9ff' },
    { d: 'M-4-23 6 8 3.6 9Z', fill: '#a9b9d6' },
    { d: 'M-8 12 11 6 12 10-7 16Z', fill: '#e8bd62' },
    { d: 'M0 13 5 11.500 8 21 3 22.500Z', fill: '#7b4a2e' },
    { d: burst(3, -5, 11, 3.6, 7, 0.1), fill: '#ffd36e' },
    { d: burst(3, -5, 6.500, 2.4, 7, 0.5), fill: '#ffffff' },
    { d: 'M14 4 20 7M12-17 14-22M-11-3-17-5', line: '#ffd36e', width: 2 },
  ] },
  // A boot that doesn't stay on the ground.
  vault: { ground: ['#2f7a66', '#0c211d'], strokes: [
    { d: 'M-24 20Q-12 23-3 17M-22 13Q-15 15-10 12', line: '#5fc3a0', width: 2.2 },
    { d: 'M-4-3Q-12-4-22-19-14-17-9-14-12-18-14-23-4-19 2-9Z', fill: '#e9fff6' },
    { d: 'M-4-3Q-12-4-22-19-13-13-3-9Z', fill: '#a5e6cd' },
    { d: 'M-4-1Q-13 0-22-9-13-8-5-6Z', fill: '#ffffff' },
    { d: 'M-5 3Q-12 5-19 0-11 0-5-2Z', fill: '#c9f4e4' },
    { d: 'M-3-16 11-20 13-4Q15 1 21 3 24 5 22.500 10L-1 16Q-6 4-3-16Z', fill: '#c9764a' },
    { d: 'M-3-16 3-17.700Q1 1 5 14.500L-1 16Q-6 4-3-16Z', fill: '#96502f' },
    { d: 'M-5-17 11.500-21.500 12.600-16-4.600-11.500Z', fill: '#f3d9a8' },
    { d: 'M-1.500 13.500 22.500 7.500 22 11.500-1 17.500Z', fill: '#3b2118' },
    { d: 'M7-7 12.500-8.500M7.600-2 13.200-3.500', line: '#f3d9a8', width: 1.8 },
  ] },
  // The iron is the picture. The chain comes out of the corner.
  hook: { ground: ['#7d5436', '#1f130d'], strokes: [
    { d: 'M-24-24-10-10', line: '#8a6440', width: 7 },
    { d: 'M-24.500-19.500A4 3 45 0 1-19.500-24.500M-15.500-11A4 3 45 0 1-11-15.500', line: '#e0b888', width: 2.4 },
    { d: 'M-21-21-14-14', line: '#e0b888', width: 2.6 },
    { d: disc(-6, -8, 5.4), fill: '#e0b888' },
    { d: disc(-6, -8, 2.2), fill: '#2a1a13' },
    { d: 'M-4-5Q3-13 11-8 21-1 18 10 14 21 3 21-9 20-12 9L-17 10-9-3-1 8-6 8Q-4 14 3 14.500 10 14 11.500 7 12.500 0 7-2.500 2-4-.500.500Z', fill: '#8d8893' },
    { d: 'M-4-5Q3-13 11-8 21-1 18 10L14.500 9Q16.500 1 9.500-4 2-8-2-2ZM-12 9-17 10-9-3-1 8-6 8-8.500 3-9.500 9Q-7 16 1 17.800-10 17.500-12 9Z', fill: '#f3f1f7' },
    { d: 'M17 17 22 21M20 12 24 13M12 21 14 24', line: '#e0b888', width: 2 },
  ] },
  // All the way around, and light breaks out of the middle.
  reckoning: { ground: ['#a34a24', '#260c0a'], strokes: [
    { d: burst(0, 0, 25, 11, 10, 0.16), fill: '#c96a2c' },
    { d: 'M-15-15A21 21 0 1 1-20 7Q-8 17 4 13.500 14 10 13.500 0 12-12 0-13.500-9-14-15-15Z', fill: '#ffb04a' },
    { d: 'M-15-15A21 21 0 1 1-12 17.500Q0 20 9 13 17 5 14.500-4 11-15-1-16-9-16.500-15-15Z', fill: '#fff1cf' },
    { d: 'M-8-22-23-9-16-9.500-10-3.500-9.500-11Z', fill: '#e0b45c' },
    { d: 'M-15.500-10.500-20-5M-21-3.500a1 1 0 1 0 .1 0', line: '#7b3a24', width: 3 },
    { d: disc(0, 0, 8.500), fill: '#3a120d' },
    { d: burst(0, 0, 8, 3, 6, 0.3), fill: '#ffd98a' },
    { d: disc(0, 0, 2.800), fill: '#ffffff' },
  ] },

  // A star that has been let go.
  ray: { ground: ['#5b48a4', '#171230'], strokes: [
    { d: 'M-12 1 12-24H24V-12L1 12Z', fill: '#7d63d8' },
    { d: 'M-9 4 17-24H24V-17L-4 9Z', fill: '#c9b2ff' },
    { d: 'M-8 6 21-24H24V-21L-6 8Z', fill: '#ffffff' },
    { d: star(-8, 8, 16), fill: '#d9c8ff' },
    { d: star(-8, 8, 10), fill: '#ffffff' },
    { d: `${star(-17, -11, 4.500)}${star(10, 15, 4.500)}`, fill: '#a78bff' },
  ] },
  // One goes in, and three come out.
  prism: { ground: ['#2d5f86', '#0d1a2b'], strokes: [
    { d: 'M-24 7-6-1-5 3-24 12Z', fill: '#ffffff' },
    { d: 'M5-5 24-19V-12L6-1Z', fill: '#ff9db8' },
    { d: 'M6-2 24-4V3L6 2Z', fill: '#ffe08a' },
    { d: 'M6 1 24 11V18L5 5Z', fill: '#7fe6d0' },
    { d: 'M0-22 11-8V10L0 22-11 10V-8Z', fill: '#79b9e8' },
    { d: 'M0-22-11-8 0-3Z', fill: '#dff3ff' },
    { d: 'M0-22 11-8 0-3Z', fill: '#a9d9f8' },
    { d: 'M-11-8 0-3V22L-11 10Z', fill: '#5a98cc' },
    { d: 'M11-8 0-3V22L11 10Z', fill: '#3d76ab' },
    { d: 'M-8-5-3-2.500V9L-8 5Z', fill: '#bfe4fb' },
  ] },
  // What comes at the glass goes back out of it.
  banish: { ground: ['#4a3f86', '#130f27'], strokes: [
    { d: 'M-24-17-3-3-6 1-24-10Z', fill: '#ff8f7a' },
    { d: 'M-24 17-3 3-6-1-24 10Z', fill: '#e6d6ff' },
    { d: 'M-24 12-6 0-5 1-24 14Z', fill: '#ffffff' },
    { d: 'M5-22Q15-12 15 0T5 22L-1 19Q7 10 7 0T-1-19Z', fill: '#e0b45c' },
    { d: 'M1-18Q9-10 9 0T1 18Q-4 9-4 0T1-18Z', fill: '#8fb7ff' },
    { d: 'M1-18Q-4-9-4 0L8-5Q6.500-12 1-18Z', fill: '#e8f2ff' },
    { d: burst(-4, 0, 8, 2.600, 6, 0.3), fill: '#ffffff' },
    { d: `${star(19, -14, 4)}${star(19, 13, 3)}`, fill: '#b9a4ff' },
  ] },
  // Not there anymore, and already here.
  blink: { ground: ['#2b6f8f', '#0a1a26'], strokes: [
    { d: disc(-12, 11, 9.500), line: '#5fb4d0', width: 1.8 },
    { d: 'M-17 4A9 9 0 0 1-6 4.500M-20 15A9 9 0 0 1-21 10', line: '#c8f4ff', width: 1.8 },
    { d: 'M-15 14-3-3 4 4-8 18Z', fill: '#3b9ab9' },
    { d: 'M-12 12 3-6 7-1-8 14Z', fill: '#9fe8fa' },
    { d: burst(9, -8, 15, 6.500, 8, 0.2), fill: '#62cbe6' },
    ...hero(9, -8, 8, '#ffffff', '#6d5bd0'),
    { d: `${star(-17, -13, 4.500)}${star(18, 14, 4)}${star(-3, -20, 3)}`, fill: '#d6f7ff' },
  ] },
  // It looks at somebody, and nothing is left of them.
  'death ray': { ground: ['#6b2f78', '#170a1e'], strokes: [
    { d: 'M-9 4H9L15 24H-15Z', fill: '#b45be0' },
    { d: 'M-5.500 4H5.500L9 24H-9Z', fill: '#f0c4ff' },
    { d: 'M-2.500 4H2.500L4.500 24H-4.500Z', fill: '#ffffff' },
    { d: 'M-14-9Q-14-22 0-22T14-9Q14-3 9-1L8 5H4L3 2H-3L-4 5H-8L-9-1Q-14-3-14-9Z', fill: '#efe6d8' },
    { d: 'M0-22Q14-22 14-9 14-3 9-1L8 5H4L3 2H0Z', fill: '#b9a8b8' },
    { d: 'M-10.500-10-2.500-7.500Q-3.500-3-7-3.500T-10.500-10ZM10.500-10 2.500-7.500Q3.500-3 7-3.500T10.500-10Z', fill: '#2a0f33' },
    { d: `${disc(-6.200, -6.300, 1.500)}${disc(6.200, -6.300, 1.500)}`, fill: '#ff9bf0' },
    { d: 'M0-4 1.800 0H-1.800Z', fill: '#2a0f33' },
    { d: 'M-19 14-22 9M19 14 22 9M-18 20-22 21M18 20 22 21', line: '#d58cf5', width: 2 },
  ] },
};
