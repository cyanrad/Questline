import type { Theme } from '../../bindings/questline/core/home/models.js';

/** What a built-in theme sets, read from its stylesheet. */
function declarationsOf(name: string): string {
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSStyleRule && rule.style.length && rule.selectorText.split(',').some((s) => /^\[data-theme=["']?([\w-]+)["']?\]$/.exec(s.trim())?.[1] === name)) return rule.style.cssText;
    }
  }
  return '';
}

/**
 * Themes that the robot made have tokens instead of a stylesheet. Dark ones build on steel, which every theme
 * does, and light ones on the only light one there is. Shows of rewards stay lit for the dark even then.
 */
export function stylesheetOf(themes: Theme[]): string {
  return themes
    .map(({ key, tokens, light }) => {
      const own = Object.entries(tokens ?? {}).map(([name, value]) => `${name}: ${value};`).join(' ');
      const self = `[data-theme='${key}']`;
      if (!light) return `${self} { color-scheme: dark; ${own} }`;
      return `${self} { ${declarationsOf('atlas')} ${own} } ${self} .limelight { ${declarationsOf('steel')} }`;
    })
    .join('\n');
}

let element: HTMLStyleElement | undefined;

/** Makes the themes known to the page. */
export function hangUp(themes: Theme[]): void {
  if (!element) {
    element = document.createElement('style');
    document.head.append(element);
  }
  const css = stylesheetOf(themes);
  if (element.textContent !== css) element.textContent = css;
}
