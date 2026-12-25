import { SLOTS } from '../tuning.ts';

export type AbilitySlot = keyof typeof SLOTS;
export type AbilityId = 'slash' | 'deflect' | 'vault' | 'hook' | 'reckoning' | 'ray' | 'banish' | 'blink' | 'prism' | 'death ray';

export const ABILITIES: Record<AbilityId, { name: string; text: string }> = {
  slash: { name: 'Slash', text: 'Three clicks make a combo, and the third is a finisher.' },
  deflect: { name: 'Deflect', text: 'Raise the sword right before an attack from the front lands. It does nothing to you, stuns the attacker and gives stamina back.' },
  vault: { name: 'Vault', text: 'Leap to the pointer, over enemies, fire and low walls. Slash in the air to come down as a Plunge.' },
  hook: { name: 'Chain hook', text: 'Pulls small enemies to you, stunned. It stays in heavy ones: press again in the middle of their step or after they miss. Four hits bring it back.' },
  reckoning: { name: 'Reckoning', text: 'A sweep all around you, twice as strong against the stunned. Only fighting well fills the bar for it.' },

  ray: { name: 'Arcane Ray', text: 'Hold to light five stars, and let go to fire. The more stars and the closer you are, the stronger the ray. With all five it goes through everyone.' },
  banish: { name: 'Banish', text: 'Bend reality right before an attack from the front lands. It does nothing to you, and the attacker is somewhere else, stunned.' },
  blink: { name: 'Blink', text: 'Be where the pointer is, without losing a star. The rift you leave behind falls in on itself and drags everyone near it together.' },
  prism: { name: 'Prism', text: 'Grows a crystal at the pointer. A ray that goes into it comes out as three, each at someone else. Four hits bring it back.' },
  'death ray': { name: 'Death Ray', text: 'Turns whoever it meets first to dust, whatever they are. Only the king survives it. Only fighting well fills the bar for it.' },
};

export interface ClassData { id: 'warrior' | 'wizard'; name: string; abilities: Record<AbilitySlot, AbilityId> }
/** Which ability is in which slot. The levels of the slots belong to the game. */
export const CLASSES = {
  warrior: { id: 'warrior', name: 'Warrior', abilities: { slash: 'slash', defend: 'deflect', move: 'vault', ranged: 'hook', special: 'reckoning' } },
  wizard: { id: 'wizard', name: 'Arcane Wizard', abilities: { slash: 'ray', defend: 'banish', move: 'blink', ranged: 'prism', special: 'death ray' } },
} satisfies { [K in ClassData['id']]: ClassData & { id: K } };
export type ClassId = keyof typeof CLASSES;
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
