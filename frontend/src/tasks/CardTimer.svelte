<script lang="ts">
  import { game, type Task } from '../game.svelte.js';
  import { elapsed, formatClock } from '../lib/timer.js';
  import { clock } from '../ui/clock.js';
  import Icon from '../ui/Icon.svelte';

  let { task }: { task: Task } = $props();

  const running = $derived(task.runningSince !== null);
  const text = $derived(formatClock(elapsed(task, running ? clock.now : 0)));
</script>

<!-- It keeps its clicks to itself, so pausing neither opens the card nor picks it up. -->
<button
  type="button"
  class={{ running }}
  title={running ? 'Pause' : 'Resume'}
  aria-label="{running ? 'Pause' : 'Resume'} the timer at {text}"
  onpointerdown={(e) => e.stopPropagation()}
  onclick={(e) => {
    e.stopPropagation();
    void game.attempt(() => game.runTimer(task.id, !running));
  }}
>
  <span class="icon"><Icon name={running ? 'pause' : 'play'} size={11} /></span>
  {text}
</button>

<style>
  button {
    flex: none;
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    margin: -1px -4px 0 0;
    padding: 0 8px 0 6px;
    border-radius: var(--radius-s);
    background: color-mix(in srgb, var(--well) 78%, transparent);
    box-shadow: inset 0 0 0 1px var(--line);
    color: var(--text-soft);
    font-size: 12.5px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
    transition: color var(--quick), box-shadow var(--quick);
  }

  .running {
    color: var(--status-in-progress);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--status-in-progress) 38%, transparent);
  }

  button:is(:hover, :focus-visible) {
    box-shadow: inset 0 0 0 1px currentColor;
  }

  .icon {
    display: flex;
  }
</style>
