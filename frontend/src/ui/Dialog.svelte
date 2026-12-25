<script lang="ts">
  import type { Snippet } from 'svelte';
  import { touch } from '../lib/phone.js';

  let {
    label,
    width,
    bare = false,
    onclose,
    children,
  }: {
    label: string;
    width: string;
    /** Without a panel, for something that has a shape of its own. */
    bare?: boolean;
    onclose: () => void;
    children: Snippet;
  } = $props();

  let pressedOutside = false;

  const open = (node: HTMLDialogElement): void => {
    // The first field would get the focus, and on a phone that brings up the keyboard.
    node.autofocus = touch;
    node.showModal();
  };
</script>

<!-- The native dialog provides the focus trap and keeps the page behind it inert. -->
<dialog
  class={{ sheet: !bare }}
  {@attach open}
  aria-label={label}
  style:width
  oncancel={(e) => {
    e.preventDefault();
    onclose();
  }}
  onpointerdown={(e) => (pressedOutside = e.target === e.currentTarget)}
  onclick={(e) => {
    // Only a full click on the backdrop closes, not a text selection that ends there.
    if (pressedOutside && e.target === e.currentTarget) onclose();
  }}
>
  <div class={{ body: !bare }}>{@render children()}</div>
</dialog>

<style>
  dialog {
    max-width: calc(100vw - 48px);
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    overflow: visible;
  }

  dialog:focus {
    outline: 0;
  }

  dialog::backdrop {
    background: var(--scrim);
  }

  .body {
    background: var(--panel);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-lifted);
  }

  @media (prefers-reduced-motion: no-preference) {
    dialog {
      animation: rise 160ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
    }

    dialog::backdrop {
      animation: fade 160ms ease;
    }
  }

  /* On a phone it is a sheet that comes up from the bottom. */
  @media (max-width: 640px) {
    dialog {
      max-width: 100%;
    }

    .sheet {
      min-width: 100%;
      margin: auto 0 0;
    }

    .sheet > .body {
      padding-bottom: var(--cover-bottom);
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    }
  }

  @media (max-width: 640px) and (prefers-reduced-motion: no-preference) {
    .sheet {
      animation: sheet 220ms cubic-bezier(0.2, 0.9, 0.3, 1);
    }
  }

  @keyframes sheet {
    from {
      transform: translateY(60%);
    }
  }

  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(10px) scale(0.98);
    }
  }

  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
