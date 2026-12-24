/**
 * Turns the medals and trophies into blanks that the app can strike a new emblem on, in any metal and with any
 * ribbon. Every color becomes a number, and each metal lists what its numbers look like.
 */
import { writeFile } from 'node:fs/promises';
import { dk } from './ink.mjs';
import { EMBLEMS } from './emblems.mjs';
import { METAL, medal, trophy } from './medals.mjs';

const MARK = 'EMBLEM';
EMBLEMS[MARK] = MARK;
const [A, B] = ['#a1b2c3', '#c3b2a1'];
const RIBBON = { [A]: 'a', [dk(A, 0.26)]: 'A', [B]: 'b', [dk(B, 0.26)]: 'B' };
const COLOR = /#[0-9a-f]{6}/g;

const forms = {};
const add = (name, seed, draw) => {
  let shape;
  const metals = {};
  for (const metal of Object.keys(METAL)) {
    const art = draw(metal, seed);
    const colors = [];
    const blank = art.replace(COLOR, (c) => (RIBBON[c] ? `{${RIBBON[c]}}` : `{${colors.push(c) - 1}}`));
    if (shape !== undefined && shape !== blank) throw new Error(`${name} changes shape with its metal`);
    shape = blank;
    metals[metal] = colors;
  }
  forms[name] = { shape, metals };
};
['round', 'scallop', 'star', 'cross', 'shield', 'hex'].forEach((form, i) => add(form, 101 + i * 7, (metal, seed) => medal({ form, metal, ribbon: [A, B], emblem: MARK }, seed)));
['cup', 'winged', 'spire', 'orb'].forEach((form, i) => add(form, 211 + i * 7, (metal, seed) => trophy({ form, metal, emblem: MARK }, seed)));

const text = JSON.stringify(forms);
await writeFile(new URL('../core/drawing/medals.json', import.meta.url), text);
console.log(Object.keys(forms).join(', '), `${Math.round(text.length / 1024)} KB`);
