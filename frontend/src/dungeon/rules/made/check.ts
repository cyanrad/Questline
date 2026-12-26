import { CLASSES, type ClassId } from '../../data/abilities.ts';
import { ENEMY, isBoss, type EnemyKind } from '../../data/enemies.ts';
import { CONSUMABLES, RESOURCES } from '../../data/goods.ts';
import { ITEMS, ITEM_IDS, statsAt, type Rarity, type Slot } from '../../data/items.ts';
import { isMade } from '../../data/made.ts';
import { FOES, KINDS, RARITY, type AbilityData, type AttackData, type Condition, type Content, type Effect, type LookData, type MadeKind, type RuleData, type TierData } from '../../data/made/schema.ts';
import { LINES, NODES, TREES, nodesOf, type Division, type NodeId } from '../../data/nodes.ts';
import { PRACTICE } from '../../data/rooms.ts';
import { PLANS } from '../../data/village.ts';
import { WORLDS } from '../../data/worlds.ts';
import { STEP } from '../../tuning.ts';
import { World } from '../world.ts';
import { install, keyOf, put, type Piece } from './install.ts';
import { faultsOf } from './rooms.ts';
import { faultOf } from './svg.ts';

/**
 * Whether something that was made is worth being in the game. It says everything that is wrong at once, in words that
 * help to put it right. An empty list means that it plays, and that its strength is about that of what exists.
 */
type Say = (complaint: string) => void;
type Where = 'rule' | 'cast' | 'brew';

/** Does it have the right form at all? That much is asked every time that it is put into the game. */
export function shapeOf(kind: MadeKind, content: unknown): string[] {
  const wrong: string[] = [];
  KINDS[kind].check(content, '', (c) => wrong.push(c));
  if (!wrong.length && kind === 'world') {
    const fault = faultOf((content as Content['world']).island, 40);
    if (fault) wrong.push(`island: ${fault}`);
  }
  return wrong;
}

/** Tries it out next to everything else that was made. Afterwards what was in the game before is in it again. */
export function check(piece: { id: number; kind: MadeKind; content: unknown }, others: readonly Piece[], now: readonly Piece[] = others): string[] {
  const shape = shapeOf(piece.kind, piece.content);
  if (shape.length) return shape.slice(0, 12);
  const wrong: string[] = [];
  const say: Say = (c) => void (wrong.length < 12 && !wrong.includes(c) && wrong.push(c));
  const rest = others.filter((o) => o.id !== piece.id);
  const it = piece as Piece;
  install(rest);
  try {
    twin(it, rest, say);
    ofTexts('', piece.content, say);
    before(it, say);
    if (!wrong.length) {
      put(it);
      after(it, say);
    }
  } catch (e) {
    say(e instanceof Error ? e.message : String(e));
  } finally {
    install(now);
  }
  return wrong;
}

function twin(piece: Piece, others: readonly Piece[], say: Say): void {
  const names: Partial<Record<MadeKind, string[]>> = {
    item: Object.values(ITEMS).map((i) => i.name), node: Object.values(NODES).map((n) => n.name), class: Object.values(CLASSES).map((c) => c.name),
    enemy: Object.values(ENEMY).map((e) => e.name), boss: Object.values(ENEMY).map((e) => e.name), chamber: Object.values(PLANS).map((p) => p.name),
    resource: Object.values(RESOURCES).map((r) => r.name), consumable: Object.values(CONSUMABLES).map((c) => c.name), world: WORLDS.map((w) => w.name),
  };
  const all = [...(names[piece.kind] ?? []), ...others.filter((o) => o.kind === piece.kind).map((o) => o.content.name)];
  if (all.some((n) => n.toLowerCase() === piece.content.name.trim().toLowerCase())) say(`there is already something called ${piece.content.name}`);
}

/** Texts are for somebody who plays, and not for somebody who reads the rules. */
function ofTexts(at: string, value: unknown, say: Say): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, inside] of Object.entries(value)) {
    const here = Array.isArray(value) ? `${at}[${key}]` : at ? `${at}.${key}` : key;
    const formula = key === 'text' && typeof inside === 'string' && /\b\d+(\.\d+)?\s?[x\u00d7](?![a-z])/i.exec(inside);
    if (formula) say(`${here}: "${formula[0]}" reads like a formula. Say it in words, like "for your damage" or "for half as much again"`);
    ofTexts(here, inside, say);
  }
}

function before(piece: Piece, say: Say): void {
  switch (piece.kind) {
    case 'item': return ofItem(piece.content, say);
    case 'node': return ofNode(piece.content, say);
    case 'class': return ofClass(piece.content, say);
    case 'enemy': return ofEnemy(piece.content, say);
    case 'boss': return ofBoss(piece.content, say);
    case 'chamber': return ofChamber(piece.content, say);
    case 'resource': return ofResource(piece.content, say);
    case 'consumable': return ofConsumable(piece.content, say);
    case 'world': return ofWorld(piece.content, say);
  }
}

function after(piece: Piece, say: Say): void {
  const key = keyOf(piece.id);
  if (piece.kind === 'chamber') faultsOf(key).forEach(say);
  if (piece.kind === 'enemy' || piece.kind === 'boss') for (const c of misses(key)) say(c);
}

