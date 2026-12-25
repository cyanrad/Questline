import { SLOTS } from '../tuning.ts';

export type AbilitySlot = keyof typeof SLOTS;
export type AbilityId = 'slash' | 'deflect' | 'vault' | 'hook' | 'reckoning';

export const ABILITIES: Record<AbilityId, { name: string; text: string }> = {
  slash: { name: 'Slash', text: 'Three clicks make a combo, and the third is a finisher.' },
  deflect: { name: 'Deflect', text: 'Raise the sword right before an attack from the front lands. It does nothing to you, stuns the attacker and gives stamina back.' },
  vault: { name: 'Vault', text: 'Leap to the pointer, over enemies, fire and low walls. Slash in the air to come down as a Plunge.' },
  hook: { name: 'Chain hook', text: 'Pulls small enemies to you, stunned. It stays in heavy ones: press again in the middle of their step or after they miss. Four hits bring it back.' },
  reckoning: { name: 'Reckoning', text: 'A sweep all around you, twice as strong against the stunned. Only fighting well fills the bar for it.' },
};

export interface ClassData { name: string; abilities: Record<AbilitySlot, AbilityId> }
/** Which ability is in which slot. The levels of the slots belong to the game. */
export const CLASSES = {
  warrior: { name: 'Warrior', abilities: { slash: 'slash', defend: 'deflect', move: 'vault', ranged: 'hook', special: 'reckoning' } },
} satisfies Record<string, ClassData>;
export type ClassId = keyof typeof CLASSES;
