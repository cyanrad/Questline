import type { Trait } from '../rules/traits.ts';
import type { ClassId } from './abilities.ts';
import type { Made } from './made.ts';

/** Each class arranges four schools around its own paths. */
export type Division = 'general' | 'paladin' | 'duelist' | 'berserker' | 'arcane' | 'riftwalker' | 'prismatist' | 'annihilator' | Made;
export const TREES: Record<ClassId, readonly Division[]> = {
  warrior: ['general', 'paladin', 'duelist', 'berserker'],
  wizard: ['arcane', 'riftwalker', 'prismatist', 'annihilator'],
};
export interface NodeData {
  name: string;
  text: string;
  division: Division;
  /** Where it is in the tree, from the middle. */
  at: [x: number, y: number];
}

export type NodeId = Extract<Trait,
  | 'first step' | 'read the swing' | 'into the wall' | 'field drinker' | 'quiet work'
  | 'riposte' | 'step in' | 'provoke' | 'stand fast' | 'judged'
  | 'overreach' | 'through the pain' | 'rampage' | 'blood price' | 'last third'
  | 'behind you' | 'double step' | 'heel turn' | 'meet halfway' | 'untouched'
  | 'looking glass' | 'supernova'
  | 'first light' | 'afterglow' | 'recoil' | 'liquid light' | 'borrowed time'
  | 'slipstream' | 'undertow' | 'return ticket' | 'nowhere'
  | 'second facet' | 'shatter' | 'false idol' | 'white light'
  | 'lens' | 'through and through' | 'staredown' | 'dust to dust'> | Made;

