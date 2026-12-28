<script lang="ts">
  import { clamp, parseClock, STEP, time } from './calendar.ts';

  let { value, label, least = 0, most = 1440, onpick }: {
    value: number; label: string; least?: number; most?: number; onpick: (minutes: number) => void;
  } = $props();

  function pick(node: HTMLInputElement, next: number | null): void {
    const minutes = next === null ? value : clamp(next, least, most);
    node.value = time(minutes);
    if (minutes !== value) onpick(minutes);
  }
</script>

<input
  class="well"
  type="text"
  inputmode="numeric"
  autocomplete="off"
  spellcheck="false"
  title={label}
  aria-label={label}
  value={time(value)}
  onfocus={(e) => e.currentTarget.select()}
  onchange={(e) => pick(e.currentTarget, parseClock(e.currentTarget.value))}
  onkeydown={(e) => {
    if (e.key === 'Enter') e.currentTarget.blur();
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    pick(e.currentTarget, (parseClock(e.currentTarget.value) ?? value) + (e.key === 'ArrowUp' ? STEP : -STEP));
  }}
/>

<style>
  input {
    width: 56px;
    height: 28px;
    padding: 0;
    text-align: center;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }

  input:focus {
    outline: 0;
    border-color: var(--line-strong);
  }
</style>
