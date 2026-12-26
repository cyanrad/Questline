import { mkdirSync, writeFileSync } from 'node:fs';
import { KINDS, formOf, type MadeKind } from '../src/dungeon/data/made/schema.ts';

/** Writes down how everything for the dungeon is described, for the skills of the robot. Run it after changing the schema. */
const to = new URL('../../core/ideas/skills/forms/', import.meta.url);
mkdirSync(to, { recursive: true });
for (const kind of Object.keys(KINDS) as MadeKind[]) writeFileSync(new URL(`${kind}.txt`, to), formOf(kind));
