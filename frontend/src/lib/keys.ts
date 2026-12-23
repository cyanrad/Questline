const isMac = navigator.platform.startsWith('Mac');

/**
 * True for Ctrl+key, or Cmd+key on macOS. Falls back to the physical key when the active layout
 * doesn't type Latin letters, so Ctrl+N still works on an Arabic keyboard.
 */
export function isShortcut(e: KeyboardEvent, key: string): boolean {
  const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return false;
  if (key.length > 1) return e.key === key;
  return /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === key : e.code === `Key${key.toUpperCase()}`;
}
