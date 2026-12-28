<script lang="ts">
  import type { Snippet } from 'svelte';
  import { messageOf } from '../game.svelte.js';
  import { isShortcut } from '../lib/keys.js';
  import { touch } from '../lib/phone.js';
  import ConfirmButton from './ConfirmButton.svelte';
  import Dialog from './Dialog.svelte';
  import IconButton from './IconButton.svelte';
  import type { IconName } from './icons.js';

  let {
    label,
    title = $bindable(),
    error = $bindable(),
    dirty,
    save,
    schedule,
    duplicate,
    remove,
    askRemove,
    saveIcon = 'check',
    saveLabel = 'Save',
    placeholder = 'Title',
    onclose,
    children,
  }: {
    label: string;
    title: string;
    error: string;
    /** Whether closing now would lose something. */
    dirty: boolean;
    save: () => Promise<void>;
    schedule?: () => Promise<void>;
    /** Leave out for what can't be copied. */
    duplicate?: () => Promise<void>;
    /** Leave out for something that doesn't exist yet. */
    remove?: () => Promise<void>;
    /** Takes over from the second click when deleting needs more than a yes. */
    askRemove?: () => void;
    saveIcon?: IconName;
    saveLabel?: string;
    placeholder?: string;
    onclose: () => void;
    children: Snippet;
  } = $props();

  let busy = $state(false);
  /** Set by a first attempt to close with unsaved changes. A second attempt discards them. */
  let discarding = $state(false);

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await action();
      onclose();
    } catch (e) {
      error = messageOf(e);
      busy = false;
    }
  }

  function close(): void {
    if (busy) return;
    if (dirty && !discarding) discarding = true;
    else onclose();
  }

  // Capture phase, so the markdown editor never sees it.
  function onkeydowncapture(e: KeyboardEvent): void {
    if (!isShortcut(e, 'Enter')) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) void run(save);
  }

  // On a phone the keyboard would cover what somebody only wants to look at.
  const focus = (node: HTMLElement): void => {
    if (!touch || !title) node.focus();
  };
</script>

<svelte:window {onkeydowncapture} />

<Dialog {label} width="660px" onclose={close}>
  <!-- Any further work means the user didn't want to discard after all. -->
  <form
    class={{ discarding }}
    oninput={() => (discarding = false)}
    onsubmit={(e) => {
      e.preventDefault();
      void run(save);
    }}
  >
    <div class="head">
      <input
        class="title"
        type="text"
        {placeholder}
        aria-label={placeholder}
        autocomplete="off"
        bind:value={title}
        {@attach focus}
        onkeydown={(e) => {
          // A plain Enter in a one-line field shouldn't save a half-filled form.
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.preventDefault();
        }}
      />
      {#if schedule}
        <IconButton icon="planner" label={dirty ? 'Save and schedule' : 'Schedule a session'} disabled={busy} onclick={() => void run(schedule)} />
      {/if}
      {#if duplicate}
        <IconButton icon="copy" label="Duplicate" disabled={busy} onclick={() => void run(duplicate)} />
      {/if}
      {#if remove}
        <ConfirmButton icon="trash" openIcon="trashOpen" label="Delete" disabled={busy} sure={!!askRemove} confirm={() => (askRemove ? askRemove() : void run(remove))} />
      {/if}
      <IconButton icon={saveIcon} label="{saveLabel} (Ctrl+Enter)" type="submit" tone="var(--status-done)" disabled={busy} />
    </div>
    {@render children()}
    {#if error}<p role="alert">{error}</p>{/if}
  </form>
</Dialog>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-height: calc(100vh - 64px);
    padding: 18px 20px 20px;
    border-radius: var(--radius-xl);
    transition: box-shadow var(--quick);
  }

  .discarding {
    box-shadow: 0 0 0 1.5px var(--ember), 0 0 26px color-mix(in srgb, var(--ember) 30%, transparent);
  }

  .head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .title {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font-size: 21px;
    font-family: var(--font-title);
    font-stretch: var(--title-stretch);
    font-weight: var(--title-weight);
    letter-spacing: -0.01em;
  }

  .title::placeholder {
    color: var(--text-faint);
  }

  form :global {
    .row {
      flex: none;
      display: flex;
      align-items: center;
      gap: 18px;
    }

    .description {
      flex: 1 1 210px;
      min-height: 110px;
      display: grid;
    }
  }

  p {
    margin: 0;
    color: var(--danger);
    font-size: 13px;
  }

  @media (max-width: 640px) {
    form {
      max-height: calc(100dvh - var(--cover-top) - var(--cover-bottom) - 12px);
      padding: 12px 16px 18px;
      overflow-y: auto;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
    }

    .head {
      gap: 0;
      margin-right: -8px;
    }

    form :global(.row) {
      flex-wrap: wrap;
      gap: 14px 18px;
    }
  }
</style>
