<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { BossName } from '../bosses/art.js';
  import type { Award } from '../game.svelte.js';
  import { hold } from './hold.js';
  import { play } from './show.js';
  import { TIERS, timing } from './tiers.js';

  let {
    award,
    shake,
    onland,
    onend,
  }: {
    award: Award;
    shake: (x: number, y: number, zoom?: number) => void;
    onland: () => void;
    onend: () => void;
  } = $props();

  // One line per skill, however many levels it gained.
  const skills = $derived.by(() => {
    const byTag = new Map<number, { name: string; level: number; pearls: number }>();
    for (const up of award.levelUps ?? []) {
      const pearls = (byTag.get(up.tagId)?.pearls ?? 0) + up.pearls;
      byTag.set(up.tagId, { name: up.name, level: up.level, pearls });
    }
    return [...byTag.values()];
  });

  // A task pays coins and a project pays gems, never both.
  const prize = $derived(
    award.gems
      ? { kind: 'gem' as const, amount: award.gems, name: 'gems' }
      : { kind: 'coin' as const, amount: award.coins, name: 'coins' },
  );
  const boss = $derived((award.boss || null) as BossName | null);
  const at = $derived(timing(award.tier, award.impedance, boss));

  let root: HTMLElement;
  let canvas: HTMLCanvasElement;
  let started = $state(false);
  let flash: HTMLElement;

  onMount(() => {
    if (prefersReducedMotion.current) {
      onland();
      const timer = setTimeout(onend, skills.length ? 1600 : 0);
      return () => clearTimeout(timer);
    }
    const pearls = [...root.querySelectorAll<HTMLElement>('[data-pearls]')].map((element) => ({
      element,
      count: Number(element.dataset.pearls),
    }));
    let release = () => {};
    const stop = play(canvas, {
      kind: prize.kind,
      amount: prize.amount,
      tier: award.tier,
      importance: award.importance,
      impedance: award.impedance,
      boss,
      pearls,
      shake,
      onstart: () => {
        started = true;
        release = hold(document.querySelector('.app')!);
      },
      flash: (color, strength) => {
        flash.style.opacity = strength.toFixed(3);
        if (strength) flash.style.backgroundColor = color;
      },
      onland,
      onend,
    });
    return () => {
      stop();
      release();
    };
  });
</script>

<div
  class={['reward limelight', { started }]}
  role="status"
  aria-label="Earned {prize.amount} {prize.name}"
  data-tier={award.tier}
  bind:this={root}
>
  <i class={['dim', { grand: award.tier >= 4 || boss }]} style:--end="{at.end - 420}ms"></i>
  <canvas bind:this={canvas}></canvas>
  <i class="flash" bind:this={flash}></i>
  <div
    class="skills"
    style:--start="{at.impact}ms"
    style:--length="{at.leave - at.impact + 700}ms"
    style:top="calc(42% + {TIERS[award.tier - 1].pitch * 3.5 + 30}px)"
  >
    {#each skills as skill, i (skill.name)}
      <p style:--i={i}>
        {skill.name}
        <b data-pearls={skill.pearls} aria-label="level {skill.level}">{skill.level}</b>
      </p>
    {/each}
  </div>
</div>

<style>
  .reward {
    position: fixed;
    inset: 0;
    z-index: 20;
    pointer-events: none;
  }

  /* The dimming and the flashes are plain elements over the whole window. Fading one is free, while
     filling a canvas that size sixty times a second is not. */
  .dim,
  .flash {
    position: absolute;
    inset: 0;
    will-change: opacity;
  }

  .dim {
    background: radial-gradient(circle max(66vw, 66vh) at 50% 42%, rgb(9 9 11 / 0.88), rgb(9 9 11 / 0.5) 55%, rgb(9 9 11 / 0));
    opacity: 0;
  }

  .started .dim {
    opacity: 1;
    animation: dim 240ms linear both, lift 420ms linear var(--end) forwards;
  }

  .dim.grand {
    background: radial-gradient(
      circle max(66vw, 66vh) at 50% 42%,
      rgb(9 9 11 / 0.94), rgb(9 9 11 / 0.86) 55%, rgb(9 9 11 / 0.78)
    );
  }

  .flash {
    opacity: 0;
  }

  @keyframes dim {
    from { opacity: 0; }
  }

  @keyframes lift {
    to { opacity: 0; }
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .skills {
    position: absolute;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    gap: 6px;
  }

  p {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 12px;
    font-size: 22px;
    font-weight: 500;
    text-shadow: 0 0 10px var(--edge), 0 0 4px var(--edge);
    opacity: 0;
  }

  .started p {
    animation: show var(--length) ease calc(var(--start) + var(--i) * 80ms) both;
  }

  b {
    font-size: 30px;
    font-weight: 700;
    color: var(--pearl);
    text-shadow: 0 0 16px color-mix(in srgb, var(--pearl) 60%, transparent);
    font-variant-numeric: tabular-nums;
  }

  @keyframes show {
    0% { opacity: 0; }
    16%, 78% { opacity: 1; }
    100% { opacity: 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .dim {
      display: none;
    }

    p {
      opacity: 1 !important;
      animation: none !important;
    }
  }
</style>
