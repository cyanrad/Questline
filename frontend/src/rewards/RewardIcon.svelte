<script lang="ts">
  import { DEFAULT_ICON, REWARD_ICONS } from './icons.js';

  let { name, size }: { name: string; size: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
  <path d={REWARD_ICONS[name] ?? REWARD_ICONS[DEFAULT_ICON]} />
</svg>

<style>
  svg {
    display: block;
    flex: none;
    fill: currentColor;
  }
</style>
