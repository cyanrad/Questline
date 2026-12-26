import { ABILITIES, CLASSES, CLASS_IDS, type AbilityId, type AbilitySlot, type ClassId } from '../../data/abilities.ts';
import { DIVISIONS, EMBLEMS } from '../../data/divisions.ts';
import { ENEMY, type EnemyData, type EnemyKind } from '../../data/enemies.ts';
import { ABILITY_GLYPHS, NODE_GLYPHS, type Glyph } from '../../data/glyphs.ts';
import { CONSUMABLES, RESOURCES } from '../../data/goods.ts';
import { ITEMS, ITEM_IDS, STARTS, type Item, type Rarity, type Style } from '../../data/items.ts';
import { ARMORS, RINGS, SWORDS, type Stroke } from '../../data/looks.ts';
import { isMade, type Made } from '../../data/made.ts';
import { RARITY, type AbilityData, type AttackData, type Content, type FigureData, type LookData, type MadeKind, type RuleData, type StrokeData, type TierData } from '../../data/made/schema.ts';
import { LINES, NODES, NODE_IDS, ROOTS, TREES, type Division, type NodeId } from '../../data/nodes.ts';
import { STYLES } from '../../data/styles.ts';
import { PLANS, type PlanId } from '../../data/village.ts';
import { ADDED, WORLDS } from '../../data/worlds.ts';
import { KING, SLOTS, type Attack, type EnemyNumbers, type Slash } from '../../tuning.ts';
import { RULES, type Ability } from '../abilities.ts';
import { DEEDS, earn } from '../feats.ts';
import { TRAITS, type Hooks } from '../traits.ts';
import { ability } from './cast.ts';
import { compile, watch } from './engine.ts';
import { SCENES } from './scenes.ts';

/** One thing that was made: the number of its idea, and what is in it. */
export type Piece = { [K in MadeKind]: { id: number; kind: K; content: Content[K] } }[MadeKind];
export const keyOf = (id: number): Made => `made-${id}`;

/** Everything that others can refer to comes before them. */
const ORDER: MadeKind[] = ['resource', 'enemy', 'boss', 'class', 'item', 'node', 'consumable', 'chamber', 'world'];
export const inOrder = <T extends { id: number; kind: MadeKind }>(all: readonly T[]): T[] =>
  [...all].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.id - b.id);

const some = <T>(list: T[]): T[] | undefined => (list.length ? list : undefined);
const css = (color: string): number => Number.parseInt(color.slice(1), 16);
const stroke = ({ d, fill, line, width }: StrokeData): Stroke => ({ d, fill: fill || undefined, line: line || undefined, width: width || undefined });
const glyphOf = ({ line, fill, faintLine, faintFill }: Glyph): Glyph => ({ line: line || undefined, fill: fill || undefined, faintLine: faintLine || undefined, faintFill: faintFill || undefined });

/** Takes everything out again that was ever made. What is built in was never touched. */
export function clear(): void {
  const books: object[] = [ITEMS, STARTS, SWORDS, ARMORS, RINGS, STYLES, NODES, NODE_GLYPHS, ABILITY_GLYPHS, TREES, ROOTS, DIVISIONS, EMBLEMS, ABILITIES, CLASSES, ENEMY, RESOURCES, CONSUMABLES, PLANS, TRAITS, RULES, SCENES];
  for (const book of books) for (const key of Object.keys(book)) if (isMade(key)) delete (book as Record<string, unknown>)[key];
  const keep = <T>(list: T[], of: (one: T) => string): void => void list.splice(0, list.length, ...list.filter((one) => !isMade(of(one))));
  keep(ITEM_IDS, (id) => id);
  keep(NODE_IDS, (id) => id);
  keep(CLASS_IDS, (id) => id);
  keep(WORLDS, (w) => w.id);
  keep(LINES, ([a, b]) => (isMade(a) ? a : b));
  DEEDS.length = 0;
  Object.assign(ADDED, { rooms: { village: [], cellars: [], caves: [], depths: [] }, instead: {}, haunts: [], bosses: [], finds: [] });
}

