<script lang="ts">
  /** What one light of a bar stands for. */
  const EACH = 10;
  /** A row of lights that goes out from the right. Each stands for 10, unless there is some number of them. */
  let { label, value, most, tone, count, size = 6 }: { label: string; value: number; most: number; tone: string; count?: number; size?: number } = $props();

  const each = $derived(count ? most / count : EACH);
  const all = $derived(count ?? Math.ceil(most / EACH));
  /** How bright one of them is. The last one may stand for less than the others. */
  const lit = (i: number): number => Math.min(1, Math.max(0, (value - i * each) / Math.min(each, most - i * each)));
</script>

<div class="lights" role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={most} style:--tone={tone} style:--size="{size}px">
  {#each { length: all }, i}
    <i class={{ off: !lit(i) }}><b style:opacity={lit(i)}></b></i>
  {/each}
</div>

<style>
  .lights {
    display: flex;
    gap: max(4px, calc(var(--size) / 2));
  }

  i {
    position: relative;
    width: var(--size);
    height: var(--size);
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
