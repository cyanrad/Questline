import { SLOTS, type Slash } from '../tuning.ts';
import type { Made } from './made.ts';

export type AbilitySlot = keyof typeof SLOTS;
export type AbilityId = 'slash' | 'deflect' | 'vault' | 'hook' | 'reckoning' | 'ray' | 'banish' | 'blink' | 'prism' | 'death ray' | Made;
export type ClassId = 'warrior' | 'wizard' | Made;

export const ABILITIES: Record<AbilityId, { name: string; text: string }> = {
  slash: { name: 'Slash', text: 'Three clicks make a combo, and the third is a finisher.' },
  deflect: { name: 'Deflect', text: 'Raise the sword right before an attack from the front lands. It does nothing to you, stuns the attacker and gives stamina back.' },
  vault: { name: 'Vault', text: 'Leap to the pointer, over enemies, fire and low walls. Slash in the air to come down as a Plunge.' },
  hook: { name: 'Chain hook', text: 'Pulls small enemies to you, stunned. It stays in heavy ones: press again in the middle of their step or after they miss. Four hits bring it back.' },
  reckoning: { name: 'Reckoning', text: 'A sweep all around you, twice as strong against the stunned. Only fighting well fills the bar for it.' },

  ray: { name: 'Arcane Ray', text: 'Hold to light five stars, and let go to fire. The more stars and the closer you are, the stronger the ray. With all five it goes through everyone.' },
  banish: { name: 'Crosscast', text: 'While charging, plant a mirror. Move and release to fire from both positions. Without a charge, time it to banish an attacker in front.' },
  blink: { name: 'Blink', text: 'Teleport without losing charge. Your rift pulls enemies in. Aim at a prism to swap places with it.' },
  prism: { name: 'Prism', text: 'Grows a crystal at the pointer. A ray that goes into it comes out as three, each at someone else. Four hits bring it back.' },
  'death ray': { name: 'Death Ray', text: 'Turns whoever it meets first to dust, whatever they are. Only the king survives it. Only fighting well fills the bar for it.' },
};

export interface ClassData {
  id: ClassId;
  name: string;
  levels: Record<AbilitySlot, number>;
  abilities: Record<AbilitySlot, AbilityId>;
  /** How its weapon swings or shoots, whichever one it is. Otherwise that is for the weapon to say. */
  combo?: Slash[];
  /** Holds it in front like a staff, and what its light is tinted with. */
  staff?: boolean;
  light?: number;
}
/** Which ability is in which slot. Each class sets its own order. */
export const CLASSES: Record<ClassId, ClassData> = {
  warrior: { id: 'warrior', name: 'Warrior', levels: SLOTS, abilities: { slash: 'slash', defend: 'deflect', move: 'vault', ranged: 'hook', special: 'reckoning' } },
  wizard: { id: 'wizard', name: 'Arcane Wizard', levels: { slash: 0, ranged: 2, defend: 3, move: 5, special: 8 }, staff: true, light: 0xe6d2ff, abilities: { slash: 'ray', ranged: 'prism', defend: 'banish', move: 'blink', special: 'death ray' } },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
