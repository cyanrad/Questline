<script lang="ts">
  import { Color } from '../../bindings/questline/core/tags/models.js';

  let {
    value,
    auto,
    autoLabel,
    onpick,
  }: {
    value: Color;
    /** The color it has when none is chosen. */
    auto: string;
    autoLabel: string;
    onpick: (color: Color) => void;
  } = $props();

  const COLORS = Object.values(Color).filter((c) => c !== Color.$zero);
  const options = $derived([
    { color: Color.$zero, tone: auto, label: autoLabel },
    ...COLORS.map((color) => ({ color, tone: `var(--skill-${color})`, label: color[0].toUpperCase() + color.slice(1) })),
  ]);
</script>

<div role="radiogroup" aria-label="Color">
  {#each options as o (o.color)}
    <button
      type="button"
      role="radio"
      class={{ chosen: value === o.color, auto: o.color === Color.$zero }}
      style:--tone={o.tone}
      title={o.label}
      aria-label={o.label}
      aria-checked={value === o.color}
      onclick={() => onpick(o.color)}
    ></button>
  {/each}
</div>

<style>
  div {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    margin-left: -6px;
  }

  button {
    display: grid;
    place-items: center;
    width: 27px;
    height: 27px;
    border-radius: 50%;
  }

  button::before {
    content: '';
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--tone);
    transition: transform var(--quick), box-shadow var(--quick);
  }

  /* Hollow, because it isn't a color of its own. It takes after something else. */
  .auto {
    margin-right: 6px;
  }

  .auto::before {
    background: none;
    border: 2.5px dotted var(--tone);
  }

  button:hover::before {
    transform: scale(1.18);
  }

  .chosen::before {
    box-shadow: 0 0 0 2.5px var(--panel), 0 0 0 4px var(--tone), 0 0 10px color-mix(in srgb, var(--tone) 60%, transparent);
  }
</style>
