<script lang="ts">
  import { game } from '../game.svelte.js';
  import { VERTICALS } from './verticals.js';
</script>

<!-- One light for each vertical. A dark one hides its projects and their tasks. -->
<div role="group" aria-label="Verticals">
  {#each VERTICALS as v (v.value)}
    {const on = $derived(game.shows(v.value))}
    <button type="button" class={{ on }} style:--tone={v.tone} title={v.label} aria-label={v.label} aria-pressed={on} onclick={() => game.toggleVertical(v.value)}></button>
  {/each}
</div>

<style>
  div {
    display: flex;
    align-items: center;
  }

  button {
    display: grid;
    place-items: center;
    width: 19px;
    height: 28px;
  }

  button::before {
    content: '';
    width: 11px;
    height: 11px;
    border-radius: max(var(--radius-s) * 0.45, 1px);
    border: 1.5px solid color-mix(in srgb, var(--tone) 55%, transparent);
    transition: background var(--quick), box-shadow var(--quick), border-color var(--quick);
  }

  .on::before {
    border-color: var(--tone);
    background: var(--tone);
    box-shadow: 0 0 6px color-mix(in srgb, var(--tone) 55%, transparent);
  }

  button:hover::before {
    border-color: var(--tone);
    box-shadow: 0 0 8px color-mix(in srgb, var(--tone) 80%, transparent);
  }

  @media (hover: none) {
    button {
      width: 27px;
      height: 40px;
    }

    button::before {
      width: 14px;
      height: 14px;
    }
  }
</style>
