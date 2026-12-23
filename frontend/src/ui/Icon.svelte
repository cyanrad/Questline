<script lang="ts">
  import { ICONS, type IconName } from './icons.js';

  let { name, size = 15 }: { name: IconName; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
  <path d={ICONS[name]} />
</svg>

<style>
  svg {
    flex: none;
    overflow: visible;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