/** Puts everything into the game. Whatever lacks something that it is made of stays out, and is returned. */
export function install(pieces: readonly Piece[]): Piece[] {
  clear();
  const missing: Piece[] = [];
  for (const piece of inOrder(pieces)) {
    try {
      put(piece);
    } catch {
      missing.push(piece);
    }
  }
  return missing;
}

/** Fails if something isn't there, before anything is changed. */
function need<T>(book: Record<string, T>, key: string): T {
  if (!Object.hasOwn(book, key)) throw new Error(`There is no ${key}`);
  return book[key];
}

export function put(piece: Piece): void {
  const key = keyOf(piece.id);
  switch (piece.kind) {
    case 'item': return putItem(key, piece.content);
    case 'node': return putNode(key, piece.content);
    case 'class': return putClass(key, piece.content);
    case 'enemy': return putEnemy(key, piece.content);
    case 'boss': return putBoss(key, piece.content);
    case 'chamber': return putChamber(key, piece.content);
    case 'resource': return putResource(key, piece.content);
    case 'consumable': return putConsumable(key, piece.content);
    case 'world': return putWorld(key, piece.content);
  }
}

// What the player has

const PLACE = { sword: SWORDS, armor: ARMORS, ring: RINGS };

function wear(key: Made, item: Omit<Item, 'tiers'>, tiers: TierData[], { long, body, under, over }: LookData): void {
  const traits = tiers.map((t, i): Item['tiers'][number] => {
    const id: Made = `${key}-tier${i}`;
    const active = t.trait.rules.length > 0;
    if (active) TRAITS[id] = compile(id, t.trait.rules);
    return {
      ...(t.damage[1] && { damage: [t.damage[0], t.damage[1]] as [number, number] }), ...(t.more && { more: t.more }), ...(t.health && { health: t.health }), ...(t.stamina && { stamina: t.stamina }),
      ...(t.guard[1] && { guard: [t.guard[0], t.guard[1]] as [number, number] }), ...(t.dash && { dash: t.dash }), ...(active && { trait: { id, name: t.trait.name, text: t.trait.text } }),
    };
  });
  ITEMS[key] = { ...item, tiers: traits };
  ITEM_IDS.push(key);
  if (item.slot === 'sword') PLACE.sword[key] = { long, strokes: over.map(stroke) };
  else if (item.slot === 'armor') PLACE.armor[key] = { body, under: some(under.map(stroke)), over: over.map(stroke) };
  else PLACE.ring[key] = over.map(stroke);
}

function putItem(key: Made, c: Content['item']): void {
  need(CLASSES, c.class);
  need(STYLES, c.style);
  const from = RARITY.indexOf(c.from) as Rarity;
  wear(key, { name: c.name, for: c.class as ClassId, slot: c.slot, style: c.style as Style, from, feat: c.deed.text, level: c.level || undefined, combo: c.swings === 'plain' ? undefined : c.swings }, c.tiers, c.look);
  DEEDS.push(watch(key, c.deed, (w) => earn(w, key)));
}

function putNode(key: Made, c: Content['node']): void {
  const tree = need(TREES as Record<string, readonly Division[]>, c.class);
  if (!tree.includes(c.school as Division)) throw new Error(`There is no ${c.school}`);
  for (const other of c.beside) need(NODES, other);
  learn(key, { ...c, school: c.school as Division });
  for (const other of c.beside) LINES.push([other as NodeId, key]);
}

function learn(key: Made, n: { name: string; text: string; at: number[]; rules: RuleData[]; glyph: Glyph; school: Division }): void {
  NODES[key] = { name: n.name, text: n.text, division: n.school, at: [n.at[0], n.at[1]] };
  NODE_IDS.push(key);
  NODE_GLYPHS[key] = glyphOf(n.glyph);
  TRAITS[key] = compile(key, n.rules);
  SCENES[key] = { rule: n.rules[0] };
}

const slashOf = ({ shots, spread, far, pierces, ...s }: Content['class']['primary']['combo'][number]): Slash => ({ ...s, ...(shots && { shots: { count: shots, spread, far, pierces } }) });

