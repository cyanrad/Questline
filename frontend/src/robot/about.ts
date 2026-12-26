import type { Content, MadeKind } from '../dungeon/data/made/schema.ts';

export type MadeContent = Content[MadeKind];

const WEAR = { sword: 'Weapon', armor: 'Armor', ring: 'Accessory' };
const PLACES: Record<string, string> = { village: 'outskirts', cellars: 'cellars', caves: 'caves', depths: 'depths' };
const listed = (all: string[]): string => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : (all[0] ?? ''));
const inside = (places: string[]): string => (places.length ? `In the ${listed(places.map((p) => PLACES[p] ?? p))}` : '');
const upper = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** What a card says about something for the dungeon: what it is, and what it does. */
export function aboutOf(kind: string, content: MadeContent): { what: string; lines: string[] } {
  const as = <K extends MadeKind>(of: K): Content[K] | null => (kind === of ? (content as Content[K]) : null);
  const [item, node, role, enemy, boss, chamber, good, brew, world] = [as('item'), as('node'), as('class'), as('enemy'), as('boss'), as('chamber'), as('resource'), as('consumable'), as('world')];
  if (item) return { what: `${WEAR[item.slot]}, ${item.from}`, lines: item.tiers.map((t) => t.trait.text).filter((t) => t) };
  if (node) return { what: node.class.startsWith('made-') ? '' : upper(node.class), lines: [node.text] };
  if (role) return { what: listed(role.schools.slice(1).map((s) => s.name)), lines: [] };
  if (enemy) return { what: enemy.insteadOf === 'nobody' ? '' : inside(enemy.places), lines: [] };
  if (boss) return { what: boss.place === 'village' ? 'In the hall of the village' : '', lines: [] };
  if (chamber) return { what: chamber.place === 'world' ? '' : inside([chamber.place]), lines: [] };
  if (good) return { what: inside(good.places.filter((p) => p in PLACES)), lines: [good.text] };
  if (brew) return { what: '', lines: [brew.text] };
  if (world) return { what: `LVL ${world.level}`, lines: [] };
  return { what: '', lines: [] };
}
