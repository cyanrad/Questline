/** What an island may be drawn with. There is nothing in here that could load or run anything. */
const TAGS = ['g', 'path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath'];
const NAMES = [
  'd', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'fx', 'fy', 'points', 'x1', 'y1', 'x2', 'y2', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'transform', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'clip-rule', 'id', 'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'clip-path', 'spreadMethod',
];
const PIECE = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/y;
const NAMED = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Says what is wrong with some shapes, or nothing. */
export function faultOf(shapes: string, least = 0): string | null {
  const open: string[] = [];
  let count = 0;
  for (let at = 0; at < shapes.length;) {
    if (/\s/.test(shapes[at])) { at++; continue; }
    PIECE.lastIndex = at;
    const found = PIECE.exec(shapes);
    if (!found) return `it can't be read at: ${shapes.slice(at, at + 40)}. Only SVG elements with quoted attributes, no text, comments or styles`;
    const [whole, closes, tag, attributes, single] = found;
    at += whole.length;
    if (!TAGS.includes(tag)) return `<${tag}> is not allowed, only ${TAGS.join(', ')}`;
    if (closes) {
      if (open.pop() !== tag) return `</${tag}> closes nothing`;
      continue;
    }
    count++;
    if (!single) open.push(tag);
    for (const [, name, a, b] of attributes.matchAll(NAMED)) {
      const value = a ?? b;
      if (!NAMES.includes(name)) return `the attribute ${name} is not allowed`;
      if (/url\(/.test(value) ? !/^url\(#[\w-]+\)$/.test(value) : /[:\\&;]/.test(value)) return `${name}="${value.slice(0, 40)}" is not allowed`;
    }
  }
  if (open.length) return `<${open.at(-1)}> is never closed`;
  return count < least ? `it has ${count} elements, and needs at least ${least} to be worth looking at` : null;
}

/** Keeps the names inside of one drawing apart from those of any other. */
export const apart = (shapes: string, key: string): string => shapes.replace(/\bid=(["'])/g, `id=$1${key}-`).replace(/url\(#/g, `url(#${key}-`);
