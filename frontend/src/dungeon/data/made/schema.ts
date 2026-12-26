import { since, color, form, list, number, one, path, text, thing, truth, whole, type Of } from './shape.ts';

/**
 * Everything that the robot can make for the dungeon. The forms that it fills in are written from this (see
 * scripts/dungeon-forms.ts), and whatever comes of them is checked against it before anybody gets to see it.
 */

export const WHENS = ['slash', 'before-hit', 'hit', 'kill', 'deflect', 'missed-deflect', 'perfect-dodge', 'hurt', 'leap-over', 'plunge', 'drank', 'dash', 'ability', 'full-ray'] as const;
export const IFS = [
  'finisher', 'behind', 'stunned', 'unaware', 'small', 'heavy', 'burning', 'marked', 'flag', 'no-flag', 'count', 'health-below', 'health-above', 'stamina-below',
  'alone', 'surrounded', 'sneaking', 'after-dash', 'after-ability', 'after-deflect', 'untouched', 'by-slash', 'by-ability', 'by-fire', 'slot',
] as const;
export const EFFECTS = [
  'times', 'extra', 'finish', 'as-behind', 'best', 'free', 'push', 'stun', 'mark', 'unmark', 'flag', 'end-flag', 'count', 'reset', 'heal', 'stamina', 'resolve', 'ready-move', 'ready-ranged',
  'burst', 'cut', 'lance', 'shots', 'slam', 'ring', 'fire', 'ignite', 'decoy', 'pull', 'slow', 'leap', 'teleport', 'slide', 'guard', 'mercy',
] as const;

const condition = thing({
  what: one(IFS),
  amount: number(0, 1000, 'What count has to reach, how many surround you, seconds for untouched, or a part from 0 to 1 for health and stamina. 0 if it needs none'),
  name: text(24, 'The name of a mark, flag or count, or a slot (defend, move, ranged, special). Empty if it needs none'),
});
export const effect = thing({
  what: one(EFFECTS),
  after: number(0, 1.5, 'Seconds until it happens'),
  times: number(0, 4, 'What the damage of the weapon is multiplied by, for whatever strikes'),
  count: number(0, 100, 'How many shots, or how much health, stamina, Resolve or extra damage'),
  seconds: number(0, 12, 'How long it lasts, or 0'),
  reach: number(0, 420, 'How far it gets, or how far it pushes'),
  wide: number(0, 360, 'The degrees of a cut or of all shots together, half the width of a lance, or the radius of a slam, ring, fire or landing'),
  name: text(24, 'The name of a mark, flag or count. Empty if it needs none'),
});
const rule = thing({
  when: one(WHENS), if: list(condition, 0, 4, 'All of them have to be true'), do: list(effect, 1, 4),
  every: whole(1, 12, 'Only every so many times. 1 is always'), rest: number(0, 30, 'Seconds until it can happen again'),
});
export const rules = list(rule, 0, 4);

const stroke = thing({ d: path(900), fill: color('', true), line: color('The outline', true), width: number(0, 6, 'Of the outline') });
const strokes = (most: number, note: string) => list(stroke, 0, most, note);
const glyph = thing({ line: path(700, 'Lines, 1.6 wide', true), fill: path(700, 'Shapes', true), faintLine: path(500, 'Lines in the background', true), faintFill: path(500, 'Shapes in the background', true) }, 'A sign in one color, on a sheet of 24 by 24 with 0,0 in the middle');
const range = (least: number, most: number, note: string) => list(whole(least, most), 2, 2, `${note}, lowest and highest`);
const name = text(32, 'What it is called', 2);
const key = (note: string, none = false) => text(40, note, none ? 0 : 1);