// Rules

/** At which moments there is a hit whose damage can still change, any hit, or somebody at all. */
const HITS: RuleData['when'][] = ['before-hit', 'hit', 'kill'];
const SOMEBODY: RuleData['when'][] = [...HITS, 'deflect', 'perfect-dodge', 'hurt', 'leap-over'];
/** They happen all the time, so a rule about them needs something that the player has to bring about. */
const COMMON: RuleData['when'][] = ['slash', 'before-hit', 'hit', 'kill', 'dash', 'drank', 'ability', 'full-ray'];
/** Conditions that come true by themselves. */
const IDLE: Condition['what'][] = ['health-above', 'small', 'no-flag', 'by-slash'];

const HARM: Effect['what'][] = ['burst', 'cut', 'lance', 'shots', 'slam', 'leap'];
/** What an effect can't do without. */
const NEEDS: Partial<Record<Effect['what'], (keyof Effect)[]>> = {
  times: ['times'], extra: ['count'], push: ['reach'], heal: ['count'], stamina: ['count'], resolve: ['count'], mark: ['name'], unmark: ['name'], flag: ['name', 'seconds'], 'end-flag': ['name'], count: ['name'], reset: ['name'],
  burst: ['times', 'wide'], cut: ['times', 'reach', 'wide'], lance: ['times', 'reach', 'wide'], shots: ['times', 'count', 'reach'], slam: ['times', 'reach', 'wide'], ring: ['wide', 'seconds'], fire: ['wide', 'seconds'], ignite: ['seconds'],
  decoy: ['seconds'], pull: ['reach'], slow: ['seconds'], leap: ['reach'], teleport: ['reach'], slide: ['reach'], guard: ['seconds'], mercy: ['seconds'],
};
/** The most that it can be good for. */
const MOST: Partial<Record<Effect['what'], Partial<Record<'times' | 'count' | 'seconds' | 'reach' | 'wide', number>>>> = {
  extra: { count: 25 }, heal: { count: 15 }, stamina: { count: 50 }, resolve: { count: 25 }, stun: { seconds: 2, reach: 140 }, decoy: { seconds: 2.5 }, guard: { seconds: 0.5 }, mercy: { seconds: 0.4 }, shots: { count: 9 },
  burst: { wide: 150 }, slam: { wide: 130 }, lance: { wide: 40 }, ring: { wide: 130, seconds: 5 }, fire: { wide: 110, seconds: 5 }, slow: { seconds: 5 }, ignite: { seconds: 5 }, leap: { reach: 260, wide: 120 }, teleport: { reach: 280 }, slide: { reach: 170 }, pull: { reach: 230 },
};

function ofEffect(at: string, f: Effect, where: Where, when: RuleData['when'] | null, say: Say): void {
  for (const field of NEEDS[f.what] ?? []) if (!f[field]) say(`${at}: ${f.what} needs ${field}`);
  for (const [field, most] of Object.entries(MOST[f.what] ?? {})) if (f[field as 'times'] > most) say(`${at}: ${field} of ${f.what} is ${f[field as 'times']}, and ${most} is the most`);
  if (where !== 'cast' && HARM.includes(f.what) && f.times > 2) say(`${at}: ${f.what} hits for ${f.times} times the weapon. What a rule sets off does at most 2`);
  if (f.what === 'times' && (f.times > 2.5 || f.times < 0.25 || f.times === 1)) say(`${at}: times is from 0.25 to 2.5, and 1 changes nothing`);
  const damage = ['times', 'extra', 'as-behind'].includes(f.what);
  if (damage && when !== 'before-hit') say(`${at}: ${f.what} changes a hit that is about to land, so it only works with before-hit`);
  if (['finish', 'best'].includes(f.what) && when !== 'before-hit' && when !== 'slash') say(`${at}: ${f.what} only works with slash or before-hit`);
  if (f.what === 'free' && when !== 'slash') say(`${at}: free only works with slash`);
  if (['mark', 'unmark', 'push'].includes(f.what) && !(when && SOMEBODY.includes(when))) say(`${at}: ${f.what} needs somebody, and there is nobody at this moment`);
  if (['mark', 'unmark'].includes(f.what) && when === 'kill') say(`${at}: whoever was killed can't be marked any more`);
  if (['stun', 'slow', 'ignite'].includes(f.what) && !f.reach && !(when && SOMEBODY.includes(when))) say(`${at}: ${f.what} needs reach here, because there is nobody in particular at this moment`);
  if (damage && f.after) say(`${at}: ${f.what} can't wait`);
  if (['leap', 'guard'].includes(f.what) && where !== 'cast') say(`${at}: ${f.what} is only for abilities`);
}

