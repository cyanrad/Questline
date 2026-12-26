/** What a value has to look like. Everything is always there, because not every model can leave something out. */
export type Shape<T = unknown> = { check: (value: unknown, at: string, say: (complaint: string) => void) => void; json: Json; type?: T };
/** What it is, for whoever has to fill it in. */
interface Json { type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'; description?: string; enum?: string[]; items?: Json; properties?: Record<string, Json> }
export type Of<S> = S extends Shape<infer T> ? T : never;

const said = (value: unknown): string => {
  const text = JSON.stringify(value) ?? 'nothing';
  return text.length > 40 ? `${text.slice(0, 40)}...` : text;
};

export const text = (most: number, note = '', least = 0): Shape<string> => ({
  json: { type: 'string', description: `${note ? `${note}. ` : ''}Up to ${most} letters` },
  check(value, at, say) {
    if (typeof value !== 'string') say(`${at} has to be text`);
    else if (value.trim().length < least) say(`${at} is missing`);
    else if (value.length > most) say(`${at} is ${value.length} characters long, and ${most} is the most`);
    else if (value.includes('\u2014')) say(`${at} has a long dash in it, which nothing in the game has`);
  },
});

/** A number in some range. Zero is fine too where it means that there is none. */
export const number = (least: number, most: number, note = '', none = false): Shape<number> => ({
  json: { type: 'number', description: `${note ? `${note}. ` : ''}From ${least} to ${most}${none ? ', or 0 for none' : ''}` },
  check(value, at, say) {
    if (typeof value !== 'number' || !Number.isFinite(value)) say(`${at} has to be a number`);
    else if (!(none && value === 0) && (value < least || value > most)) say(`${at} is ${value}, but has to be from ${least} to ${most}${none ? ', or 0' : ''}`);
  },
});
export const whole = (least: number, most: number, note = '', none = false): Shape<number> => {
  const { json, check } = number(least, most, note, none);
  return {
    json: { ...json, type: 'integer' },
    check(value, at, say) {
      check(value, at, say);
      if (typeof value === 'number' && !Number.isInteger(value)) say(`${at} has to be a whole number`);
    },
  };
};

export const truth = (note = ''): Shape<boolean> => ({
  json: { type: 'boolean', ...(note && { description: note }) },
  check: (value, at, say) => void (typeof value !== 'boolean' && say(`${at} has to be true or false`)),
});

export const one = <const T extends string>(of: readonly T[], note = ''): Shape<T> => ({
  json: { type: 'string', enum: [...of], ...(note && { description: note }) },
  check: (value, at, say) => void (!(of as readonly unknown[]).includes(value) && say(`${at} is ${said(value)}, but has to be one of: ${of.join(', ')}`)),
});

export const list = <S extends Shape>(of: S, least: number, most: number, note = ''): Shape<Of<S>[]> => ({
  json: { type: 'array', items: of.json, description: `${note ? `${note}. ` : ''}${least === most ? `Exactly ${most}` : least ? `${least} to ${most}` : `Up to ${most}`}` },
  check(value, at, say) {
    if (!Array.isArray(value)) return say(`${at} has to be a list`);
    if (value.length < least || value.length > most) say(`${at} has ${value.length} entries, but needs ${least === most ? least : `${least} to ${most}`}`);
    value.slice(0, most).forEach((v, i) => of.check(v, `${at}[${i}]`, say));
  },
});

export const thing = <F extends Record<string, Shape>>(fields: F, note = ''): Shape<{ [K in keyof F]: Of<F[K]> }> => ({
  json: { type: 'object', properties: Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, s.json])), ...(note && { description: note }) },
  check(value, at, say) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return say(`${at || 'it'} has to be an object`);
    for (const [k, s] of Object.entries(fields)) s.check((value as Record<string, unknown>)[k], at ? `${at}.${k}` : k, say);
    for (const k in value) if (!(k in fields)) say(`${at ? `${at}.` : ''}${k} is unknown`);
  },
});

/** For what came later: whatever was made before doesn't have it, and still has to work. */
export const since = <S extends Shape>(of: S): Shape<Of<S> | undefined> => ({ json: of.json, check: (value, at, say) => void (value !== undefined && of.check(value, at, say)) });

export const color = (note = '', none = false): Shape<string> => ({
  json: { type: 'string', description: `${note ? `${note}. ` : ''}A hex color like #c9a45c${none ? ', or empty' : ''}` },
  check: (value, at, say) => void (!(none && value === '') && !(typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) && say(`${at} is ${said(value)}, but has to be a color like #c9a45c`)),
});

/** What a path of SVG may be made of. */
export const path = (most: number, note = '', none = false): Shape<string> => ({
  json: { type: 'string', description: `${note ? `${note}. ` : ''}An SVG path${none ? ', or empty' : ''}` },
  check(value, at, say) {
    if (none && value === '') return;
    if (typeof value !== 'string' || !/^\s*[Mm][\dMmLlHhVvCcSsQqTtAaZzeE\s,.+-]*$/.test(value)) say(`${at} is no path that starts with M`);
    else if (value.length > most) say(`${at} is ${value.length} characters long, and ${most} is the most`);
  },
});

/** Writes a shape down line by line. What was explained once is only named the next time. */
export function form({ json }: Shape): string {
  const known = new Map<Json, string>();
  const lines: string[] = [];
  const write = (of: Json, name: string, deep: number): void => {
    let [inner, many] = [of, ''];
    const notes = [of.description];
    while (inner.type === 'array') {
      [inner, many] = [inner.items!, `${many}list of `];
      if (inner.type !== 'object') notes.push(inner.description);
    }
    const before = known.get(inner);
    const note = notes.filter((n) => n).join('. ');
    const what = inner.type === 'object' ? `${many ? 'objects' : 'object'}${before ? ` like in ${before}` : ''}` : inner.enum ? inner.enum.map((e) => JSON.stringify(e)).join(' | ') : inner.type;
    lines.push(`${'  '.repeat(deep)}${name}: ${many}${what}${note ? `. ${note}` : ''}`);
    if (inner.type !== 'object' || before) return;
    known.set(inner, name);
    for (const [k, v] of Object.entries(inner.properties!)) write(v, k, deep + 1);
  };
  for (const [k, v] of Object.entries(json.properties!)) write(v, k, 0);
  return `${lines.join('\n')}\n`;
}