export const SLOTS = ['sword', 'armor', 'ring'] as const;
export const RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export const DEEDS = thing({
  text: text(90, 'What has to be done, in a few words, like: Deflect 10 attacks in one run'),
  when: one(WHENS), if: list(condition, 0, 4), count: whole(1, 40, 'How often in one run'), unhurt: truth('Being hit starts the counting over'),
}, 'The deed that it is found with. It has to teach how the item wants to be played');
const tier = thing({
  damage: range(0, 24, 'Swords only, and only where it changes. 0, 0 otherwise'),
  more: whole(0, 7, 'Rings only: added to every hit. 0 where it does not change'),
  health: whole(0, 180, 'Armor only. 0 where it does not change'),
  stamina: since(whole(0, 150, 'Armor only, in tens. 0 where it does not change, and 100 if no rarity says anything')),
  guard: range(0, 34, 'Armor only: percent of the damage that it keeps away'),
  dash: whole(-6, 6, 'Armor only: what a dash costs more or less'),
  trait: thing({ name: text(24), text: text(170), rules }, 'What this rarity adds to do. All empty if it only raises numbers'),
});
const look = thing({
  long: number(0, 58, 'Swords only: how long it is along the x axis, from 40'),
  body: color('Armor only: the color of the body', true),
  under: strokes(10, 'Armor only: what sticks out of the circle of radius 10 around 0,0'),
  over: strokes(16, 'Everything else'),
});
const tiers = list(tier, 1, 5, 'One for each rarity from the first to legendary');
export const item = thing({
  name, class: key('Who wears it: warrior, wizard or a class that you made'), slot: one(SLOTS), style: key('How it wants to be played: one of the styles from look_around, or a school of a class that you made'),
  from: one(RARITY, 'The rarity that it is found with'), level: whole(0, 60, 'Not to be found before this level'), swings: one(['plain', 'heavy', 'thrust'], 'Only for the swords of the warrior'),
  deed: DEEDS, tiers, look,
});

const at = list(number(-11, 11), 2, 2, 'x and y in the tree, where 0,0 is the middle, y goes down, and nodes are at least 1.1 apart');
export const node = thing({
  name, class: key('warrior, wizard or a class that you made'), school: key('The school that it belongs to, from look_around'), at,
  beside: list(key('A node'), 1, 3, 'The nodes that it is joined to. One of them has to be learnt first'),
  text: text(190, 'What it does, exactly and in one or two short sentences', 12), rules: list(rule, 1, 4), glyph,
});

const slash = thing({
  windup: number(0.05, 0.5), active: number(0.05, 0.25), recovery: number(0.12, 0.7), arc: number(20, 260, 'Degrees'), reach: number(44, 130), stamina: number(5, 34), step: number(0, 90), push: number(0, 140), finisher: truth(),
  shots: whole(0, 7, 'How many shots come out of it instead of a cut. 0 for a blade'), spread: number(0, 70, 'Degrees between the outer shots'), far: number(0, 400, 'How far the shots get'), pierces: truth('Shots go through everybody'),
});
export const CASTS = ['own', 'deflect', 'vault', 'hook', 'reckoning', 'blink'] as const;
const ability = (note: string) => thing({
  is: one(CASTS, 'Your own, or one that exists. Then everything else in here is empty or 0'), name: text(20), text: text(190), glyph,
  windup: number(0, 1.2), recovery: number(0, 0.8), pace: number(0, 1, 'How fast one can walk meanwhile'), do: list(effect, 0, 6, 'What happens after the wind-up'),
}, note);
const level = whole(1, 14, 'The level that opens it');
const inks = list(thing({ tone: one(['low', 'mid', 'high']), d: path(1600) }), 1, 5, 'A helmet or face as an ink stamp on a sheet of 512 by 512');
const gear = thing({ name, tiers, look });
export const role = thing({
  name,
  primary: thing({ name: text(20, '', 2), text: text(190, '', 10), glyph, combo: list(slash, 2, 4, 'The last one is the finisher') }),
  defend: ability('Costs nothing if it stops something, and 15 stamina if not. It needs guard'), move: ability('Costs 25 stamina, and is ready again after 5 s'), ranged: ability('Four hits bring it back'), special: ability('Costs all 100 Resolve'),
  levels: thing({ defend: level, move: level, ranged: level, special: level }),
  schools: list(thing({ id: text(20, 'Lower case, short', 2), name: text(16), tone: one(['silver', 'blue', 'red', 'green', 'teal', 'violet', 'orange', 'yellow']), emblem: inks }), 4, 4, 'The first is the general one in the middle, without a name'),
  nodes: list(thing({ id: text(28, 'Lower case', 2), name, school: text(20, '', 2), at, text: text(190, '', 12), rules: list(rule, 1, 4), glyph, start: truth('Can be learnt first') }), 14, 26),
  lines: list(list(text(28), 2, 2), 14, 40, 'Which nodes are joined'),
  sword: gear, armor: gear, ring: gear,
  staff: truth('Holds the weapon in front like a staff'), light: color('What the light around this class is tinted with. Pale'),
});