function ofRules(at: string, rules: RuleData[], where: Where, say: Say): void {
  rules.forEach((r, i) => {
    const here = `${at}[${i}]`;
    for (const c of r.if) {
      const of = `${here}: the condition ${c.what}`;
      if (['behind', 'unaware', 'by-slash', 'by-ability', 'by-fire'].includes(c.what) && !HITS.includes(r.when)) say(`${of} needs a hit, so when has to be before-hit, hit or kill`);
      if (c.what === 'by-fire' && r.when !== 'kill') say(`${of} only works with kill`);
      if (c.what === 'finisher' && !HITS.includes(r.when) && r.when !== 'slash') say(`${of} needs slash, before-hit, hit or kill`);
      if (['stunned', 'small', 'heavy', 'burning', 'marked'].includes(c.what) && !SOMEBODY.includes(r.when)) say(`${of} needs somebody, and there is nobody at this moment`);
      if (['marked', 'flag', 'no-flag', 'count'].includes(c.what) && !c.name) say(`${of} needs a name`);
      if (c.what === 'slot' && (r.when !== 'ability' || !['defend', 'move', 'ranged', 'special'].includes(c.name))) say(`${of} needs when ability, and one of defend, move, ranged, special as its name`);
      if (['health-below', 'health-above', 'stamina-below'].includes(c.what) && (c.amount <= 0 || c.amount >= 1)) say(`${of} needs a part between 0 and 1`);
      if (['count', 'surrounded', 'untouched'].includes(c.what) && c.amount <= 0) say(`${of} needs an amount`);
    }
    r.do.forEach((f, j) => ofEffect(`${here}.do[${j}]`, f, where, r.when, say));
    const works = r.if.some((c) => !IDLE.includes(c.what)) || r.every >= 2 || r.rest >= 3;
    if (where === 'rule' && COMMON.includes(r.when) && !works) say(`${here}: it happens at every ${r.when} without anybody doing anything for it. Give it a condition that the player brings about, every from 2, or rest from 3`);
    if (where === 'rule' && r.do.some((f) => f.what === 'heal') && r.rest < 3 && ['slash', 'before-hit', 'hit', 'dash'].includes(r.when)) say(`${here}: healing at every ${r.when} makes flasks pointless. Give it rest from 3, or a harder moment`);
  });
}

/** Names that are only set, or only asked for, do nothing. */
function ofNames(at: string, rules: RuleData[], casts: Effect[], say: Say): void {
  const sets = [...rules.flatMap((r) => r.do), ...casts];
  const asks = rules.flatMap((r) => r.if);
  for (const [does, asked] of [['mark', ['marked']], ['flag', ['flag', 'no-flag']], ['count', ['count']]] as const) {
    const made = new Set(sets.filter((f) => f.what === does).map((f) => f.name));
    const used = new Set(asks.filter((c) => (asked as readonly string[]).includes(c.what)).map((c) => c.name));
    for (const name of used) if (!made.has(name)) say(`${at}: something waits for the ${does} "${name}", but nothing ever sets it`);
    for (const name of made) if (!used.has(name)) say(`${at}: the ${does} "${name}" is set, but nothing ever asks for it`);
    if (does === 'count') for (const name of used) if (!sets.some((f) => f.what === 'reset' && f.name === name)) say(`${at}: the count "${name}" is never reset, so from then on it is always true`);
  }
}

// Items

/** Whatever is worn, by what one rarity of it is worth: the middle of its damage, how much it lets somebody survive, or what it adds. */
const worth = (slot: Slot, s: { damage?: [number, number]; health?: number; guard?: [number, number]; more?: number }): number =>
  slot === 'sword' ? ((s.damage?.[0] ?? 0) + (s.damage?.[1] ?? 0)) / 2 : slot === 'armor' ? (s.health ?? 0) / (1 - ((s.guard?.[0] ?? 0) + (s.guard?.[1] ?? 0)) / 200) : (s.more ?? 0);
const UNIT: Record<Slot, string> = { sword: 'the middle of its damage', armor: 'health divided by the part of the damage that gets through', ring: 'more' };

/** What those that exist are worth at some rarity, a bit widened. */
function band(slot: Slot, who: ClassId, rarity: Rarity): [number, number] {
  const like = isMade(who) ? 'warrior' : who;
  const all = ITEM_IDS.map((id) => ITEMS[id]).filter((i) => i.slot === slot && (i.for ?? 'warrior') === like && i.from <= rarity).map((i) => worth(slot, statsAt(i, rarity)));
  const [least, most] = [Math.min(...all), Math.max(...all)];
  return slot === 'ring' ? [Math.max(0, least - 1), most + 1] : [least * 0.92, most * 1.08];
}

const round = (n: number): number => Math.round(n * 10) / 10;

