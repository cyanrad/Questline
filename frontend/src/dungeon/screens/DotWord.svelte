<script lang="ts" module>
  /** The letters of the STEEL wordmark, 5 by 7 sockets each, and the ones that it doesn't have. */
  const GLYPHS: Record<string, string[]> = {
    E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
    N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  };
</script>

<script lang="ts">
  /** A word of carved sockets, whose lights come on from the left when it is lit. */
  let { word, lit }: { word: string; lit: boolean } = $props();

  const PITCH = 10;
  const GAP = 2;
  const disc = (x: number, y: number, r: number): string => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
  const width = $derived(word.length * 5 + (word.length - 1) * GAP);
  /** One path for each column, so that they can come on one after the other. */
  const columns = $derived(
    Array.from({ length: width }, (_, x) => {
      const glyph = GLYPHS[word[Math.floor(x / (5 + GAP))]];
      return glyph.flatMap((row, y) => (row[x % (5 + GAP)] === '#' ? [[(x + 0.5) * PITCH, (y + 0.5) * PITCH] as const] : []));
    }),
  );
  const draw = (r: number, dots: readonly (readonly [number, number])[]): string => dots.map(([x, y]) => disc(x, y, r)).join('');
  const sockets = $derived(draw(4.2, columns.flat()));
  const clip = $props.id();
</script>

<svg class={{ lit }} viewBox="0 0 {width * PITCH} {7 * PITCH}" aria-hidden="true">
  <clipPath id={clip}><path d={sockets} /></clipPath>
  <path class="lip" d={sockets} transform="translate(0 1)" />
  <path class="edge" d={sockets} />
  <path class="floor" d={sockets} transform="translate(0 1.2)" clip-path="url(#{clip})" />
  <g>
    {#each columns as dots, x (x)}<path class="led" d={draw(3.9, dots)} style:transition-delay="{x * 9}ms" />{/each}
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    overflow: visible;
  }

  .lip {
    fill: var(--bevel);
  }

  .edge {
    fill: var(--edge);
  }

  .floor {
    fill: var(--well);
  }

  g {
    filter: drop-shadow(0 0 2px #f4f4f5d9) drop-shadow(0 0 7px #d4d4d880);
  }

  .led {
    fill: #f4f4f5;
    /* A little of them shows, so that the word can be read before. */
    opacity: 0.16;
    transition: opacity 160ms;
  }

  .lit .led {
    opacity: 1;
  }
</style>