const attack = thing({
  name: text(20, 'Lower case', 2), kind: one(['cut', 'blow', 'shot'], 'A cut in front, a blow on a round place, or something that flies'),
  from: number(0, 500, 'From which distance'), to: number(20, 1600), windup: number(0.3, 1.6), active: number(0.05, 0.4), recovery: number(0.1, 1.8), damage: whole(3, 60), push: number(0, 230),
  arc: number(20, 330, 'Of a cut, in degrees', true), reach: number(14, 220, 'Of a cut', true), ahead: number(0, 160, 'How far in front a blow lands'), radius: number(20, 170, 'Of a blow', true),
  back: number(0, 40, 'How far it draws back first'), leap: number(0, 260, 'How far it jumps forward with it'), low: truth('Close to the ground, so a leap goes over it'), heavy: truth('Pushes back even whoever deflects it'),
  hugged: number(0, 3, 'Only against somebody who stood close for so many seconds'),
  shots: whole(1, 9, '', true), spread: number(0, 60, 'Degrees from one shot to the next'), speed: number(180, 620, 'Of a shot', true),
});
const figure = thing({
  color: color('The body, bright enough to glow in the dark'), wears: one(['skin', 'leather', 'scrap', 'drawn'], 'What is painted on it, or only what you draw'), ears: truth(),
  under: strokes(12, 'What sticks out of the circle of radius 10 around 0,0. It looks to the right'), over: strokes(18, 'What is on it'),
  weapon: strokes(12, 'What it holds, along the x axis with the hand at 0,0'), long: number(8, 110, 'How long the weapon is'),
});
export const DISTRICTS = ['village', 'cellars', 'caves', 'depths'] as const;
const places = (note: string) => list(one(DISTRICTS), 0, 4, note);
/** Those that are built in, besides the king. */
export const FOES = ['goblet', 'goblin', 'ogre', 'slinger', 'doorman', 'cutter', 'firebug', 'mimic', 'fuse', 'burrower', 'acolyte'] as const;
export const enemy = thing({
  name, insteadOf: one([...FOES, 'nobody'], 'Whom it sometimes stands in for in the rooms that exist'), places: places('Where it does. None if it only belongs to rooms that you make'),
  weight: one(['small', 'middle', 'heavy']), radius: number(6, 30), health: whole(2, 120), speed: number(60, 260), turn: number(90, 720, 'Degrees per second'), hold: number(40, 260, 'Where it waits for its turn'),
  shy: number(0, 1, 'How fast it backs off from somebody who comes closer'), rest: list(number(0.2, 3), 2, 2, 'Seconds between attacks'), sneaky: truth('Prefers the back'),
  hops: number(0, 0.8, 'How often it jumps back from a slash'), attacks: list(attack, 1, 3), look: figure,
});
export const boss = thing({
  name, place: one(['village', 'world'], 'Sometimes waits in the hall of the village instead of the king, or only in a world that you make'),
  radius: number(26, 44), health: whole(200, 480), speed: number(80, 220), turn: number(100, 360), rest: list(number(0.3, 1.6), 2, 2),
  attacks: list(thing({
    attack, next: text(20, 'Another attack that follows at once, or empty'), charges: number(0, 760, 'Runs on this fast until a pillar or wall stops him. 0 if not'), trails: truth('What flies leaves a burning line'), quenches: truth('Blows out the fire where it lands'),
  }), 4, 9),
  near: list(list(text(20), 1, 5), 2, 2, 'The attacks up close in the first and the second half'), afar: list(list(text(20), 1, 3), 2, 2, 'The attacks against somebody who stays away, in both halves'),
  turnsAt: number(0.35, 0.65, 'The part of his health at which the second half begins'), burns: truth('His hall burns from the edge in the second half'),
  calls: list(key(`An enemy: ${FOES.join(', ')} or one that you made`), 0, 3, 'Who comes to help him then'), look: figure,
});

