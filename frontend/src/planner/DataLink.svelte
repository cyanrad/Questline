<script lang="ts">
  import { untrack } from 'svelte';
  import { messageOf } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import IconButton from '../ui/IconButton.svelte';
  import { LinkStatus, planAgent } from './agent.svelte.js';

  // Where the records of what the user did are. The server tries the address, logs in to it with the user's browser,
  // and remembers it for every device.
  let { connected }: { connected: () => void } = $props();

  let address = $state('');
  let busy = $state(false);
  let error = $state('');
  let root = $state<HTMLElement>();

  const open = $derived(planAgent.connecting);
  const link = $derived(planAgent.link);
  const waiting = $derived(link?.status === LinkStatus.Waiting);
  const ended = $derived(link?.status === LinkStatus.Login);
  /** Whether there is anything to do with the address as it is. */
  const ready = $derived(!busy && (waiting || ended || address.trim() !== link?.address));

  $effect(() => {
    if (open) untrack(() => ([address, error] = [link?.address ?? '', '']));
  });

  async function save(e?: SubmitEvent): Promise<void> {
    e?.preventDefault();
    if (!ready) return;
    [busy, error] = [true, ''];
    try {
      await planAgent.connect(address.trim()).finally(() => (busy = false));
      await planAgent.connected();
      planAgent.connecting = false;
      connected();
    } catch (e) {
      error = messageOf(e);
    }
  }

  const start = (node: HTMLInputElement): void => {
    if (!touch) node.focus();
  };
</script>

<svelte:window onpointerdown={(e) => open && !root?.contains(e.target as Node) && (planAgent.connecting = false)} />

<!-- An older server doesn't know about this. -->
{#if link}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    bind:this={root}
    onkeydown={(e) => {
      if (e.key !== 'Escape' || !open) return;
      e.preventDefault();
      e.stopPropagation();
      planAgent.connecting = false;
    }}
  >
    <IconButton icon="link" label={ended ? 'Log in to your data again' : link.status === LinkStatus.Ready ? 'Your data is connected' : 'Connect your data'} tone={ended ? 'var(--ember)' : undefined} lit={open || link.status !== LinkStatus.None} aria-expanded={open} onclick={() => (planAgent.connecting = !open)} />
    {#if open}
      <form onsubmit={save}>
        <div class="well">
          <input
            type="text" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false"
            placeholder={link.address ? 'Empty disconnects it' : 'Address of your data'} aria-label="Address of your data"
            bind:value={address} oninput={() => (error = '')} {@attach start}
          />
          <IconButton icon="check" type="submit" label={address.trim() || !link.address ? 'Connect (Enter)' : 'Disconnect (Enter)'} lit={ready} disabled={!ready} />
        </div>
        {#if error}
          <p class="error" role="alert">{error}</p>
        {:else if busy}
          <p>Looking for it</p>
        {:else if waiting}
          <p>Waiting for your browser <button type="button" onclick={() => void save()}>Open it again</button></p>
        {:else if ended}
          <p>The login ran out <button type="button" onclick={() => void save()}>Log in</button></p>
        {/if}
      </form>
    {/if}
  </div>
{/if}

<style>
  form {
    position: absolute;
    z-index: 4;
    /* Below the header, which leaves more room than the button. */
    top: calc(100% + 5px);
    right: 8px;
    width: 280px;
    padding: 8px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
  }

  .well {
    display: flex;
    align-items: center;
    padding-right: 4px;
  }

  .well:focus-within {
    border-color: var(--line-strong);
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 8px 4px 8px 11px;
    border: 0;
    outline: 0;
    background: none;
    font-size: 13px;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  p {
    margin: 0;
    padding: 8px 4px 2px;
    color: var(--text-soft);
    font-size: 13px;
    line-height: 1.4;
  }

  p button {
    margin-left: 6px;
    color: var(--ember);
    font-weight: 500;
  }

  p button:hover {
    text-decoration: underline;
  }

  .error {
    color: var(--danger);
  }
</style>