function ofTiers(at: string, slot: Slot, who: ClassId, from: number, tiers: TierData[], say: Say): void {
  if (tiers.length !== 5 - from) say(`${at}: from ${RARITY[from]} to legendary there are ${5 - from} rarities, but ${tiers.length} tiers`);
  let [damage, health, guard, more] = [[0, 0], 0, [0, 0], 0];
  let last = -1;
  tiers.forEach((t, i) => {
    const rarity = Math.min(4, from + i) as Rarity;
    const here = `${at}[${i}] (${RARITY[rarity]})`;
    if (slot !== 'sword' && t.damage.some((n) => n)) say(`${here}: only swords have damage`);
    if (slot !== 'armor' && (t.health || t.stamina || t.guard.some((n) => n) || t.dash)) say(`${here}: only armor has health, stamina, guard and dash`);
    if (t.stamina && (t.stamina < 80 || t.stamina % 10)) say(`${here}: stamina is ${t.stamina}, but goes in tens from 80 for a wall of steel to 150 for the lightest leather`);
    if (slot !== 'ring' && t.more) say(`${here}: only rings have more`);
    if (t.damage[1]) damage = t.damage;
    if (t.health) health = t.health;
    if (t.guard[1]) guard = t.guard;
    if (t.more) more = t.more;
    if (damage[0] > damage[1] || guard[0] > guard[1]) say(`${here}: the lowest comes before the highest`);
    const value = worth(slot, { damage: damage as [number, number], health, guard: guard as [number, number], more });
    const [least, most] = band(slot, who, rarity);
    if (value < least || value > most) say(`${here}: ${UNIT[slot]} is ${round(value)}, but what exists goes from ${round(least)} to ${round(most)}`);
    if (value < last) say(`${here}: it is weaker than the rarity before`);
    last = value;
    const does = t.trait.rules.length > 0;
    const { name, text } = t.trait;
    if (!!text !== does) say(`${here}: a trait has rules and a text that says exactly what they do, or neither`);
    if (i && does && !name) say(`${here}: what a rarity adds needs a name`);
    if (!does && (rarity === 2 || rarity === 4)) say(`${here}: rare and legendary add something to do, not just numbers`);
    if (i && does && (rarity === 1 || rarity === 3)) say(`${here}: uncommon and epic only raise numbers`);
    ofRules(`${here}.trait.rules`, t.trait.rules, 'rule', say);
  });
  ofNames(at, tiers.flatMap((t) => t.trait.rules), [], say);
}

function ofLook(at: string, slot: Slot, { long, body, under, over }: LookData, say: Say): void {
  if (over.length < 3) say(`${at}: over has ${over.length} strokes. It needs at least 3 to look like anything`);
  if (slot === 'sword' ? long < 36 : long) say(`${at}: ${slot === 'sword' ? 'a sword is 36 to 58 long' : 'long is 0 for anything but a sword'}`);
  if (slot === 'armor' && body && lightOf(body) < 0.38) say(`${at}: the body is so dark that nobody finds themselves in the dark. Keep dark colors for the hood and the details`);
  if (slot === 'armor' ? !body : body || under.length) say(`${at}: ${slot === 'armor' ? 'armor needs the color of its body' : 'only armor has a body and something under it'}`);
}

/** How a class can be played, by what its items are for. */
export const stylesOf = (who: ClassId): string[] =>
  [...new Set([...TREES[who].filter((d) => !['general', 'arcane'].includes(d)), ...ITEM_IDS.filter((id) => (ITEMS[id].for ?? 'warrior') === who).map((id) => ITEMS[id].style)])];

function ofItem(c: Content['item'], say: Say): void {
  if (!CLASSES[c.class as ClassId]) return say(`there is no class ${c.class}. There are: ${Object.keys(CLASSES).join(', ')}`);
  const who = c.class as ClassId;
  if (!stylesOf(who).includes(c.style)) say(`style is ${c.style}, but for the ${CLASSES[who].name} it is one of: ${stylesOf(who).join(', ')}`);
  if (c.swings !== 'plain' && (c.slot !== 'sword' || who !== 'warrior')) say('only swords of the warrior swing in another way, so swings is plain');
  ofTiers('tiers', c.slot, who, RARITY.indexOf(c.from), c.tiers, say);
  ofLook('look', c.slot, c.look, say);
  const { deed } = c;
  if (deed.text.length < 8) say('deed.text has to say what has to be done');
  ofRules('deed', [{ when: deed.when, if: deed.if, do: [], every: 1, rest: 0 }], 'brew', say);
  if (deed.if.some((f) => ['marked', 'flag', 'no-flag', 'count'].includes(f.what))) say('deed: it can only ask for what everybody can do before having the item, so no marks, flags or counts');
  if (COMMON.includes(deed.when) && !deed.if.some((f) => !IDLE.includes(f.what)) && !deed.unhurt) say(`deed: a ${deed.when} just happens. Ask for one that takes some skill, with a condition or without being hurt`);
}

// Trees

interface Knot { id: string; name: string; at: number[] }

function ofPlaces(at: string, nodes: Knot[], lines: [string, string][], fresh: Set<string>, say: Say): void {
  const of = (id: string): Knot => nodes.find((n) => n.id === id)!;
  for (const a of nodes) if (fresh.has(a.id)) for (const b of nodes) {
    if (a.id === b.id) continue;
    const far = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    if (far < 1.1) say(`${at}: ${a.name} and ${b.name} are ${round(far)} apart, but need 1.1`);
  }
  for (const [one, two] of lines) {
    const [a, b] = [of(one), of(two)];
    const new_ = fresh.has(one) || fresh.has(two);
    const far = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    if (new_ && far > 3.4) say(`${at}: ${a.name} and ${b.name} are joined, but ${round(far)} apart. At most 3.4`);
    for (const n of nodes) {
      if (n === a || n === b || (!new_ && !fresh.has(n.id)) || far > 8) continue;
      const t = Math.max(0, Math.min(1, ((n.at[0] - a.at[0]) * (b.at[0] - a.at[0]) + (n.at[1] - a.at[1]) * (b.at[1] - a.at[1])) / (far * far)));
      if (Math.hypot(n.at[0] - a.at[0] - t * (b.at[0] - a.at[0]), n.at[1] - a.at[1] - t * (b.at[1] - a.at[1])) < 0.55) say(`${at}: the line from ${a.name} to ${b.name} runs through ${n.name}`);
    }
  }
}