function putClass(key: Made, c: Content['class']): void {
  const slots: Exclude<AbilitySlot, 'slash'>[] = ['defend', 'move', 'ranged', 'special'];
  const own = (slot: AbilitySlot, a: { name: string; text: string; glyph: Glyph }): Made => {
    const id: Made = `${key}-${slot}`;
    ABILITIES[id] = { name: a.name, text: a.text };
    ABILITY_GLYPHS[id] = glyphOf(a.glyph);
    SCENES[id] = { slot, data: slot === 'slash' ? undefined : c[slot] };
    return id;
  };
  const abilities = { slash: own('slash', c.primary) } as Record<AbilitySlot, AbilityId>;
  for (const slot of slots) {
    const a: AbilityData = c[slot];
    if (a.is === 'own') (RULES as Record<string, Ability>)[(abilities[slot] = own(slot, a))] = ability(abilities[slot] as Made, slot, a);
    else abilities[slot] = a.is;
  }
  const school = (id: string): Made => `${key}-${id}`;
  const shapes = [EMBLEMS.general, EMBLEMS.paladin, EMBLEMS.duelist, EMBLEMS.berserker];
  c.schools.forEach((s, i) => {
    const id = school(s.id);
    DIVISIONS[id] = { name: i ? s.name : '', tone: i ? `--skill-${s.tone}` : '--led' };
    EMBLEMS[id] = { ...shapes[i], layers: s.emblem.map(({ tone, d }) => ({ tone, d, transform: 'translate(72 66) scale(.72)' })) };
    STYLES[id] = { name: i ? s.name : 'All-round', tone: i ? DIVISIONS[id].tone : '--skill-silver', ink: { ...EMBLEMS[id], layers: [] } };
  });
  TREES[key] = c.schools.map((s) => school(s.id));
  const nodeOf = (id: string): Made => `${key}-node-${id.replaceAll(' ', '-')}`;
  for (const n of c.nodes) learn(nodeOf(n.id), { ...n, school: school(n.school) });
  for (const [a, b] of c.lines) LINES.push([nodeOf(a), nodeOf(b)]);
  ROOTS[key] = c.nodes.filter((n) => n.start).map((n) => nodeOf(n.id));
  STARTS[key] = { sword: `${key}-sword`, armor: `${key}-armor`, ring: `${key}-ring` };
  for (const slot of ['sword', 'armor', 'ring'] as const) wear(STARTS[key][slot] as Made, { name: c[slot].name, for: key, slot, style: school(c.schools[0].id), from: 0 }, c[slot].tiers, c[slot].look);
  CLASSES[key] = { id: key, name: c.name, levels: { ...SLOTS, ...c.levels, slash: 0 }, abilities, combo: c.primary.combo.map(slashOf), staff: c.staff, light: css(c.light) };
  CLASS_IDS.push(key);
}

function putResource(key: Made, c: Content['resource']): void {
  RESOURCES[key] = { name: c.name, text: c.text, look: c.look.map(stroke) };
  ADDED.finds.push({ what: key, count: c.count, places: c.places });
}

function putConsumable(key: Made, c: Content['consumable']): void {
  for (const n of c.needs) need(RESOURCES as Record<string, unknown>, n.what);
  CONSUMABLES[key] = {
    name: c.name, text: c.text, look: c.look.map(stroke), needs: c.needs.map((n) => ({ what: n.what as Made, count: n.count })), time: c.time, carries: c.carries,
    now: c.do, lasts: c.lasts, hooks: c.lasts ? compile(key, c.rules) : ({} as Hooks),
  };
}

// Whom they meet

const WEIGHTS = {
  small: { light: 1.25, cost: 0.75, flinch: { slash: 0.35, finisher: 0.5 }, stubborn: false, xp: 2, worth: 1 },
  middle: { light: 0.7, cost: 2, flinch: { slash: 0.2, finisher: 0.5 }, stubborn: true, xp: 8, worth: 4 },
  heavy: { light: 0.06, cost: 3, flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 30, worth: 15 },
};

