<script lang="ts">
  import IconButton from './IconButton.svelte';

  // The first click opens the lid and says what is next. The second one deletes.
  let {
    remove,
    ask,
    disabled = false,
  }: {
    remove: () => void;
    /** Takes over from the second click when deleting needs more than a yes. */
    ask?: () => void;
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
<span class={['delete', { open }]}>
  <span class="words" aria-hidden="true"><span>Click again</span></span>
  <IconButton
    icon={open ? 'trashOpen' : 'trash'}
    label={open ? 'Click again to delete' : 'Delete'}
    tone="var(--danger)"
    lit={open}
    {disabled}
    onclick={() => {
      if (ask) ask();
      else if (open) {
        // If it is refused, it takes two clicks again.
        open = false;
        remove();
      } else open = true;
    }}
    onblur={() => (open = false)}
  />
</span>

<style>
  .delete {
    flex: none;
    position: relative;
    display: flex;
    align-items: center;
    border-radius: var(--radius-s);
    color: var(--danger);
  }

  /* A slow glow that waits for an answer. Only its strength changes, so it costs nothing. */
  .delete::before {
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
  .delete.open :global(button:active:enabled) {
    transform: none;
  }

  @keyframes wait {
    50% { opacity: 0.45; }
  }
</style>
