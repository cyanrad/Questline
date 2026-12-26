import { mkdirSync, writeFileSync } from 'node:fs';
import { KINDS, formOf, type MadeKind } from '../src/dungeon/data/made/schema.ts';
import { VILLAGE } from '../src/dungeon/data/village.ts';
import { factsOf, roomOf } from '../src/dungeon/rules/made/facts.ts';

/**
 * Writes down how everything for the dungeon is described and what is there already, for the skills of the robot. Run
 * it after changing the schema or anything about the game.
 */
const to = new URL('../../core/ideas/skills/', import.meta.url);
for (const folder of ['forms', 'facts']) mkdirSync(new URL(folder, to), { recursive: true });
for (const kind of Object.keys(KINDS) as MadeKind[]) {
  writeFileSync(new URL(`forms/${kind}.txt`, to), formOf(kind));
  if (factsOf(kind)) writeFileSync(new URL(`facts/${kind}.txt`, to), factsOf(kind));
}
writeFileSync(new URL('facts/rooms.json', to), JSON.stringify(VILLAGE.map((_, id) => roomOf(id))));
