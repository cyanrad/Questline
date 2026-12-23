/** 5x7 dot-matrix glyphs, the typeface for anything earned. */
const GLYPHS: Record<string, string> = {
  '0': '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  '1': '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  '2': '.###.|#...#|....#|...#.|..#..|.#...|#####',
  '3': '#####|...#.|..#..|...#.|....#|#...#|.###.',
  '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '..##.|.#...|#....|####.|#...#|#...#|.###.',
  '7': '#####|....#|...#.|..#..|.#...|.#...|.#...',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|...#.|.##..',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '-': '.....|.....|.....|#####|.....|.....|.....',
};

export const DOT_ROWS = 7;

export interface Dot {
  x: number;
  y: number;
  lit: boolean;
}

/** Lays text out on a dot grid, one column apart. Coordinates are in grid cells. */
export function layoutDots(text: string): { dots: Dot[]; columns: number } {
  const dots: Dot[] = [];
  let left = 0;
  for (const char of text) {
    const rows = GLYPHS[char].split('|');
    rows.forEach((row, y) => [...row].forEach((c, x) => dots.push({ x: left + x, y, lit: c === '#' })));
    left += rows[0].length + 1;
  }
  return { dots, columns: Math.max(left - 1, 0) };
}
