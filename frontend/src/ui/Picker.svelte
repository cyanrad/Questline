<script lang="ts" generics="T extends { id: number }">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons.js';

  let {
    options,
    labelOf,
    icon,
    label,
    selected = null,
    onpick,
    oncreate,
  }: {
    options: T[];
    labelOf: (option: T) => string;
    icon: IconName;
    label: string;
    /** Shown while the list is closed. Leave null to clear the field after each pick. */
    selected?: T | null;
    onpick: (option: T) => void;
    /** Allows a name that isn't in the list yet. */
    oncreate?: (name: string) => Promise<void>;
  } = $props();

  let open = $state(false);
  let query = $state('');
  let active = $state(0);
  let input: HTMLInputElement;
  const listId = $props.id();

  const typed = $derived(query.trim());
  const matches = $derived(options.filter((o) => labelOf(o).toLowerCase().includes(typed.toLowerCase())));
  const canCreate = $derived(
    !!oncreate && typed !== '' && !options.some((o) => labelOf(o).toLowerCase() === typed.toLowerCase()),
  );
  const count = $derived(matches.length + (canCreate ? 1 : 0));

  function show(): void {
    if (open) return;
    query = '';
    active = Math.max(options.findIndex((o) => o.id === selected?.id), 0);
    open = true;
  }

  function close(): void {
    open = false;
    query = '';
  }

  async function choose(index: number): Promise<void> {
    if (index >= count) return;
    const name = typed;
    const option = matches[index];
    close();
    if (option) onpick(option);
    else await oncreate!(name);
  }

  /** Accepts whatever is highlighted if the user typed something and never confirmed it. */
  export async function commit(): Promise<void> {
    if (open && typed !== '') await choose(active);
  }

  export function focus(): void {
    input.focus();
  }

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      show();
      if (count) active = (active + (e.key === 'ArrowDown' ? 1 : count - 1)) % count;
    } else if (e.key === 'Enter' && open && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      void choose(active);
    } else if (e.key === 'Escape' && open) {
      // Close only the list, not the popup around it.
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }

  $effect(() => {
    void query;
    untrack(() => {
      if (typed) active = 0;
    });
  });
</script>

<div class="picker" title={label}>
  <span class={['field', { open }]}>
    <Icon name={icon} />
    <input
      bind:this={input}
      type="text"
      role="combobox"
      aria-label={label}
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && count ? `${listId}-${active}` : undefined}
      autocomplete="off"
      spellcheck="false"
      placeholder={selected ? labelOf(selected) : label}
      value={open ? query : selected ? labelOf(selected) : ''}
      oninput={(e) => {
        const { value } = e.currentTarget;
        show();
        query = value;
      }}
      onfocus={show}
      onclick={show}
      onblur={close}
      {onkeydown}
    />
  </span>
  {#if open && count > 0}
    <ul id={listId} role="listbox" aria-label={label}>
      {#each matches as option, i (option.id)}
        <!-- Pointerdown keeps focus in the field, so blur doesn't close the list before the pick. -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id="{listId}-{i}"
          role="option"
          aria-selected={i === active}
          onpointerdown={(e) => e.preventDefault()}
          onpointermove={() => (active = i)}
          onclick={() => choose(i)}
        >
          {labelOf(option)}
        </li>
      {/each}
      {#if canCreate}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id="{listId}-{matches.length}"
          role="option"
          aria-selected={active === matches.length}
          aria-label="Create {typed}"
          onpointerdown={(e) => e.preventDefault()}
          onpointermove={() => (active = matches.length)}
          onclick={() => choose(matches.length)}
        >
          <Icon name="add" size={12} />{typed}
        </li>
      {/if}
    </ul>
  {/if}
</div>

<style>
  .picker {
    position: relative;
    min-width: 0;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    color: var(--text-faint);
    transition: color var(--quick);
  }

  .field:is(:hover, .open) {
    color: var(--text);
  }

  input {
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--text-soft);
    text-overflow: ellipsis;
  }

  .open input {
    color: var(--text);
  }

  input::placeholder {
    color: var(--text-faint);
  }

  ul {
    position: absolute;
    z-index: 5;
    top: calc(100% + 4px);
    left: -8px;
    min-width: 200px;
    max-width: 320px;
    max-height: 232px;
    overflow-y: auto;
    margin: 0;
    padding: 5px;
    list-style: none;
    background: var(--plate);
    border-radius: var(--radius-m);
    box-shadow: var(--shadow-lifted);
  }

  li {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 9px;
    border-radius: var(--radius-s);
    color: var(--text-soft);
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  li[aria-selected='true'] {
    background: var(--tint);
    color: var(--text);
  }
</style>