/** How far ahead the way of a shot is shown. */
const SHOWN = 460;
const attackOf = (a: AttackData): Attack => ({
  name: a.name, from: a.from, to: a.to, windup: a.windup, active: a.active, recovery: a.recovery, damage: a.damage, push: a.push,
  shape: a.kind === 'cut' ? { arc: a.arc, reach: a.reach } : a.kind === 'blow' ? { ahead: a.ahead, radius: a.radius } : { arc: 44, reach: 20 },
  ...(a.low && { low: true }), ...(a.heavy && { heavy: true }), ...(a.back && { back: a.back }), ...(a.hugged && { hugged: a.hugged }),
  ...(a.kind === 'shot' ? { leap: Math.min(a.to, SHOWN), shoots: { what: 'shot' as const, speed: a.speed, count: a.shots || 1, spread: a.spread } } : a.leap && { leap: a.leap }),
});
const lookOf = (f: FigureData): EnemyData['look'] => ({
  color: css(f.color), wears: f.wears === 'drawn' ? 'skin' : f.wears, ears: f.ears, weapon: 'knife',
  drawn: { plain: f.wears === 'drawn', under: f.under.map(stroke), over: f.over.map(stroke), weapon: f.weapon.map(stroke), long: f.long },
});

function putEnemy(key: Made, c: Content['enemy']): void {
  const { worth, ...weight } = WEIGHTS[c.weight];
  const numbers: EnemyNumbers = {
    ...weight, radius: c.radius, health: c.health, speed: c.speed, turn: c.turn, hold: c.hold, shy: c.shy, rest: [c.rest[0], c.rest[1]], attacks: c.attacks.map(attackOf),
    ...(c.hops && { hop: { chance: c.hops, far: 62, time: 0.17, again: 2.2 } }),
  };
  ENEMY[key] = { ...numbers, name: c.name, worth, sneaky: c.sneaky, look: lookOf(c.look) };
  if (c.insteadOf !== 'nobody' && c.places.length) ADDED.haunts.push({ kind: key, insteadOf: c.insteadOf, places: c.places });
}

function putBoss(key: Made, c: Content['boss']): void {
  for (const kind of c.calls) need(ENEMY, kind);
  ENEMY[key] = {
    name: c.name, worth: 0, radius: c.radius, health: c.health, speed: c.speed, turn: c.turn, light: 0, cost: 0, hold: 0, shy: 0, rest: [c.rest[0], c.rest[1]], flinch: { slash: 0, finisher: 0 }, stubborn: true, xp: 100,
    attacks: c.attacks.map(({ attack, next, charges, trails, quenches }) => {
      const a = attackOf(attack);
      return { ...a, ...(next && { next }), ...(charges && { charges, active: 2.4, leap: 640 }), ...(quenches && { quenches }), ...(trails && a.shoots && { shoots: { ...a.shoots, what: 'ember' as const } }) };
    }),
    look: lookOf(c.look),
    boss: { ...KING, near: [c.near[0], c.near[1]], afar: [c.afar[0], c.afar[1]], turnsAt: c.turnsAt, burns: c.burns, calls: c.calls },
  };
  if (c.place === 'village') ADDED.bosses.push(key);
}

// Where they meet them

const planOf = (id: string): PlanId => (/^\d+$/.test(id) ? Number(id) : (id as Made));

function putChamber(key: Made, c: Content['chamber']): void {
  for (const { kind } of c.who) need(ENEMY, kind);
  PLANS[key] = {
    name: c.name, district: c.place === 'world' ? 'cellars' : c.place, hall: c.hall, floor: c.floor, rows: c.rows,
    who: Object.fromEntries(c.who.map((g) => [g.letter, { kind: g.kind as EnemyKind, looks: g.looks, walks: g.walks || undefined }])), patches: c.patches.map((p) => [p.floor, p.x, p.y, p.w, p.h]),
  };
  if (c.instead) ADDED.instead[Number(c.instead)] = key;
  else if (c.place !== 'world' && !c.hall) ADDED.rooms[c.place].push(key);
}

function putWorld(key: Made, c: Content['world']): void {
  for (const id of [c.start, c.hall, ...c.districts.flatMap((d) => d.rooms)]) need(PLANS, id);
  need(ENEMY, c.boss);
  WORLDS.push({
    id: key, name: c.name, level: c.level, island: c.island,
    layout: { start: planOf(c.start), hall: planOf(c.hall), boss: c.boss as EnemyKind, districts: c.districts.map((d) => ({ like: d.like, dark: css(d.dark), rooms: d.rooms.map(planOf) })) },
  });
}
