import type { Trait } from '../rules/traits.ts';

export type Division = 'general' | 'paladin' | 'berserker' | 'duelist';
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
  | 'behind you' | 'double step' | 'heel turn' | 'meet halfway' | 'untouched'>;

export const NODES: Record<NodeId, NodeData> = {
  'first step': { name: 'First Step', division: 'general', at: [0, 0], text: 'A slash pressed during a dash comes out at its end: a wide backhand that counts as the second slash of a combo.' },
  'read the swing': { name: 'Read the Swing', division: 'general', at: [-1.7, -1], text: 'A perfect dodge gives its stamina back.' },
  'into the wall': { name: 'Into the Wall', division: 'general', at: [1.7, -1], text: 'Finishers push twice as far. Whoever hits a wall or another enemy is stunned.' },
  'field drinker': { name: 'Field Drinker', division: 'general', at: [-1.7, 1], text: 'A dash can break off a drink. Killing something while you drink finishes it at once.' },
  'quiet work': { name: 'Quiet Work', division: 'general', at: [1.7, 1], text: 'Your first hit on someone who hasn’t noticed you is a finisher from behind. If it kills, nobody hears it.' },

  riposte: { name: 'Riposte', division: 'paladin', at: [-3.2, -1.7], text: 'The slash after a deflect becomes a thrust that carries you through the attacker and everyone behind it.' },
  'step in': { name: 'Step In', division: 'paladin', at: [-4.6, -1.7], text: 'Deflecting while you move toward the attacker carries you to it, and keeps the combo going.' },
  provoke: { name: 'Provoke', division: 'paladin', at: [-5.7, -2.9], text: 'A Deflect that meets no attack makes the nearest enemy attack at once. You decide when.' },
  'stand fast': { name: 'Stand Fast', division: 'paladin', at: [-5.7, -0.5], text: 'Reckoning’s wind-up deflects from the front, and each attack it stops makes the sweep half a finisher stronger.' },
  judged: { name: 'Judged', division: 'paladin', at: [-7, -1.7], text: 'Whoever you deflect glows for 3 s. Slashes on it cost no stamina, and killing it passes the glow on.' },

  overreach: { name: 'Overreach', division: 'berserker', at: [-2.1, 2.5], text: 'A fourth slash after the finisher: huge, twice the stamina, and no dash gets you out of it.' },
  'through the pain': { name: 'Through the Pain', division: 'berserker', at: [-3.9, 3.4], text: 'Being hit in a slash’s wind-up no longer stops it, but that hit hurts 25% more.' },
  rampage: { name: 'Rampage', division: 'berserker', at: [2.1, 2.5], text: 'For 4 s after a kill, your next slash is a finisher. A kill with it starts the time again.' },
  'blood price': { name: 'Blood Price', division: 'berserker', at: [3.9, 3.4], text: 'Without stamina, slashes and dashes cost 4 health each. It can’t kill you.' },
  'last third': { name: 'Last Third', division: 'berserker', at: [0, 3.9], text: 'Below 35% health, a finisher kills any stunned goblet or goblin and gives 6 health. Flasks no longer lift you above 35%.' },

  'behind you': { name: 'Behind You', division: 'duelist', at: [3.2, -1.7], text: 'For 1 s after a perfect dodge, your slashes on that attacker count as from behind.' },
  'heel turn': { name: 'Heel Turn', division: 'duelist', at: [4.6, -1.7], text: 'You turn around as you vault over someone. The first slash after landing stuns it if it hits its back.' },
  'double step': { name: 'Double Step', division: 'duelist', at: [5.7, -0.5], text: 'A second dash right as the first ends costs half and goes twice as far. Too early, it costs double.' },
  'meet halfway': { name: 'Meet Halfway', division: 'duelist', at: [5.7, -2.9], text: 'Vault while the hook pulls someone in, and you meet in the air. The Plunge from there hits twice as wide.' },
  untouched: { name: 'Untouched', division: 'duelist', at: [7, -1.7], text: 'After 3 kills without being hit, your dash cuts whatever it passes. One hit ends it.' },
};
export const NODE_IDS = Object.keys(NODES) as NodeId[];
export const ROOT: NodeId = 'first step';

export const LINES: [NodeId, NodeId][] = [
  ['first step', 'read the swing'], ['first step', 'into the wall'], ['first step', 'field drinker'], ['first step', 'quiet work'],
  ['read the swing', 'into the wall'], ['into the wall', 'quiet work'], ['quiet work', 'field drinker'], ['field drinker', 'read the swing'],
  ['read the swing', 'riposte'], ['riposte', 'step in'], ['step in', 'provoke'], ['step in', 'stand fast'], ['provoke', 'judged'], ['stand fast', 'judged'],
  ['into the wall', 'behind you'], ['behind you', 'heel turn'], ['heel turn', 'double step'], ['heel turn', 'meet halfway'], ['double step', 'untouched'], ['meet halfway', 'untouched'],
  ['field drinker', 'overreach'], ['overreach', 'through the pain'], ['through the pain', 'last third'], ['last third', 'blood price'], ['blood price', 'rampage'], ['rampage', 'quiet work'],
  ['judged', 'untouched'], ['stand fast', 'through the pain'], ['double step', 'blood price'],
];
export const beside = (id: NodeId): NodeId[] => LINES.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));

/** What of it still hangs together with the first node. */
export function connected(nodes: readonly NodeId[]): NodeId[] {
  const left = new Set(nodes);
  const found: NodeId[] = [];
  const next: NodeId[] = left.delete(ROOT) ? [ROOT] : [];
  for (let id = next.pop(); id; id = next.pop()) {
    found.push(id);
    for (const other of beside(id)) if (left.delete(other)) next.push(other);
  }
  return NODE_IDS.filter((id) => found.includes(id));
}
