<script lang="ts">
  import type { Glyph } from '../data/glyphs.ts';

  /** Takes on the color of the text around it. */
  let { glyph, size = 24 }: { glyph: Glyph; size?: number } = $props();
</script>

<svg viewBox="-12 -12 24 24" width={size} height={size} aria-hidden="true">
  <g class="faint">
    <path class="fill" d={glyph.faintFill} />
    <path class="line" d={glyph.faintLine} />
  </g>
  <path class="fill" d={glyph.fill} />
  <path class="line" d={glyph.line} />
</svg>

<style>
  svg {
    display: block;
    overflow: visible;
  }

  .fill {
    fill: currentColor;
  }

  .line {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .faint {
    opacity: 0.5;
  }
</style>
