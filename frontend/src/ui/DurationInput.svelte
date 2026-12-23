<script lang="ts">
  import { untrack } from 'svelte';
  import { formatDuration, parseDuration } from '../lib/duration.js';
  import Icon from './Icon.svelte';

  let {
    minutes = $bindable(),
    label,
    placeholder = '1h',
    tone = 'var(--text-soft)',
    large = false,
    autofocus = false,
  }: {
    minutes: number | null;
    label: string;
    placeholder?: string;
    tone?: string;
    large?: boolean;
    autofocus?: boolean;
  } = $props();

  let text = $state(untrack(() => (minutes ? formatDuration(minutes) : '')));

  // Rewrite the text only when the value changed somewhere other than this field.
  $effect(() => {
    const m = minutes;
    if (m && m !== parseDuration(untrack(() => text))) text = formatDuration(m);
  });

  function step(by: number): void {
    const from = minutes ?? 0;
    const next = by > 0 ? (Math.floor(from / 5) + 1) * 5 : (Math.ceil(from / 5) - 1) * 5;
    minutes = Math.max(next, 5);
    text = formatDuration(minutes);
  }

  const focus = (node: HTMLInputElement): void => {
    if (autofocus) node.select();
  };
</script>

<label class={['well', { large, invalid: text.trim() !== '' && !minutes }]} title={label} style:--tone={tone}>
  <Icon name="duration" size={large ? 20 : 15} />
  <input
    type="text"
    {placeholder}
    aria-label={label}
    autocomplete="off"
    spellcheck="false"
    bind:value={text}
    {@attach focus}
    oninput={() => (minutes = parseDuration(text))}
    onblur={() => minutes !== null && (text = formatDuration(minutes))}
    onkeydown={(e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      step(e.key === 'ArrowUp' ? 1 : -1);
    }}
  />
</label>

<style>
  label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 30px;
    padding: 0 9px;
    color: var(--tone);
    transition: border-color var(--quick);
  }

  label:focus-within {
    border-color: var(--line-strong);
  }

  .invalid {
    border-color: var(--danger);
  }

  input {
    width: 58px;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  .large {
    height: 56px;
    padding: 0 16px;
    gap: 12px;
    border-radius: var(--radius-m);
  }

  .large input {
    width: 116px;
    font-size: 24px;
    font-weight: 500;
  }
</style>
