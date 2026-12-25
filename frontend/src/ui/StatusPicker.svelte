<script lang="ts">
  import StatusGlyph, { type StatusInfo } from './StatusGlyph.svelte';

  let {
    options,
    value,
    onpick,
  }: { options: StatusInfo[]; value: string; onpick: (status: string) => void } = $props();
</script>

<div role="radiogroup" aria-label="Status">
  {#each options as s (s.value)}
    <button
      type="button"
      role="radio"
      title={s.label}
      aria-label={s.label}
      aria-checked={value === s.value}
      onclick={() => onpick(s.value)}
    >
      <StatusGlyph status={s.value} lit={value === s.value} />
    </button>
  {/each}
</div>

<style>
  div {
    display: flex;
    flex: none;
    margin: 0 -1px 0 auto;
  }

  button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 30px;
    border-radius: var(--radius-s);
  }

  button:hover {
    background: var(--tint);
  }

  @media (hover: none) {
    button {
      width: 40px;
      height: 38px;
    }
  }
</style>