function ofGlyph(at: string, g: { line: string; fill: string }, say: Say): void {
  if (!g.line && !g.fill) say(`${at}: a sign needs lines or shapes`);
}

function ofNode(c: Content['node'], say: Say): void {
  const who = c.class as ClassId;
  if (!CLASSES[who]) return say(`there is no class ${c.class}. There are: ${Object.keys(CLASSES).join(', ')}`);
  if (!TREES[who].includes(c.school as Division)) say(`school is ${c.school}, but the ${CLASSES[who].name} has: ${TREES[who].join(', ')}`);
  const tree = nodesOf(who);
  for (const id of c.beside) if (!tree.includes(id as NodeId)) return say(`beside: ${id} is no node of the ${CLASSES[who].name}. There are: ${tree.join(', ')}`);
  const nodes = [...tree.map((id) => ({ id: id as string, name: NODES[id].name, at: NODES[id].at as number[] })), { id: 'new', name: c.name, at: c.at }];
  const lines = LINES.filter(([a]) => tree.includes(a)) as [string, string][];
  ofPlaces('at', nodes, [...lines, ...c.beside.map((id): [string, string] => [id, 'new'])], new Set(['new']), say);
  ofRules('rules', c.rules, 'rule', say);
  ofNames('rules', c.rules, [], say);
  ofGlyph('glyph', c.glyph, say);
}

// Classes

const GOES: Effect['what'][] = ['leap', 'teleport', 'slide'];

function ofAbility(at: 'defend' | 'move' | 'ranged' | 'special', a: AbilityData, say: Say): void {
  if (a.is !== 'own') {
    const fits: Record<string, string> = { deflect: 'defend', vault: 'move', blink: 'move', hook: 'ranged', reckoning: 'special' };
    if (fits[a.is] !== at) say(`${at}: ${a.is} is for ${fits[a.is]}`);
    return;
  }
  if (!a.name || a.text.length < 10) say(`${at}: it needs a name, and a text that says exactly what it does`);
  if (!a.do.length) return say(`${at}: it does nothing`);
  ofGlyph(`${at}.glyph`, a.glyph, say);
  a.do.forEach((f, i) => ofEffect(`${at}.do[${i}]`, f, 'cast', null, say));
  const last = [...a.do].sort((x, y) => x.after - y.after);
  if (last.some((f, i) => f.what === 'leap' && i < last.length - 1)) say(`${at}: a leap comes last`);
  const does = (what: Effect['what'][]): boolean => a.do.some((f) => what.includes(f.what));
  const power = a.do.filter((f) => HARM.includes(f.what)).reduce((sum, f) => sum + f.times * (f.what === 'shots' ? Math.max(1, f.count / 2) : 1), 0);
  const most = { defend: 1.5, move: 2, ranged: 2.5, special: 6 }[at];
  if (power > most) say(`${at}: all of it together hits for ${round(power)} times the weapon, and ${most} is the most`);
  if (at === 'defend' && (!does(['guard']) || a.windup > 0.05)) say('defend: it needs guard, with at most 0.05 of windup, or it always comes too late');
  if (at === 'move' && !does(GOES)) say(`move: it has to get somewhere, with one of ${GOES.join(', ')}`);
  if (at === 'special' && (power < 2.5 || a.windup < 0.25)) say(`special: it costs a full bar of Resolve, so it hits for at least 2.5 times the weapon (now ${round(power)}), after a windup from 0.25`);
  if (at === 'ranged' && !does([...HARM, 'pull', 'fire', 'slow', 'stun', 'decoy'])) say('ranged: it has to reach somebody from afar');
}

