import { OUT, SIDES, type Side } from './layout.ts';

type Dice = () => number;
const roll = (random: Dice, low: number, high: number): number => low + Math.floor(random() * (high - low + 1));

/** Digs until it is a cave, and not just a tunnel. */
export function digCave(w: number, h: number, doors: Set<Side>, random: Dice): string[] {
  for (let tries = 0; ; tries++) {
    const letters = dig(w, h, doors, random);
    if (tries < 30 && letters.flat().filter((l) => l === '.').length < w * h * 0.42) continue;
    furnish(letters, random, Math.round((w * h) / 130), Math.round((w * h) / 110));
    return letters.map((row) => row.join(''));
  }
}

/** A cave that nobody planned: rock and gaps, smoothed until they hang together. Its letters are those of the drawings. */
function dig(w: number, h: number, doors: Set<Side>, random: Dice): string[][] {
  // It is dug in blocks of two squares, so nothing in it is too narrow for an ogre.
  const [cw, ch] = [(w - 1) / 2, (h - 1) / 2];
  let rock = Array.from({ length: ch }, (_, y) => Array.from({ length: cw }, (_, x) => random() < (x === 0 || y === 0 || x === cw - 1 || y === ch - 1 ? 0.68 : 0.36)));
  const solid = (x: number, y: number): boolean => x < 0 || y < 0 || x >= cw || y >= ch || rock[y][x];
  for (let round = 0; round < 2; round++) {
    rock = rock.map((row, y) => row.map((_, x) => {
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (solid(x + dx, y + dy)) around++;
      return around >= 5;
    }));
  }
  // Every door gets a crooked way to the middle.
  const [mx, my] = [cw >> 1, ch >> 1];
  for (let y = my - 1; y <= my + 1; y++) for (let x = mx - 1; x <= mx + 1; x++) if (rock[y]) rock[y][x] = false;
  for (const side of doors) {
    const [dx, dy] = OUT[side];
    let [x, y] = [dx > 0 ? cw - 1 : dx < 0 ? 0 : mx, dy > 0 ? ch - 1 : dy < 0 ? 0 : my];
    while (x !== mx || y !== my) {
      rock[y][x] = false;
      const across = x !== mx && (y === my || random() < 0.6);
      if (across) x += Math.sign(mx - x);
      else y += Math.sign(my - y);
      rock[y][x] = false;
      // Now and then it swerves.
      if (random() < 0.3) [x, y] = dx ? [x, Math.max(0, Math.min(ch - 1, y + roll(random, -1, 1)))] : [Math.max(0, Math.min(cw - 1, x + roll(random, -1, 1))), y];
    }
  }
  const letters = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (rock[Math.min(ch - 1, y >> 1)][Math.min(cw - 1, x >> 1)] ? '#' : '.')));
  for (const side of doors) {
    const [dx, dy] = OUT[side];
    const [x, y] = [dx > 0 ? w - 1 : dx < 0 ? 0 : (w - 1) / 2, dy > 0 ? h - 1 : dy < 0 ? 0 : (h - 1) / 2];
    for (let deep = 0; deep < 3; deep++) for (let i = -1; i <= 1; i++) letters[y - dy * deep + (dx ? i : 0)][x - dx * deep + (dy ? i : 0)] = '.';
  }
  keepWhatIsReached(letters);
  return letters;
}

/** Narrow ways between thin walls, with some of them broken through. */
export function digMaze(w: number, h: number, doors: Set<Side>, random: Dice): string[] {
  const [across, down] = [(w + 1) / 4, (h + 1) / 4];
  const letters = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ((x + 1) % 4 && (y + 1) % 4 ? '.' : '#')));
  const seen = new Set<number>([(across >> 1) + (down >> 1) * across]);
  const trail = [...seen];
  const open = (x: number, y: number, side: Side): void => {
    const [dx, dy] = OUT[side];
    for (let i = -1; i <= 1; i++) letters[y * 4 + 1 + dy * 2 + (dx ? i : 0)][x * 4 + 1 + dx * 2 + (dy ? i : 0)] = '.';
  };
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < across && y < down;
  while (trail.length) {
    const here = trail[trail.length - 1];
    const [x, y] = [here % across, Math.floor(here / across)];
    const ways = SIDES.filter((s) => inside(x + OUT[s][0], y + OUT[s][1]) && !seen.has(x + OUT[s][0] + (y + OUT[s][1]) * across));
    if (!ways.length) {
      trail.pop();
      continue;
    }
    const side = ways[roll(random, 0, ways.length - 1)];
    open(x, y, side);
    const to = x + OUT[side][0] + (y + OUT[side][1]) * across;
    seen.add(to);
    trail.push(to);
  }
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) for (const side of [0, 1] as Side[]) if (random() < 0.28 && inside(x + OUT[side][0], y + OUT[side][1])) open(x, y, side);
  // A few corners where walls no longer hold anything are gone, which makes small chambers.
  for (let y = 3; y < h - 1; y += 4) for (let x = 3; x < w - 1; x += 4) if (random() < 0.35 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => letters[y + dy][x + dx] === '.')) letters[y][x] = '.';
  furnish(letters, random, 0, Math.round((across * down) / 4));
  return letters.map((row) => row.join(''));
}

/** Closes whatever can't be walked to from the middle. */
function keepWhatIsReached(letters: string[][]): void {
  const [h, w] = [letters.length, letters[0].length];
  const seen = new Set<number>([(h >> 1) * w + (w >> 1)]);
  for (const at of seen) {
    const [x, y] = [at % w, Math.floor(at / w)];
    for (const [dx, dy] of OUT) if (letters[y + dy]?.[x + dx] === '.') seen.add((y + dy) * w + x + dx);
  }
  letters.forEach((row, y) => row.forEach((_, x) => {
    if (!seen.has(y * w + x)) row[x] = '#';
  }));
}

/** Marks places for bands, apart from each other, and puts low things where they leave a way on all sides. */
function furnish(letters: string[][], random: Dice, things: number, marks: number): void {
  const [h, w] = [letters.length, letters[0].length];
  const roomy = (x: number, y: number, reach: number): boolean => {
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (letters[y + dy]?.[x + dx] !== '.') return false;
    return true;
  };
  const inLane = (x: number, y: number): boolean => (Math.abs(x - (w - 1) / 2) < 2 && Math.min(y, h - 1 - y) < 4) || (Math.abs(y - (h - 1) / 2) < 2 && Math.min(x, w - 1 - x) < 4);
  const placed: [number, number][] = [];
  const scatter = (letter: string, count: number, apart: number): void => {
    for (let tries = 0, done = 0; done < count && tries < 300; tries++) {
      const [x, y] = [roll(random, 1, w - 2), roll(random, 1, h - 2)];
      if (!roomy(x, y, 1) || inLane(x, y) || placed.some(([px, py]) => Math.hypot(px - x, py - y) < apart)) continue;
      letters[y][x] = letter;
      placed.push([x, y]);
      done++;
    }
  };
  scatter('g', Math.max(2, marks), 5);
  scatter('o', things, 3);
}
