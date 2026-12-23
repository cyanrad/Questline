<script lang="ts">
  import Icon from './Icon.svelte';
  import type { IconName } from './icons.js';

  let {
    value = $bindable(),
    icon,
    label,
    tone = 'var(--led)',
  }: { value: number; icon: IconName; label: string; tone?: string } = $props();
</script>

<label title={label} style:--tone={tone}>
  <Icon name={icon} />
  <span class="track">
    {#each { length: 5 }, i}
      <i class={{ on: i < value }}></i>
    {/each}
    <!-- The real slider sits on top, invisible, with a thumb exactly one socket wide. -->
    <input type="range" min="1" max="5" step="1" aria-label={label} bind:value />
  </span>
</label>

<style>
  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-soft);
  }

  .track {
    --cell: 20px;
    position: relative;
    display: inline-grid;
    grid-template-columns: repeat(5, var(--cell));
    height: 28px;
    place-items: center;
    border-radius: var(--radius-s);
  }

  .track:has(:focus-visible) {
    outline: 1.5px solid var(--line-strong);
  }

  i {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--well);
    box-shadow: inset 0 1.5px 2px #000000d9, 0 1px 0 var(--bevel);
    transition: background var(--quick), box-shadow var(--quick);
  }

  .on {
    background: var(--tone);
    box-shadow: 0 0 7px color-mix(in srgb, var(--tone) 60%, transparent);
  }

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
    appearance: none;
  }

  input::-webkit-slider-runnable-track {
    height: 100%;
  }

  input::-webkit-slider-thumb {
    appearance: none;
    width: var(--cell);
    height: 28px;
  }
</style>
