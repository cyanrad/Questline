<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { ICONS, type IconName } from './icons.js';

  let {
    icon,
    label,
    tone = 'var(--led)',
    lit = false,
    ...attrs
  }: HTMLButtonAttributes & { icon: IconName; label: string; tone?: string; lit?: boolean } = $props();
</script>

<!-- An icon etched into the metal. Its groove fills with light on hover. -->
<button type="button" title={label} aria-label={label} class={{ lit }} style:--tone={tone} {...attrs}>
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path class="groove" d={ICONS[icon]} />
    <path class="leds" d={ICONS[icon]} />
  </svg>
</button>

<style>
  button {
    flex: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 28px;
    border-radius: var(--radius-s);
  }

  button:active:enabled {
    transform: translateY(0.5px);
  }

  button:disabled {
    opacity: 0.35;
    cursor: default;
  }

  svg {
    width: 14px;
    height: 14px;
    overflow: visible;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .groove {
    stroke: var(--groove);
    stroke-width: 1.8;
    filter: drop-shadow(0 -1px 0 var(--groove-shade)) drop-shadow(0 0.75px 0 var(--groove-light));
    transition: stroke var(--quick), opacity var(--quick);
  }

  .leds {
    stroke: var(--tone);
    stroke-width: 1.9;
    stroke-dasharray: 0.01 2;
    opacity: 0;
    filter: drop-shadow(0 0 2px var(--tone)) drop-shadow(0 0 6px var(--tone));
    transition: opacity var(--quick);
  }

  button:focus-visible:enabled .groove,
  .lit .groove {
    stroke: var(--tone);
    opacity: 0.35;
  }

  button:focus-visible:enabled .leds,
  .lit .leds {
    opacity: 1;
  }

  /* Whatever a finger touched last counts as hovered for good. */
  @media (hover: hover) {
    button:hover:enabled .groove {
      stroke: var(--tone);
      opacity: 0.35;
    }

    button:hover:enabled .leds {
      opacity: 1;
    }
  }

  @media (hover: none) {
    button {
      width: 40px;
      height: 40px;
    }

    svg {
      width: 17px;
      height: 17px;
    }

    button:active:enabled .leds {
      opacity: 1;
    }
  }
</style>