function ofClass(c: Content['class'], say: Say): void {
  const { combo } = c.primary;
  combo.forEach((s, i) => { if (s.finisher !== (i === combo.length - 1)) say(`primary.combo[${i}]: ${i === combo.length - 1 ? 'the last one is the finisher' : 'only the last one is a finisher'}`); });
  combo.forEach((s, i) => { if (s.shots && s.far < 80) say(`primary.combo[${i}]: its shots only get ${s.far} far. From 80`); });
  // How much it hits in a second, where shots mostly miss with half of them, and a finisher counts one and a half times.
  const rate = combo.reduce((sum, s) => sum + (s.shots ? (1 + s.shots) / 2 : 1) * (s.finisher ? 1.5 : 1), 0) / combo.reduce((sum, s) => sum + s.windup + s.active + s.recovery * 0.65, 0);
  if (rate < 1.7 || rate > 4.2) say(`primary.combo: it hits ${round(rate)} times in a second, and the warrior 2.8. Stay between 1.7 and 4.2 with wind-up, active and recovery`);
  const stamina = combo.reduce((sum, s) => sum + s.stamina, 0) / combo.reduce((sum, s) => sum + s.windup + s.active + s.recovery * 0.65, 0);
  if (stamina < 18) say(`primary.combo: it costs ${round(stamina)} stamina in a second, and the warrior 35. From 18, or nobody ever has to stop`);
  for (const slot of ['defend', 'move', 'ranged', 'special'] as const) ofAbility(slot, c[slot], say);
  ofGlyph('primary.glyph', c.primary.glyph, say);
  if (lightOf(c.light) < 0.7) say('light: it has to be pale, because it is what they see by');
  if (new Set(Object.values(c.levels)).size < 4) say('levels: each ability opens at another level');
  if (['defend', 'move', 'ranged', 'special'].filter((s) => c[s as 'move'].is === 'own').length < 2) say('at least two of the four abilities have to be its own, or it is just another warrior');

  const [ids, schools] = [c.nodes.map((n) => n.id), c.schools.map((s) => s.id)];
  if (new Set(ids).size < ids.length) say('nodes: two have the same id');
  if (new Set(schools).size < 4) say('schools: two have the same id');
  c.schools.forEach((s, i) => { if (i ? !s.name : s.name) say(`schools[${i}]: ${i ? 'it needs a name' : 'the general one has no name'}`); });
  if (new Set(c.schools.slice(1).map((s) => s.tone)).size < 3) say('schools: each has another tone');
  for (const id of [...ids, ...schools]) if (!/^[a-z][a-z0-9 ]*$/.test(id)) say(`${id}: an id is lower case letters, numbers and spaces`);
  for (const n of c.nodes) {
    if (!schools.includes(n.school)) say(`nodes: ${n.id} belongs to ${n.school}, which is none of the schools`);
    ofRules(`nodes ${n.id}`, n.rules, 'rule', say);
    ofGlyph(`nodes ${n.id}`, n.glyph, say);
  }
  schools.forEach((s, i) => { const count = c.nodes.filter((n) => n.school === s).length; if (count < (i ? 3 : 2)) say(`schools: ${s} has ${count} nodes. At least ${i ? 3 : 2}`); });
  ofNames('nodes', c.nodes.flatMap((n) => n.rules), (['defend', 'move', 'ranged', 'special'] as const).flatMap((s) => c[s].do), say);
  for (const [a, b] of c.lines) if (!ids.includes(a) || !ids.includes(b) || a === b) return say(`lines: ${a} to ${b} joins nothing`);
  ofPlaces('nodes', c.nodes, c.lines as [string, string][], new Set(ids), say);
  const starts = c.nodes.filter((n) => n.start);
  if (starts.length < 2 || starts.length > 5) say(`nodes: ${starts.length} of them can be learnt first. It has to be 2 to 5`);
  const reached = new Set(starts.map((n) => n.id));
  for (const id of reached) for (const [a, b] of c.lines) if (a === id) reached.add(b); else if (b === id) reached.add(a);
  for (const id of ids) if (!reached.has(id)) say(`nodes: nobody can ever get to ${id}`);
  for (const slot of ['sword', 'armor', 'ring'] as const) {
    ofTiers(`${slot}.tiers`, slot, 'warrior', 0, c[slot].tiers, say);
    ofLook(`${slot}.look`, slot, c[slot].look, say);
  }
}

// Enemies

/** What fits to the size of somebody: health, damage, and how much warning that takes. */
const BODY = {
  small: { radius: [6, 10], health: [2, 12], damage: 16, speed: 260 },
  middle: { radius: [9, 17], health: [12, 40], damage: 28, speed: 215 },
  heavy: { radius: [18, 30], health: [45, 120], damage: 55, speed: 150 },
};
/** The wind-up that an attack needs, by what it does. */
const warning = (damage: number): number => Math.min(0.9, 0.24 + damage * 0.011);

function ofAttack(at: string, a: AttackData, say: Say): void {
  if (a.from >= a.to) say(`${at}: from has to be less than to`);
  if (a.windup < warning(a.damage)) say(`${at}: ${a.damage} damage needs ${Math.ceil(warning(a.damage) * 100) / 100} s of windup, so that one can see it coming`);
  if (a.kind === 'cut' && (!a.arc || !a.reach)) say(`${at}: a cut needs arc and reach`);
  if (a.kind === 'blow' && !a.radius) say(`${at}: a blow needs radius`);
  if (a.kind === 'shot' && !a.speed) say(`${at}: a shot needs speed`);
  if (a.kind === 'shot' && a.leap) say(`${at}: a shot doesn't leap`);
}

function ofFigure(f: Content['enemy']['look'], say: Say): void {
  if (f.wears === 'drawn' && f.over.length < 4) say('look: when only your own drawing is on it, over needs at least 4 strokes, with eyes among them');
  if (lightOf(f.color) < 0.32) say('look: the color of the body is so dark that nobody would see it at night');
}

