<script lang="ts">
  import { messageOf } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import IconButton from '../ui/IconButton.svelte';
  import { planAgent } from './agent.svelte.js';

  // Where the records of what the user did are. The server tries the address and remembers it for every device.
  let { connected }: { connected: () => void } = $props();

  let address = $state('');
  let busy = $state(false);
  let error = $state('');
  let root = $state<HTMLElement>();

  const open = $derived(planAgent.connecting);
  const changed = $derived(address.trim() !== planAgent.data);

  $effect(() => {
    if (open) [address, error] = [planAgent.data ?? '', ''];
  });

  async function save(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (busy || !changed) return;
    [busy, error] = [true, ''];
    try {
      await planAgent.connect(address.trim());
      planAgent.connecting = false;
      connected();
    } catch (e) {
      error = messageOf(e);
    } finally {
      busy = false;
    }
  }

  const start = (node: HTMLInputElement): void => {
    if (!touch) node.focus();
  };
</script>

<svelte:window onpointerdown={(e) => open && !root?.contains(e.target as Node) && (planAgent.connecting = false)} />

<!-- An older server doesn't know about this. -->
{#if planAgent.data !== null}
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
    <IconButton icon="link" label={planAgent.data ? 'Your data is connected' : 'Connect your data'} lit={open || !!planAgent.data} aria-expanded={open} onclick={() => (planAgent.connecting = !open)} />
    {#if open}
      <form onsubmit={save}>
        <div class="well">
          <input
            type="text" inputmode="url" autocapitalize="none" autocomplete="off" spellcheck="false"
            placeholder={planAgent.data ? 'Empty disconnects it' : 'Address of your data'} aria-label="Address of your data"
            bind:value={address} oninput={() => (error = '')} {@attach start}
          />
          <IconButton icon="check" type="submit" label={address.trim() || !planAgent.data ? 'Connect (Enter)' : 'Disconnect (Enter)'} lit={changed && !busy} disabled={busy || !changed} />
        </div>
        {#if error}<p class="error" role="alert">{error}</p>{:else if busy}<p>Looking for it</p>{/if}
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

  .error {
    color: var(--danger);
  }
</style>
