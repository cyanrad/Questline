<script lang="ts">
  import { formatDuration } from '../lib/duration.js';
  import { DAYS, end, short, weekday, type Block } from './calendar.ts';
  import ClockInput from './ClockInput.svelte';

  // The time of a block: a day, and from when to when.
  let { block, fixed = false, onpick }: {
    block: Block;
    /** The day can't be chosen, because this is about more than one. */
    fixed?: boolean;
    onpick: (slot: Pick<Block, 'day' | 'start' | 'minutes'>) => void;
  } = $props();

  const pick = (change: Partial<Block>) => onpick({ day: block.day, start: block.start, minutes: block.minutes, ...change });
</script>

<div>
  {#if !fixed}
    <label title="Day">
      {DAYS[weekday(block.day)]} {short(block.day)}
      <input
        type="date"
        aria-label="Day"
        value={block.day}
        onclick={(e) => e.currentTarget.showPicker()}
        onchange={(e) => e.currentTarget.value && pick({ day: e.currentTarget.value })}
      />
    </label>
  {/if}
  <!-- Moving the start moves all of it. -->
  <ClockInput label="Start" value={block.start} most={1440 - block.minutes} onpick={(start) => pick({ start })} />
  <i>-</i>
  <ClockInput label="End" value={end(block)} least={block.start + 5} onpick={(to) => pick({ minutes: to - block.start })} />
  <span>{formatDuration(block.minutes)}</span>
</div>

<style>
  div {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    white-space: nowrap;
  }

  label {
    position: relative;
    margin-right: 4px;
    padding: 4px 0;
    font-weight: 500;
  }

  label:hover {
    color: var(--ember);
  }

  label:focus-within {
    border-radius: 3px;
    outline: 1.5px solid var(--line-strong);
    outline-offset: 2px;
  }

  label input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }

  i {
    color: var(--text-faint);
    font-style: normal;
  }

  span {
    margin-left: auto;
    color: var(--text-soft);
    font-size: 12px;
  }
</style>
