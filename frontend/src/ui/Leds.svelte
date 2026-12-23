<script lang="ts">
  let { value, rating }: { value: number; rating: 'importance' | 'impedance' | 'scale' } = $props();
</script>

<span class="leds" aria-hidden="true">
  {#each { length: 5 }, i}
    <i class={{ on: i < value }} style:--tone="var(--{rating}-{i + 1})"></i>
  {/each}
</span>

<style>
  .leds {
    display: inline-flex;
    gap: 3px;
  }

  i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--led-off);
    box-shadow: inset 0 1px 1px var(--recess);
  }

  .on {
    background: var(--tone);
    box-shadow: 0 0 4px color-mix(in srgb, var(--tone) 65%, transparent);
  }
</style>
