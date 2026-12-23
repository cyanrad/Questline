<script lang="ts" module>
  import { Status } from '../game.svelte.js';

  export const STATUSES = [
    { value: Status.Todo, label: 'To do', tone: 'var(--status-todo)' },
    { value: Status.Blocked, label: 'Blocked', tone: 'var(--status-blocked)' },
    { value: Status.InProgress, label: 'In progress', tone: 'var(--status-in-progress)' },
    { value: Status.Done, label: 'Done', tone: 'var(--status-done)' },
  ];
</script>

<script lang="ts">
  let { status, lit = true }: { status: Status; lit?: boolean } = $props();

  const tone = $derived(STATUSES.find((s) => s.value === status)!.tone);
</script>

<!-- Each status has its own shape, so it never relies on color alone. -->
<svg viewBox="0 0 14 14" class={{ lit }} style:--tone={tone} aria-hidden="true">
  {#if status === Status.Done}
    <circle class={lit ? 'fill' : 'ring'} cx="7" cy="7" r={lit ? 6 : 5.2} />
    <path class={lit ? 'cut' : 'ring'} d="M4.6 7.2 6.3 8.9 9.4 5.3" />
  {:else}
    <circle class="ring" cx="7" cy="7" r="5.2" />
    {#if status === Status.Blocked}
      <path class="ring" d="M4.6 7h4.8" />
    {:else if status === Status.InProgress}
      <path class="fill" d="M7 4a3 3 0 0 1 0 6Z" />
    {/if}
  {/if}
</svg>

<style>
  svg {
    flex: none;
    display: block;
    width: 14px;
    height: 14px;
    overflow: visible;
    --paint: var(--groove);
  }

  .lit {
    --paint: var(--tone);
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--tone) 60%, transparent));
  }

  .ring {
    fill: none;
    stroke: var(--paint);
    stroke-width: 1.7;
    stroke-linecap: round;
  }

  .fill {
    fill: var(--paint);
  }

  .cut {
    fill: none;
    stroke: var(--bg);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
</style>
