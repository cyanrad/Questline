<script lang="ts">
  import type { Gain } from '../game.svelte.js';
  import Currency from './Currency.svelte';
  import PixelNumber from './PixelNumber.svelte';
  import Sheen from './Sheen.svelte';

  let {
    kind,
    amount,
    bonus,
    xp = 0,
    gains = [],
    size = 3,
  }: {
    kind: 'coin' | 'gem';
    amount: number;
    /** Percentage added by the description. */
    bonus: number;
    xp?: number;
    gains?: Gain[] | null;
    size?: number;
  } = $props();
</script>

<!-- What finishing something would bring. -->
<span class="estimate">
  {#if gains?.length}
    <span class="gains"><Sheen text={gains.map((g) => `+${g.levels} ${g.name}`).join(', ')} sweep={2.6} /></span>
  {/if}
  {#if xp}<span class="xp">{xp} XP</span>{/if}
  {#if bonus}<span class="bonus" title="From the length of the description">×{(1 + bonus / 100).toFixed(2).replace(/0$/, '')}</span>{/if}
  <Currency {kind} size={size * 4 + 2} />
  <PixelNumber value={amount} tone="var(--{kind})" {size} />
</span>

<style>
  .estimate {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 9px;
    min-width: 0;
    margin-left: auto;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gains {
    --sheen-base: linear-gradient(color-mix(in srgb, var(--pearl) 72%, #6b5a86) 0 0);
    min-width: 0;
    overflow: hidden;
    font-weight: 500;
  }

  .xp {
    color: var(--text-soft);
  }

  .bonus {
    color: var(--status-done);
    font-weight: 600;
  }
</style>
