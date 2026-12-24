<script lang="ts">
  import IconButton from './IconButton.svelte';
  import type { IconName } from './icons.js';

  // For what can't be undone. The first click says what is next, and the second one does it.
  let {
    icon,
    openIcon = icon,
    label,
    confirm,
    sure = false,
    disabled = false,
  }: {
    icon: IconName;
    /** What it looks like while it waits for the second click. */
    openIcon?: IconName;
    label: string;
    confirm: () => void;
    /** There is nothing to lose, or something else asks. One click is enough. */
    sure?: boolean;
    disabled?: boolean;
  } = $props();

  let open = $state(false);
</script>

<svelte:window
  onkeydowncapture={(e) => {
    // Escape only takes back the first click. The popup stays.
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    open = false;
  }}
/>

<!-- It grows to the left, so the second click is right where the first one was. -->
<span class={['confirm', { open }]}>
  <span class="words" aria-hidden="true"><span>Click again</span></span>
  <IconButton
    icon={open ? openIcon : icon}
    label={open ? `Click again: ${label.toLowerCase()}` : label}
    tone="var(--danger)"
    lit={open}
    {disabled}
    onclick={() => {
      if (sure || open) {
        // If it is refused, it takes two clicks again.
        open = false;
        confirm();
      } else open = true;
    }}
    onblur={() => (open = false)}
  />
</span>

<style>
  .confirm {
    flex: none;
    position: relative;
    display: flex;
    align-items: center;
    border-radius: var(--radius-s);
    color: var(--danger);
  }

  /* A slow glow that waits for an answer. Only its strength changes, so it costs nothing. */
  .confirm::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--danger) 17%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--danger) 55%, transparent);
    opacity: 0;
    transition: opacity var(--quick);
    pointer-events: none;
  }

  .open::before {
    opacity: 1;
    animation: wait 1.5s ease-in-out 220ms infinite;
  }

  .words {
    display: grid;
    grid-template-columns: 0fr;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    transition: grid-template-columns 190ms cubic-bezier(0.2, 0.9, 0.3, 1);
    /* A click on the words is a click on the button behind them. */
    pointer-events: none;
  }

  .words > span {
    min-width: 0;
    overflow: hidden;
    opacity: 0;
    transition: opacity var(--quick);
  }

  .open .words {
    grid-template-columns: 1fr;
  }

  .open .words > span {
    padding-left: 11px;
    opacity: 1;
  }

  /* The whole of it can be clicked, words included. */
  .open :global(button)::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  /* The usual nudge of a pressed button would shrink that area to the icon in the middle of a click. */
  .confirm.open :global(button:active:enabled) {
    transform: none;
  }

  @keyframes wait {
    50% { opacity: 0.45; }
  }
</style>
