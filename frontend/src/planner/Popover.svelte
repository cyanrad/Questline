<script lang="ts">
  import type { Snippet } from 'svelte';
  import { clamp } from './calendar.ts';

  // Opens beside a block of the week, or as a sheet at the bottom of a phone.
  let { anchor, version, label, children }: {
    /** The block it belongs to. */
    anchor: string;
    /** Whatever makes the block move when it changes. */
    version: unknown;
    label: string;
    children: Snippet;
  } = $props();

  const GAP = 10;
  let node: HTMLElement;

  function place(): void {
    const box = document.querySelector(`[data-slot="${CSS.escape(anchor)}"]`)?.getBoundingClientRect();
    if (!box) return;
    const { offsetWidth: width, offsetHeight: height } = node;
    const left = box.right + GAP + width > innerWidth - GAP && box.left - GAP - width >= GAP ? box.left - GAP - width : box.right + GAP;
    const x = clamp(left, GAP, innerWidth - width - GAP);
    const y = clamp(box.top - 6, 54, Math.max(innerHeight - height - GAP, 54));
    node.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  $effect(() => {
    void version;
    void anchor;
    place();
  });

  $effect(() => {
    // It grows and shrinks with what is in it.
    const size = new ResizeObserver(place);
    size.observe(node);
    return () => size.disconnect();
  });
</script>

<svelte:window onresize={place} onscrollcapture={place} />

<div class="popover" role="dialog" aria-label={label} bind:this={node}>
  <div class="body">{@render children()}</div>
</div>

<style>
  .popover {
    position: fixed;
    z-index: 6;
    top: 0;
    left: 0;
    width: 316px;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-height: calc(100vh - 64px);
    padding: 14px;
    overflow-y: auto;
    border-radius: var(--radius-l);
    background: var(--panel);
    box-shadow: var(--shadow-lifted);
  }

  @media (prefers-reduced-motion: no-preference) {
    .body {
      animation: appear 130ms cubic-bezier(0.2, 0.9, 0.3, 1.1);
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
      transform: translateY(5px) scale(0.98);
    }
  }

  @media (max-width: 640px) {
    .popover {
      inset: auto 0 0;
      width: 100%;
      transform: none !important;
    }

    .body {
      max-height: 72dvh;
      padding: 16px 16px calc(16px + var(--cover-bottom));
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    }
  }
</style>