export const NODES: Record<NodeId, NodeData> = {
  'first step': { name: 'First Step', division: 'general', at: [0, -1.9], text: 'A slash pressed during a dash comes out at its end: a wide backhand that counts as the second slash of a combo.' },
  'read the swing': { name: 'Read the Swing', division: 'general', at: [-1.7, -1], text: 'A perfect dodge gives its stamina back.' },
  'into the wall': { name: 'Into the Wall', division: 'general', at: [1.7, -1], text: 'Finishers push twice as far. Whoever hits a wall or another enemy is stunned.' },
  'field drinker': { name: 'Field Drinker', division: 'general', at: [-1.7, 1], text: 'A dash can break off a drink. Killing something while you drink finishes it at once.' },
  'quiet work': { name: 'Quiet Work', division: 'general', at: [1.7, 1], text: 'Your first hit on someone who hasn’t noticed you is a finisher from behind. If it kills, nobody hears it.' },

  riposte: { name: 'Riposte', division: 'paladin', at: [-3.15, -0.5], text: 'The slash after a deflect becomes a thrust that carries you through the attacker and everyone behind it.' },
  'step in': { name: 'Step In', division: 'paladin', at: [-4.4, 0], text: 'Deflecting while you move toward the attacker carries you to it, and keeps the combo going.' },
  provoke: { name: 'Provoke', division: 'paladin', at: [-5.6, -1.2], text: 'A Deflect that meets no attack makes the nearest enemy attack at once. You decide when.' },
  'stand fast': { name: 'Stand Fast', division: 'paladin', at: [-5.6, 1.2], text: 'Reckoning’s wind-up deflects from the front, and each attack it stops makes the sweep half a finisher stronger.' },
  judged: { name: 'Judged', division: 'paladin', at: [-6.8, 0], text: 'Whoever you deflect glows for 3 s. Slashes on it cost no stamina, and killing it passes the glow on.' },

  overreach: { name: 'Overreach', division: 'berserker', at: [-1.65, 2.8], text: 'A fourth slash after the finisher: huge, twice the stamina, and no dash gets you out of it.' },
  'through the pain': { name: 'Through the Pain', division: 'berserker', at: [-2.2, 4.4], text: 'Being hit in a slash’s wind-up no longer stops it, but that hit hurts 25% more.' },
  rampage: { name: 'Rampage', division: 'berserker', at: [1.65, 2.8], text: 'For 4 s after a kill, your next slash is a finisher. A kill with it starts the time again.' },
  'blood price': { name: 'Blood Price', division: 'berserker', at: [2.2, 4.4], text: 'Without stamina, slashes and dashes cost 4 health each. It can’t kill you.' },
  'last third': { name: 'Last Third', division: 'berserker', at: [0, 5.2], text: 'Below 35% health, a finisher kills anybody stunned who is smaller than an ogre and gives 6 health. Flasks no longer lift you above 35%.' },

  'behind you': { name: 'Behind You', division: 'duelist', at: [3.15, -0.5], text: 'For 1 s after a perfect dodge, your slashes on that attacker count as from behind.' },
  'heel turn': { name: 'Heel Turn', division: 'duelist', at: [4.4, 0], text: 'You turn around as you vault over someone. The first slash after landing stuns it if it hits its back.' },
  'double step': { name: 'Double Step', division: 'duelist', at: [5.6, 1.2], text: 'A second dash right as the first ends costs half and goes twice as far. Too early, it costs double.' },
  'meet halfway': { name: 'Meet Halfway', division: 'duelist', at: [5.6, -1.2], text: 'Vault while the hook pulls someone in, and you meet in the air. The Plunge from there hits twice as wide.' },
  untouched: { name: 'Untouched', division: 'duelist', at: [6.8, 0], text: 'After 3 kills without being hit, your dash cuts whatever it passes. One hit ends it.' },

  'looking glass': { name: 'Looking Glass', division: 'arcane', at: [-6.6, -0.5], text: 'Fire a fully charged Crosscast. The mirror turns into a prism you can shoot through or swap with.' },
  supernova: { name: 'Supernova', division: 'riftwalker', at: [-2.6, 3.9], text: 'Blink onto a prism. The rift consumes it, deals double damage and stuns the enemies it pulls in.' },
  'first light': { name: 'First Light', division: 'arcane', at: [-1.5, -0.5], text: 'A dash no longer puts your stars out. Keep holding, and the ray goes on where it was.' },
  afterglow: { name: 'Afterglow', division: 'riftwalker', at: [-1.5, 2.5], text: 'A perfect dodge or a Banish lights the first two stars of your next ray.' },
  recoil: { name: 'Recoil', division: 'prismatist', at: [1.5, -0.5], text: 'A full ray throws you back, and nothing can hit you on the way.' },
  'liquid light': { name: 'Liquid Light', division: 'arcane', at: [-3.4, -0.5], text: 'Finishing a flask lights all five stars of your next ray.' },
  'borrowed time': { name: 'Borrowed Time', division: 'arcane', at: [-4.9, -1.9], text: 'A full ray that kills gives its stamina back.' },

  slipstream: { name: 'Slipstream', division: 'riftwalker', at: [-3.4, 2.5], text: 'For 1 s after a Blink, stars light twice as fast.' },
  undertow: { name: 'Undertow', division: 'riftwalker', at: [-4.9, 1.3], text: 'The rift drags small enemies all the way to its middle, and stuns whoever it catches.' },
  'return ticket': { name: 'Return Ticket', division: 'riftwalker', at: [-4.9, 3.7], text: 'Blink again within 2 s to be back where you came from. It costs nothing.' },
  nowhere: { name: 'Nowhere', division: 'riftwalker', at: [-6.6, 2.5], text: 'A Blink away from an attack that is about to land counts as a perfect dodge, and Blink is ready again at once.' },

  'second facet': { name: 'Second Facet', division: 'prismatist', at: [3.4, -0.5], text: 'Two prisms can stand at once, and a ray through one also goes on to the other.' },
  shatter: { name: 'Shatter', division: 'prismatist', at: [4.9, -1.9], text: 'Dash through a prism to break it, which stuns everyone near it.' },
  'false idol': { name: 'False Idol', division: 'prismatist', at: [4.9, 0.9], text: 'For 1.5 s, enemies attack a new prism instead of you.' },
  'white light': { name: 'White Light', division: 'prismatist', at: [6.6, -0.5], text: 'A Death Ray through a prism comes out as three, and each of them turns someone to dust.' },

  lens: { name: 'Lens', division: 'annihilator', at: [1.5, 2.5], text: 'Let go right when the last star lights up, and the ray is half as strong again.' },
  staredown: { name: 'Staredown', division: 'annihilator', at: [3.4, 2.5], text: 'Every full ray in a row on the same enemy deals 25% more, up to double.' },
  'through and through': { name: 'Through and Through', division: 'annihilator', at: [4.9, 3.7], text: 'A full ray gets 25% stronger with everyone it goes through.' },
  'dust to dust': { name: 'Dust to Dust', division: 'annihilator', at: [6.6, 2.5], text: 'The Death Ray goes through everyone in its way, and each of them gives 15 Resolve back.' },
};
export const NODE_IDS = Object.keys(NODES) as NodeId[];
/** Every path can start independently. */
export const ROOTS: Record<ClassId, NodeId[]> = {
  warrior: ['read the swing', 'into the wall', 'field drinker', 'quiet work'],
  wizard: ['first light', 'recoil', 'afterglow', 'lens'],
};
export const nodesOf = (id: ClassId): NodeId[] => NODE_IDS.filter((node) => TREES[id].includes(NODES[node].division));

