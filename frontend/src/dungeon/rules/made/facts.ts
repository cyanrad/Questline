import { ABILITIES, CLASSES, type ClassId } from '../../data/abilities.ts';
import { DIVISIONS } from '../../data/divisions.ts';
import { ENEMY, isBoss, type EnemyKind } from '../../data/enemies.ts';
import { ITEMS, ITEM_IDS, wearer } from '../../data/items.ts';
import { ARMORS, RINGS, SWORDS } from '../../data/looks.ts';
import type { MadeKind } from '../../data/made/schema.ts';
import { ABILITY_GLYPHS, NODE_GLYPHS } from '../../data/glyphs.ts';
import { NODES, ROOTS, TREES, beside, nodesOf } from '../../data/nodes.ts';
import { VILLAGE } from '../../data/village.ts';
import { COMBO, KING } from '../../tuning.ts';
import { stylesOf } from './check.ts';

/**
 * What is in the game already, in words, for the skills of the robot. It is written down from the game itself (see
 * scripts/dungeon-forms.ts), so that it never says something that isn't true anymore.
 */
const BUILT_IN: ClassId[] = ['warrior', 'wizard'];
const lines = (...all: (string | string[])[]): string => `${all.flat().join('\n')}\n`;

const schools = (id: ClassId): string => TREES[id].map((d) => (DIVISIONS[d].name ? `${d}` : `${d} (the middle, for everybody)`)).join(', ');

const items = (): string => lines(BUILT_IN.flatMap((who) => [
  `For the ${CLASSES[who].name}, whose styles are ${stylesOf(who).join(', ')}:`,
  ...ITEM_IDS.filter((id) => wearer(id) === who).flatMap((id) => {
    const item = ITEMS[id];
    return [
      `- ${item.name} (${item.slot}, ${item.style}${item.combo ? `, swings ${item.combo}` : ''}), ${item.feat ? `found with: ${item.feat}` : 'there from the start'}`,
      ...item.tiers.map(({ trait, ...stats }, i) => `  ${['common', 'uncommon', 'rare', 'epic', 'legendary'][item.from + i]}: ${JSON.stringify(stats).replaceAll('"', '').slice(1, -1) || 'the same'}${trait ? `. ${trait.name ? `${trait.name}: ` : ''}${trait.text}` : ''}`),
    ];
  }),
]), '', 'How one of each is drawn:', `- a sword, ${SWORDS.warden!.long} long: ${JSON.stringify(SWORDS.warden!.strokes)}`, `- armor: ${JSON.stringify(ARMORS.apron)}`, `- a ring: ${JSON.stringify(RINGS.fisher)}`);

const nodes = (): string => lines(BUILT_IN.flatMap((who) => [
  `The tree of the ${CLASSES[who].name}. Its schools are ${schools(who)}. The first ones to learn are ${ROOTS[who].join(', ')}.`,
  ...nodesOf(who).map((id) => `- ${id} (${NODES[id].division}, at ${NODES[id].at.join(', ')}, beside ${beside(id).join(', ')}): ${NODES[id].text}`),
]), '', 'How some of their signs are drawn:', (['riposte', 'last third', 'field drinker', 'shatter'] as const).map((id) => `- ${id}: ${JSON.stringify(NODE_GLYPHS[id])}`));

const classes = (): string => lines(BUILT_IN.flatMap((who) => {
  const c = CLASSES[who];
  return [
    `The ${c.name}, with the schools ${schools(who)}:`,
    ...Object.entries(c.abilities).map(([slot, id]) => `- ${slot}, from level ${c.levels[slot as 'move']}: ${ABILITIES[id].name}. ${ABILITIES[id].text}`),
  ];
}), '', `The combo of the warrior: ${JSON.stringify(COMBO)}`, `How a sign of an ability is drawn: ${JSON.stringify(ABILITY_GLYPHS.vault)}`);

const enemies = (which: (kind: EnemyKind) => boolean): string => lines((Object.keys(ENEMY) as EnemyKind[]).filter(which).flatMap((kind) => {
  const { name, attacks, look, light, xp, flinch, stubborn, cost, worth, boss, ...numbers } = ENEMY[kind];
  return [
    `${kind}: ${JSON.stringify({ ...numbers, color: `#${look.color.toString(16).padStart(6, '0')}` })}`,
    ...attacks.map(({ shape, ...a }) => `- ${JSON.stringify({ ...a, ...shape })}`),
    ...(boss ? [`- up close he uses ${JSON.stringify(boss.near)}, from afar ${JSON.stringify(boss.afar)}, first half and second half`] : []),
  ];
}));

const rooms = (): string => lines(
  'The rooms of the village. look_closer shows the drawing of any of them by its number.',
  VILLAGE.map((p, id) => `- ${id} ${p.name}: ${p.district}, ${p.floor}, ${p.rows[0].length} by ${p.rows.length}, with ${Object.values(p.who).map((g) => g.kind).join(', ') || 'nobody'}`),
  ['', 'One of them, with its enemies:'], JSON.stringify(roomOf(4)),
);

/** One of the village's rooms in the form that a made one has. */
export const roomOf = (id: number): object => {
  const { name, district, hall, floor, rows, who, patches = [] } = VILLAGE[id];
  return {
    name, place: district, hall: !!hall, floor, rows, who: Object.entries(who).map(([letter, g]) => ({ letter, kind: g.kind, looks: g.looks, walks: g.walks ?? '' })),
    patches: patches.map(([f, x, y, w, h]) => ({ floor: f, x, y, w, h })),
  };
};

export const factsOf = (kind: MadeKind): string => {
  switch (kind) {
    case 'item': return items();
    case 'node': return nodes();
    case 'class': return classes();
    case 'enemy': return enemies((k) => !isBoss(k));
    case 'boss': return `${enemies(isBoss)}His hall falls apart when he turns at ${KING.turnsAt} of his health, and what he does up close and from afar changes with it.\n`;
    case 'chamber': return rooms();
    case 'world': return lines('The rooms of the village that any world can use, by their numbers:', VILLAGE.map((p, id) => ({ p, id })).filter(({ p, id }) => !p.hall && ![0, 9].includes(id)).map(({ p, id }) => `- ${id} ${p.name} (${p.district})`));
    default: return '';
  }
};
