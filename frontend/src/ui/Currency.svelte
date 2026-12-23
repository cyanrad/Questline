<script lang="ts">
  let { kind, size = 12 }: { kind: 'coin' | 'gem' | 'pearl'; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 12 12" class={kind} aria-hidden="true">
  {#if kind === 'coin'}
    <circle cx="6" cy="6" r="5.5" fill="currentColor" />
    <circle cx="6" cy="6" r="3.4" fill="none" stroke="#0000006b" />
  {:else if kind === 'gem'}
    <path d="M3.2 1h5.6L11.6 4.4 6 11.4.4 4.4Z" fill="currentColor" />
    <path d="M.4 4.4h11.2M3.9 4.4 6 11.4l2.1-7L6 1Z" fill="none" stroke="#00000061" stroke-width=".8" />
  {:else}
    <circle cx="6" cy="6" r="5.5" fill="currentColor" />
    <path d="M1.2 8A5.5 5.5 0 0 0 11.5 6 7 7 0 0 1 1.2 8Z" fill="#6d5a8a80" />
    <circle cx="4.2" cy="3.9" r="1.3" fill="#fff" />
  {/if}
</svg>

<style>
  svg {
    flex: none;
    overflow: visible;
  }

  .coin { color: var(--coin); }
  .gem { color: var(--gem); }
  .pearl { color: var(--pearl); }
</style>