export const FLOORS = ['cobbles', 'soil', 'planks', 'slabs', 'rock', 'hall', 'rug'] as const;
const LOOKS = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;
export const chamber = thing({
  name, idea: text(200, 'What this room asks of the player that no other does', 20),
  place: one([...DISTRICTS, 'world'], 'Where in the village it can turn up, or only in a world that you make'),
  instead: text(12, 'The number of a room of the village that it replaces for good, or empty'),
  hall: truth('The hall of a boss. Its only door is in the west'), floor: one(FLOORS), rows: list(text(40), 10, 26, 'The drawing, one letter for each square'),
  who: list(thing({ letter: one(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']), kind: key(`${FOES.join(', ')} or an enemy that you made`), looks: one(LOOKS), walks: one(['', '1', '2', '3', '4'], 'Where it walks to and back') }), 0, 8),
  patches: list(thing({ floor: one(FLOORS), x: whole(0, 40), y: whole(0, 30), w: whole(1, 40), h: whole(1, 30) }), 0, 4, 'Another floor in some part of it'),
});

const small = strokes(14, 'On a sheet of 24 by 24 with 0,0 in the middle');
export const resource = thing({
  name, text: text(120, 'What it is, in a few words', 4), places: list(key('village, cellars, caves, depths or a world that you made'), 1, 4), count: whole(1, 5, 'How many lie in one run'), look: small,
});
export const consumable = thing({
  name, text: text(170, 'What it does, exactly', 10), needs: list(thing({ what: key('A resource that you made'), count: whole(1, 6) }), 1, 3), time: number(0.3, 1.4, 'How long it takes to use'),
  carries: whole(1, 3, 'How many fit in the belt for one run'), do: list(effect, 0, 4, 'What happens at once'), lasts: number(0, 40, 'How long its rules count'), rules, look: small,
});
export const world = thing({
  name, level: whole(1, 100, 'Who should go there'), start: key('The room that it begins in'), hall: key('The hall'), boss: key('Who waits there: king or a boss that you made'),
  districts: list(thing({ like: one(DISTRICTS, 'What kind of darkness and fire it has'), dark: color('How the ground looks without any light. Dark'), rooms: list(key('A room that you made, or the number of one from the village'), 2, 10) }), 1, 4),
  island: text(16000, 'The island from far away, as SVG shapes on a sheet of 700 by 570', 400),
});

export const KINDS = { class: role, item, node, enemy, boss, chamber, resource, consumable, world };
export type MadeKind = keyof typeof KINDS;
export type Content = { [K in MadeKind]: Of<(typeof KINDS)[K]> };
export type RuleData = Of<typeof rule>;
export type Condition = Of<typeof condition>;
export type Effect = Of<typeof effect>;
export type AttackData = Of<typeof attack>;
export type FigureData = Of<typeof figure>;
export type LookData = Of<typeof look>;
export type TierData = Of<typeof tier>;
export type StrokeData = Of<typeof stroke>;
export type AbilityData = Of<ReturnType<typeof ability>>;
export type DeedData = Of<typeof DEEDS>;

/** The form of each, in words, for the skills of the robot. */
export const formOf = (kind: MadeKind): string => form(KINDS[kind]);
