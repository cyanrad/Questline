/** Minecraft's 5x7 digits, the typeface for anything earned. */
const GLYPHS: Record<string, string> = {
  '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  '1': '..#..|.##..|..#..|..#..|..#..|..#..|#####',
  '2': '.###.|#...#|....#|..##.|.#...|#....|#####',
  '3': '.###.|#...#|....#|..##.|....#|#...#|.###.',
  '4': '...##|..#.#|.#..#|#...#|#####|....#|....#',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '..##.|.#...|#....|####.|#...#|#...#|.###.',
  '7': '#####|#...#|....#|...#.|..#..|..#..|..#..',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|...#.|.##..',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '-': '.....|.....|.....|#####|.....|.....|.....',
};

export const PIXEL_ROWS = 7;

export interface Pixel {
  x: number;
  y: number;
}

/** Lays text out on a pixel grid with one empty column between characters. */
export function layoutPixels(text: string): { pixels: Pixel[]; columns: number } {
  const pixels: Pixel[] = [];
  let left = 0;
  for (const char of text) {
    const rows = GLYPHS[char].split('|');
    rows.forEach((row, y) => [...row].forEach((c, x) => c === '#' && pixels.push({ x: left + x, y })));
    left += rows[0].length + 1;
  }
  return { pixels, columns: Math.max(left - 1, 0) };
}
