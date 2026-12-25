<script lang="ts">
  import { SORT_KEYS, type SortKey } from '../lib/sort.js';
  import IconButton from '../ui/IconButton.svelte';

  let { value, onchange }: { value: SortKey; onchange: (key: SortKey) => void } = $props();

  const LABELS: Record<SortKey, string> = {
    coins: 'Most coins first',
    importance: 'Most important first',
    impedance: 'Highest impedance first',
    duration: 'Shortest first',
    created: 'Newest first',
  };

  let open = $state(false);
  let root: HTMLElement;
</script>

<svelte:window
  onpointerdown={(e) => {
    if (open && !root.contains(e.target as Node)) open = false;
  }}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="sort"
  bind:this={root}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    open = false;
  }}
  onfocusout={(e) => {
    if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) open = false;
  }}
>
  <IconButton icon={value} label={LABELS[value]} aria-haspopup="true" aria-expanded={open} onclick={() => (open = !open)} />
  {#if open}
    <div class="menu">
      {#each SORT_KEYS as key (key)}
        <IconButton
          icon={key}
          label={LABELS[key]}
          lit={key === value}
          aria-pressed={key === value}
          onclick={() => {
            open = false;
            onchange(key);
          }}
        />
      {/each}
    </div>
  {/if}
</div>

<style>
  .sort {
    position: relative;
  }

  .menu {
    position: absolute;
    z-index: 4;
    top: calc(100% + 4px);
    right: 0;
    display: flex;
    padding: 4px;
    background: var(--plate);
    border-radius: var(--radius-m);
    box-shadow: var(--shadow-lifted);
  }
</style>
