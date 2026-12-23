<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    value = $bindable(),
    rating,
    label,
    optional = false,
  }: {
    value: number;
    rating: 'importance' | 'impedance' | 'scale';
    label: string;
    /** Allows 0, by sliding left past the first socket. */
    optional?: boolean;
  } = $props();
</script>

<label title={label}>
  <Icon name={rating} />
  <span class="track">
    {#each { length: 5 }, i}
      <i class={{ on: i < value }} style:--tone="var(--{rating}-{i + 1})"></i>
    {/each}
    <!-- The real slider sits on top, invisible, with a thumb exactly one socket wide. -->
    <input class={{ optional }} type="range" min={optional ? 0 : 1} max="5" step="1" aria-label={label} bind:value />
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
    box-shadow: inset 0 1.5px 2px var(--recess), 0 1px 0 var(--bevel);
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

  /* One more thumb-width on the left, over the icon, is where 0 sits. */
  .optional {
    left: calc(-1 * var(--cell));
    width: calc(100% + var(--cell));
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
