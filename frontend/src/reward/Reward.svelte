<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { BossName } from '../bosses/art.js';
  import type { Award } from '../game.svelte.js';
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
    return play(canvas, {
      kind: prize.kind,
      amount: prize.amount,
      tier: award.tier,
      importance: award.importance,
      impedance: award.impedance,
      boss,
      pearls,
      shake,
      onland,
      onend,
    });
  });
</script>

<div
  class="reward"
  role="status"
  aria-label="Earned {prize.amount} {prize.name}"
  data-tier={award.tier}
  bind:this={root}
>
  <canvas bind:this={canvas}></canvas>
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
    p {
      animation: none !important;
    }
  }
</style>
