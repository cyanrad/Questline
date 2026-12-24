<script lang="ts">
  import { game, messageOf, Status, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import { elapsed, formatClock, parseTimer, timerMinutes } from '../lib/timer.js';
  import { clock } from '../ui/clock.js';
  import ConfirmButton from '../ui/ConfirmButton.svelte';
  import IconButton from '../ui/IconButton.svelte';

  // What is done to the timer happens at once, whether or not the rest of the form is saved.
  let { task, onerror }: { task: Task; onerror: (message: string) => void } = $props();

  const running = $derived(task.runningSince !== null);
  const reading = $derived(elapsed(task, running ? clock.now : 0));
  /** What is being typed, or null while the clock is showing. */
  let typed = $state<string | null>(null);
  let untouched = '';

  async function attempt(action: () => Promise<void>): Promise<void> {
    try {
      onerror('');
      await action();
    } catch (e) {
      onerror(messageOf(e));
    }
  }

  /** Sets the timer to what was typed. Leaving it as it was, or typing nonsense, changes nothing. */
  export async function commit(): Promise<void> {
    const text = typed;
    typed = null;
    if (text === null || text === untouched) return;
    const minutes = parseTimer(text);
    if (minutes !== null) await attempt(() => game.setTimer(task.id, minutes));
  }
</script>

<span class={['well', { running, idle: task.status !== Status.InProgress, invalid: typed !== null && typed.trim() !== '' && parseTimer(typed) === null }]}>
  {#if task.status === Status.InProgress}
    <IconButton
      icon={running ? 'pause' : 'play'}
      label={running ? 'Pause' : 'Resume'}
      tone="var(--status-in-progress)"
      onclick={() => attempt(() => game.runTimer(task.id, !running))}
    />
  {/if}
  <input
    type="text"
    title="Time spent"
    aria-label="Time spent"
    autocomplete="off"
    spellcheck="false"
    value={typed ?? formatClock(reading)}
    onfocus={(e) => {
      typed = untouched = formatDuration(timerMinutes(task, Date.now()));
      const field = e.currentTarget;
      requestAnimationFrame(() => field.select());
    }}
    oninput={(e) => {
      // Typing in here says nothing about the rest of the form.
      e.stopPropagation();
      typed = e.currentTarget.value;
    }}
    onblur={() => void commit()}
    onkeydown={(e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        typed = null;
        e.currentTarget.blur();
      } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        e.currentTarget.blur();
      }
    }}
  />
  <span class="reset"><ConfirmButton icon="reset" label="Reset" sure={reading < 60_000} disabled={reading === 0} confirm={() => void attempt(() => game.setTimer(task.id, 0))} /></span>
</span>

<style>
  .well {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    height: 30px;
    padding: 0 1px;
    transition: border-color var(--quick);
  }

  .well:has(input:focus) {
    border-color: var(--line-strong);
  }

  .invalid,
  .invalid:has(input:focus) {
    border-color: var(--danger);
  }

  input {
    width: 62px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--text-soft);
    font-variant-numeric: tabular-nums;
    text-align: center;
    cursor: text;
  }

  /* Without a button in front of it. */
  .idle {
    padding-left: 7px;
  }

  /* Its question opens over the time it is about, so nothing else in the row has to move. */
  .reset {
    width: 30px;
    height: 28px;
  }

  .reset > :global(.confirm) {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    background: var(--well);
  }

  .reset > :global(.confirm.open) {
    left: 0;
    justify-content: center;
  }

  .running input {
    color: var(--status-in-progress);
  }

  input:focus {
    color: var(--text);
  }
</style>
