<script lang="ts">
  let { value, tone = 'var(--led)', size = 5 }: { value: number; tone?: string; size?: number } = $props();
</script>

<span class="leds" style:--tone={tone} style:--size="{size}px" aria-hidden="true">
  {#each { length: 5 }, i}
    <i class={{ on: i < value }}></i>
  {/each}
</span>

<style>
  .leds {
    display: inline-flex;
    gap: 3px;
  }

  i {
    width: var(--size);
    height: var(--size);
    border-radius: 50%;
    background: var(--led-off);
    box-shadow: inset 0 1px 1px #000000b3;
  }

  .on {
    background: var(--tone);
    box-shadow: 0 0 4px color-mix(in srgb, var(--tone) 65%, transparent);
  }
</style>