/** How light a color looks, from 0 to 1. */
const lightOf = (color: string): number => {
  const n = Number.parseInt(color.slice(1), 16);
  return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
};

function ofEnemy(c: Content['enemy'], say: Say): void {
  const body = BODY[c.weight];
  for (const part of ['radius', 'health'] as const) if (c[part] < body[part][0] || c[part] > body[part][1]) say(`${part} is ${c[part]}, but for a ${c.weight} one it is from ${body[part][0]} to ${body[part][1]}`);
  if (c.speed > body.speed) say(`speed is ${c.speed}, but a ${c.weight} one is at most ${body.speed} fast`);
  c.attacks.forEach((a, i) => {
    ofAttack(`attacks[${i}]`, a, say);
    if (a.damage > body.damage) say(`attacks[${i}]: ${a.damage} damage is too much for a ${c.weight} one. At most ${body.damage}`);
  });
  if (!c.attacks.some((a) => a.to >= c.hold)) say(`it waits ${c.hold} away for its turn, but no attack is used from there. Give one a larger to, or lower hold`);
  if (c.rest[0] > c.rest[1]) say('rest: the lowest comes first');
  if ((c.insteadOf === 'nobody') !== !c.places.length) say('insteadOf and places belong together: both, or nobody and no places');
  ofFigure(c.look, say);
}

function ofBoss(c: Content['boss'], say: Say): void {
  const names = c.attacks.map((a) => a.attack.name);
  if (new Set(names).size < names.length) say('attacks: two have the same name');
  c.attacks.forEach(({ attack, next, charges, trails }, i) => {
    ofAttack(`attacks[${i}].attack`, attack, say);
    if (attack.damage > 45) say(`attacks[${i}]: ${attack.damage} damage. At most 45, so that nobody dies of two`);
    if (next && !names.includes(next)) say(`attacks[${i}]: next is ${next}, which is none of its attacks`);
    if (charges && (charges < 420 || attack.kind !== 'cut')) say(`attacks[${i}]: a charge is a cut, and from 420 fast`);
    if (trails && attack.kind !== 'shot') say(`attacks[${i}]: only shots leave a trail`);
  });
  for (const [place, lists] of [['near', c.near], ['afar', c.afar]] as const) for (const list of lists) for (const name of list) {
    const a = c.attacks.find((o) => o.attack.name === name)?.attack;
    if (!a) say(`${place}: ${name} is none of its attacks`);
    else if (place === 'near' && a.from > 140) say(`near: ${name} is only used from ${a.from} away`);
    else if (place === 'afar' && a.to < 400) say(`afar: ${name} only gets ${a.to} far`);
  }
  const used = new Set([...c.near.flat(), ...c.afar.flat()]);
  for (const a of c.attacks) if (a.next) used.add(a.next);
  for (const name of names) if (!used.has(name)) say(`attacks: ${name} is never used`);
  const both = (half: number): string => [...c.near[half], '|', ...c.afar[half]].sort().join();
  if (both(0) === both(1)) say('near and afar: the second half has to ask for something else than the first');
  if (c.rest[0] > c.rest[1]) say('rest: the lowest comes first');
  if (!c.burns && !c.calls.length) say('when the second half begins, his hall burns or somebody comes to help him, or both');
  for (const kind of c.calls) if (!ENEMY[kind as EnemyKind] || isBoss(kind as EnemyKind)) say(`calls: there is no enemy ${kind}`);
  ofFigure(c.look, say);
}

/** Lets each attack loose on somebody who just stands there. One that doesn't hit even them is broken. */
function misses(kind: EnemyKind): string[] {
  const wrong: string[] = [];
  for (const attack of ENEMY[kind].attacks) {
    const w = new World({ ...PRACTICE, width: 2400, height: 1200, start: { x: 500, y: 600 }, walls: [], fires: [], beams: [], links: [], enemies: [],
      ...(isBoss(kind) && { boss: kind, places: { hall: { x: 0, y: 0, w: 2400, h: 1200 } } }) }, 3);
    const far = Math.min(attack.to - 4, Math.max(attack.from + 12, ENEMY[kind].radius + 24));
    // Whoever has a hall is there already.
    const e = w.boss?.enemy ?? w.add(kind, 500 + far, 600, Math.PI);
    if (w.boss) w.boss.stage = 'fights';
    Object.assign(e, { x: 500 + far, y: 600, px: 500 + far, py: 600, angle: Math.PI });
    Object.assign(e, { mood: 'hunting', noticed: true, act: 'attack', attack, turn: true });
    const until = attack.windup + attack.active + far / (attack.charges ?? attack.shoots?.speed ?? Infinity) + 0.1;
    for (let i = 0; i < until / STEP && !w.happenings.some((h) => h.type === 'hurt'); i++) w.step({ aim: { x: 0, y: 0 }, move: { x: 0, y: 0 }, run: false, sneak: false });
    if (!w.happenings.some((h) => h.type === 'hurt')) wrong.push(`${attack.name} doesn't even hit somebody who stands still ${Math.round(far)} away. Its reach, leap or radius has to go together with from and to`);
  }
  return wrong;
}

