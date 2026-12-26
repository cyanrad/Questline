export type Command = 'up' | 'down' | 'left' | 'right' | 'run' | 'dash' | 'sneak' | 'slash' | 'defend' | 'move' | 'ranged' | 'special' | 'heal' | 'use' | 'interact';

/** By where a key is, so that they are in the same place on every layout. The mouse counts its buttons. */
export const DEFAULT_KEYS: Record<Command, string> = {
  up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD',
  run: 'ShiftLeft', dash: 'Space', sneak: 'ControlLeft',
  slash: 'Mouse0', defend: 'Mouse2', move: 'Mouse1', ranged: 'KeyQ', special: 'KeyE', heal: 'KeyR', use: 'KeyC', interact: 'KeyF',
};
export const COMMANDS = Object.keys(DEFAULT_KEYS) as Command[];
/** Commands that didn't exist from the start. */
const LATER: Command[] = ['use'];
/** Where a command goes whose usual key is taken. */
const SPARE = ['KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyB', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'KeyT', 'KeyG'];
export type Keys = Record<Command, string>;

/** Escape and I are for the menu, and the others never arrive or belong to the system. */
export const canBind = (code: string): boolean => /^(Mouse[0-4]|Key[A-HJ-Z]|Digit\d|Numpad\w+|Arrow\w+|(Shift|Control)(Left|Right)|Space|Tab|CapsLock|Enter|Backspace|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl\w+)$/.test(code);

/** Gives a command another key. Whatever had that one gets the old one, so that nothing is ever without. */
export function bind(keys: Keys, command: Command, code: string): Keys {
  if (!canBind(code)) return keys;
  const other = COMMANDS.find((c) => keys[c] === code);
  return { ...keys, ...(other && { [other]: keys[command] }), [command]: code };
}

/** Reads what was stored, and falls back to the usual keys if something about it can't be right. */
export function readKeys(raw: unknown): Keys {
  const keys = { ...DEFAULT_KEYS };
  if (raw && typeof raw === 'object') for (const c of COMMANDS) {
    const code = (raw as Record<string, unknown>)[c];
    if (typeof code === 'string' && canBind(code)) keys[c] = code;
  }
  // One that came later must not take the key of another one from whoever has chosen theirs already.
  if (raw && typeof raw === 'object') for (const c of LATER) {
    if (c in raw || !COMMANDS.some((o) => o !== c && keys[o] === keys[c])) continue;
    keys[c] = SPARE.find((code) => !COMMANDS.some((o) => keys[o] === code)) ?? keys[c];
  }
  return new Set(Object.values(keys)).size === COMMANDS.length ? keys : { ...DEFAULT_KEYS };
}

const NAMES: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', CapsLock: 'Caps Lock',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
};

/** What is written on a key. */
export const keyName = (code: string): string => NAMES[code] ?? code.replace(/^(Key|Digit|Intl)/, '').replace(/^Numpad/, 'Num ');
