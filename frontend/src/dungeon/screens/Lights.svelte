<script lang="ts">
  /** A row of lights that goes out from the right. */
  let { label, value, most, tone, count = 20 }: { label: string; value: number; most: number; tone: string; count?: number } = $props();

  const lit = $derived((value / most) * count);
</script>

<div class="lights" role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={most} style:--tone={tone}>
  {#each { length: count }, i}
    <i class={{ off: lit <= i }}><b style:opacity={Math.min(1, Math.max(0, lit - i))}></b></i>
  {/each}
</div>

<style>
  .lights {
    display: flex;
    gap: 5px;
  }

  i {
    position: relative;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--led-off);
    box-shadow: inset 0 1px 1px var(--recess);
  }

  b {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: var(--tone);
    box-shadow: 0 0 5px color-mix(in srgb, var(--tone) 60%, transparent);
  }

  /* A light that goes out glows for a moment. */
  .off {
    animation: out 420ms ease-out;
  }

  @keyframes out {
    from { background: var(--tone); }
  }
</style>
