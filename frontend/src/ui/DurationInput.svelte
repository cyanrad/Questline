<script lang="ts">
  import { untrack } from 'svelte';
  import { formatDuration, parseDuration } from '../lib/duration.js';
  import Icon from './Icon.svelte';

  let {
    minutes = $bindable(),
    label,
    placeholder = '1h',
    tone = 'var(--text-soft)',
    autofocus = false,
  }: {
    minutes: number | null;
    label: string;
    placeholder?: string;
    tone?: string;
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
    if (!autofocus) return;
    node.focus();
    node.select();
  };
</script>

<label class={['well', { invalid: text.trim() !== '' && !minutes }]} title={label} style:--tone={tone}>
  <Icon name="duration" size={15} />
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
</style>
