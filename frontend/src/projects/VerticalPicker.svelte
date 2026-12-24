<script lang="ts">
  import type { Vertical } from '../../bindings/questline/core/projects/models.js';
  import { VERTICALS } from './verticals.js';

  let { value, onpick }: { value: Vertical; onpick: (vertical: Vertical) => void } = $props();
</script>

<div role="radiogroup" aria-label="Vertical">
  {#each VERTICALS as v (v.value)}
    <button type="button" role="radio" aria-checked={value === v.value} class={{ chosen: value === v.value }} style:--tone={v.tone} onclick={() => onpick(v.value)}>
      {v.label}
    </button>
  {/each}
</div>

<style>
  div {
    flex: none;
    display: flex;
    gap: 6px;
  }

  button {
    height: 26px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-s);
    color: var(--text-soft);
    font-size: 13px;
    font-weight: 500;
    transition: border-color var(--quick), color var(--quick), background var(--quick);
  }

  button:hover {
    border-color: var(--tone);
  }

  .chosen {
    border-color: var(--tone);
    background: color-mix(in srgb, var(--tone) 17%, transparent);
    color: var(--tone);
  }
</style>
