<script lang="ts">
  let {
    text,
    sweep = 0,
  }: {
    text: string | number;
    /** Seconds for the light to cross the text, over and over. At 0 it stays where --light puts it. */
    sweep?: number;
  } = $props();
</script>

<!-- A bright copy of the text sits behind a narrow, soft-edged window. Only the window and the copy
     move, in opposite directions, so nothing is ever repainted. -->
<span class="sheen" style:--sweep="{sweep}s">
  <span class="base">{text}</span>
  <span class={['window', { sweep }]} aria-hidden="true"><span class="bright">{text}</span></span>
</span>

<style>
  .sheen {
    position: relative;
    display: inline-block;
  }

  .base {
    background: var(--sheen-base, currentColor);
    background-clip: text;
    color: transparent;
  }

  .window,
  .bright {
    position: absolute;
    inset: 0;
  }

  .window {
    overflow: hidden;
    mask: linear-gradient(105deg, transparent 26%, #000 46% 54%, transparent 74%);
    transform: translateX(calc((var(--light, 0.5) - 0.5) * 150%));
  }

  .bright {
    color: var(--sheen-bright, var(--shine));
    transform: translateX(calc((0.5 - var(--light, 0.5)) * 150%));
  }

  .window.sweep {
    animation: across var(--sweep) linear infinite;
  }

  .sweep .bright {
    animation: back var(--sweep) linear infinite;
  }

  @keyframes across {
    from { transform: translateX(100%); }
    to { transform: translateX(-100%); }
  }

  @keyframes back {
    from { transform: translateX(-100%); }
    to { transform: translateX(100%); }
  }

  @media (prefers-reduced-motion: reduce) {
    .window.sweep,
    .sweep .bright {
      animation: none !important;
    }
  }
</style>
