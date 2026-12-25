<script lang="ts">
  import { RARITY_TONES } from '../data/describe.ts';
  import type { Rarity } from '../data/items.ts';

  let { orb, size = 20, dim = false }: { orb: Rarity; size?: number; dim?: boolean } = $props();
</script>

<i class={{ dim }} style:--tone={RARITY_TONES[orb]} style:--size="{size}px"></i>

<style>
  i {
    flex: none;
    display: block;
    width: var(--size);
    height: var(--size);
    border-radius: 50%;
    background: radial-gradient(circle at 36% 30%, #fff 4%, color-mix(in srgb, var(--tone) 70%, #fff) 20%, var(--tone) 48%, color-mix(in srgb, var(--tone) 35%, #000) 100%);
    box-shadow: 0 0 9px color-mix(in srgb, var(--tone) 55%, transparent), inset 0 0 0 0.5px #0006;
  }

  .dim {
    background: var(--well);
    box-shadow: inset 0 1px 3px var(--recess), 0 0 0 1px color-mix(in srgb, var(--tone) 32%, var(--edge));
  }
</style>