// Places

function ofChamber(c: Content['chamber'], say: Say): void {
  for (const g of c.who) {
    if (!ENEMY[g.kind as EnemyKind]) say(`who: there is no enemy ${g.kind}. There are: ${Object.keys(ENEMY).filter((k) => !isBoss(k as EnemyKind)).join(', ')}`);
    else if (isBoss(g.kind as EnemyKind)) say(`who: ${g.kind} is a boss, and those wait in a hall of their own`);
  }
  if (new Set(c.who.map((g) => g.letter)).size < c.who.length) say('who: two have the same letter');
  const begins = c.rows.some((r) => r.includes('@'));
  if (c.hall ? c.who.length : !c.who.length && !begins) say(c.hall ? 'who: nobody but the boss is in a hall' : 'who: a room without anybody in it asks nothing of the player');
  if (begins && c.place !== 'world') say('@ is only for the room that a world of your own begins in');
  if (c.hall && (c.place !== 'world' || c.instead)) say('a hall is only for a world of your own, so its place is world');
  if (c.instead && (!/^\d{1,2}$/.test(c.instead) || !PLANS[Number(c.instead)] || ['0', '9'].includes(c.instead) || PLANS[Number(c.instead)].hall)) say(`instead: ${c.instead} can't be replaced. It is the number of a room from look_around, but not 0, 9 or 29`);
  if (c.instead && PLANS[Number(c.instead)] && PLANS[Number(c.instead)].district !== c.place) say(`instead: room ${c.instead} is in the ${PLANS[Number(c.instead)].district}, so place has to be too`);
  // As much as the village asks for at once.
  const strength = c.who.reduce((sum, g) => sum + (ENEMY[g.kind as EnemyKind]?.cost ?? 0), 0);
  if (strength > 9) say(`who: together they are worth ${round(strength)}, where ${FOES.map((kind) => `a ${kind} is ${ENEMY[kind].cost}`).join(', ')}. At most 9`);
}

function ofPlacesOf(places: string[], say: Say): void {
  for (const p of places) if (!['village', 'cellars', 'caves', 'depths'].includes(p) && !WORLDS.some((w) => w.id === p)) say(`places: there is no ${p}`);
}

function ofResource(c: Content['resource'], say: Say): void {
  ofPlacesOf(c.places, say);
  if (c.look.length < 3) say(`look: ${c.look.length} strokes. It needs at least 3 to look like anything`);
}

function ofConsumable(c: Content['consumable'], say: Say): void {
  for (const n of c.needs) if (!(RESOURCES as Record<string, unknown>)[n.what]) say(`needs: there is no ${n.what}. ${Object.keys(RESOURCES).length ? `There are: ${Object.keys(RESOURCES).join(', ')}` : 'Make a resource first'}`);
  if (c.look.length < 3) say(`look: ${c.look.length} strokes. It needs at least 3 to look like anything`);
  if (!c.do.length && !c.rules.length) say('it does nothing: do is what happens at once, and rules is what counts for as long as it lasts');
  if (!!c.lasts !== !!c.rules.length) say('lasts and rules belong together: both or neither');
  c.do.forEach((f, i) => ofEffect(`do[${i}]`, f, 'brew', null, say));
  ofRules('rules', c.rules, 'brew', say);
  ofNames('rules', c.rules, c.do, say);
}

function ofWorld(c: Content['world'], say: Say): void {
  const all = c.districts.flatMap((d) => d.rooms);
  const plan = (id: string) => (/^\d+$/.test(id) ? PLANS[Number(id)] : PLANS[id as `made-${string}`]);
  for (const id of [c.start, c.hall, ...all]) if (!plan(id)) return say(`there is no room ${id}`);
  if (all.length < 5) say(`it has ${all.length} rooms between the first and the hall. At least 5`);
  if (new Set(all).size < all.length) say('districts: a room is in there twice');
  const begins = (id: string): boolean => plan(id).rows.some((r) => r.includes('@'));
  if (!begins(c.start) || plan(c.start).rows.some((r) => 'NSW'.split('').some((l) => r.includes(l)) || r.includes('D'))) say('start: it needs a room of its own, with @ and only the door E');
  if (!plan(c.hall).hall || !isMade(c.hall)) say('hall: it needs a hall of its own, a room with hall true');
  for (const id of all) if (plan(id).hall || begins(id) || ['0', '9'].includes(id)) say(`districts: ${id} can't be on the way`);
  if (!all.some((id) => isMade(id))) say('districts: at least one room has to be new, or it is just the village again');
  if (!ENEMY[c.boss as EnemyKind] || !isBoss(c.boss as EnemyKind)) say(`boss: there is no boss ${c.boss}`);
  for (const d of c.districts) {
    const sum = [1, 3, 5].reduce((all, i) => all + Number.parseInt(d.dark.slice(i, i + 2), 16), 0);
    if (sum < 130 || sum > 290) say(`districts: ${d.dark} is too bright or too dark. It is what the ground looks like where no light is, like #4b4b5a in the cellars or #34505c in the caves`);
  }
}
