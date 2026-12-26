<script lang="ts">
  import { keyName } from '../data/keys.ts';

  /** What to press. The name of a mouse button would be wider than its picture. */
  let { code }: { code: string } = $props();

  const BUTTONS: Record<string, string> = { Mouse0: 'M5.300 1.700V7H1.700V6A4.300 4.300 0 0 1 5.300 1.700Z', Mouse1: 'M5 3.200h2v3.600H5Z', Mouse2: 'M6.700 1.700V7h3.600V6A4.300 4.300 0 0 0 6.700 1.700Z' };
</script>

{#if code in BUTTONS}
  <svg viewBox="0 0 12 16" role="img" aria-label={keyName(code)}><rect x="1" y="1" width="10" height="14" rx="5" /><path d={BUTTONS[code]} /></svg>
{:else}<kbd>{keyName(code)}</kbd>{/if}

<style>
  svg {
    display: block;
    width: 13px;
    fill: #f4f4f5;
    filter: drop-shadow(0 0 2px #000) drop-shadow(0 0 2px #000);
  }

  rect {
    fill: #0606078c;
    stroke: #a1a1aa;
    stroke-width: 1.2;
  }

  kbd {
    font-size: 11px;
  }
</style>
