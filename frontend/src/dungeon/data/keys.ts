export type Command = 'up' | 'down' | 'left' | 'right' | 'run' | 'dash' | 'sneak' | 'slash' | 'defend' | 'move' | 'ranged' | 'special' | 'heal' | 'interact';

/** By where a key is, so that they are in the same place on every layout. The mouse counts its buttons. */
export const KEYS: Record<string, Command> = {
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  ShiftLeft: 'run', Space: 'dash', ControlLeft: 'sneak',
  Mouse0: 'slash', Mouse2: 'defend', Mouse1: 'move', KeyQ: 'ranged', KeyE: 'special', KeyR: 'heal', KeyF: 'interact',
};