export const LINES: [NodeId, NodeId][] = [
  ['first step', 'read the swing'], ['first step', 'into the wall'],
  ['into the wall', 'quiet work'], ['quiet work', 'field drinker'], ['field drinker', 'read the swing'],
  ['read the swing', 'riposte'], ['riposte', 'step in'], ['step in', 'provoke'], ['step in', 'stand fast'], ['provoke', 'judged'], ['stand fast', 'judged'],
  ['into the wall', 'behind you'], ['behind you', 'heel turn'], ['heel turn', 'double step'], ['heel turn', 'meet halfway'], ['double step', 'untouched'], ['meet halfway', 'untouched'],
  ['field drinker', 'overreach'], ['overreach', 'through the pain'], ['through the pain', 'last third'], ['last third', 'blood price'], ['blood price', 'rampage'], ['rampage', 'quiet work'],
  ['judged', 'untouched'], ['stand fast', 'through the pain'], ['double step', 'blood price'],

  // Two staggered wings joined across the diagonals.
  ['borrowed time', 'looking glass'], ['looking glass', 'nowhere'],
  ['return ticket', 'supernova'], ['supernova', 'afterglow'],
  ['first light', 'liquid light'], ['liquid light', 'borrowed time'], ['borrowed time', 'first light'],
  ['liquid light', 'undertow'], ['first light', 'slipstream'],
  ['afterglow', 'slipstream'], ['slipstream', 'undertow'], ['slipstream', 'return ticket'], ['undertow', 'nowhere'], ['return ticket', 'nowhere'],
  ['afterglow', 'lens'], ['first light', 'recoil'],
  ['recoil', 'second facet'], ['second facet', 'shatter'], ['second facet', 'false idol'], ['shatter', 'white light'], ['false idol', 'white light'],
  ['recoil', 'staredown'], ['false idol', 'staredown'], ['white light', 'dust to dust'],
  ['lens', 'staredown'], ['staredown', 'through and through'], ['through and through', 'dust to dust'],
];
export const beside = (id: NodeId): NodeId[] => LINES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

/** What of it still hangs together with any starting node. */
export function connected(nodes: readonly NodeId[]): NodeId[] {
  const left = new Set(nodes);
  const found: NodeId[] = [];
  const next = Object.values(ROOTS).flat().filter((root) => left.delete(root));
  for (let id = next.pop(); id; id = next.pop()) {
    found.push(id);
    for (const other of beside(id)) if (left.delete(other)) next.push(other);
  }
  return NODE_IDS.filter((id) => found.includes(id));
}
