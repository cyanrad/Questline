<script lang="ts">
  import { RARITY_TONES } from '../data/describe.ts';
  import type { Rarity } from '../data/items.ts';

  /** One light for each rarity, on up to the one that something has. */
  let { from, to, rarity }: { from: Rarity; to: Rarity; rarity: Rarity | null } = $props();
</script>

<span style:--tone={RARITY_TONES[rarity ?? 0]}>
  {#each { length: to - from + 1 }, i}<i class={{ on: rarity !== null && from + i <= rarity }}></i>{/each}
</span>

<style>
  span {
    display: flex;
    gap: 4px;
  }

  i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--led-off);
  }

  .on {
    background: var(--tone);
    box-shadow: 0 0 5px color-mix(in srgb, var(--tone) 70%, transparent);
  }
</style>
