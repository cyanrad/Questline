<script lang="ts">
  import { untrack } from 'svelte';
  import { messageOf } from '../game.svelte.js';
  import IconButton from '../ui/IconButton.svelte';
  import { Status, connection } from './connection.svelte.js';

  // The address of the server, how it is doing, and the login if there is one.
  let { onconnected }: { onconnected?: () => void } = $props();

  let address = $state(untrack(() => connection.state.server));
  let busy = $state<'connect' | 'login' | ''>('');
  let error = $state('');

  const link = $derived(connection.state);
  const changed = $derived(address.trim() !== '' && address.trim() !== link.server);
  const TONES: Record<string, string> = {
    [Status.Online]: 'var(--status-done)', [Status.Offline]: 'var(--status-blocked)', [Status.Refused]: 'var(--status-blocked)', [Status.Login]: 'var(--ember)', [Status.Connecting]: 'var(--status-todo)',
  };
  const said = $derived(
    { [Status.Online]: 'Connected', [Status.Connecting]: 'Connecting', [Status.Login]: 'Cloudflare wants to know who you are' }[link.status as string] ?? messageOf(link.message),
  );

  async function run(what: 'connect' | 'login', action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = what;
    error = '';
    try {
      await action();
      if (what === 'connect') address = connection.state.server || address;
      onconnected?.();
    } catch (e) {
      error = messageOf(e);
    }
    busy = '';
  }

  const connect = (): void => {
    if (changed) void run('connect', () => connection.connect(address.trim()));
    else void connection.retry();
  };
  const focus = (node: HTMLElement): void => node.focus();
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    connect();
  }}
>
  <div class="well">
    <input type="text" placeholder="Address of the server" aria-label="Address of the server" autocomplete="off" spellcheck="false" bind:value={address} {@attach focus} />
    <IconButton icon={changed || !link.server ? 'right' : 'reset'} type="submit" label={changed || !link.server ? 'Connect' : 'Try again'} lit={changed} disabled={!!busy || address.trim() === ''} />
  </div>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {:else if link.status !== Status.None || busy}
    <p class={{ waiting: busy || link.status === Status.Connecting }}><i style:--tone={TONES[link.status]}></i>{busy === 'connect' ? 'Looking for it' : busy === 'login' ? 'Waiting for your browser' : said}</p>
  {/if}
  {#if link.status === Status.Login}
    <button type="button" class="login" disabled={!!busy} onclick={() => void run('login', connection.login)}>Log in with Cloudflare</button>
  {:else if link.loggedIn}
    <button type="button" class="logout" onclick={() => void run('login', connection.logout)}>Log out of Cloudflare</button>
  {/if}
</form>

<style>
  form {
    display: grid;
    gap: 13px;
  }

  .well {
    display: flex;
    align-items: center;
    padding-right: 5px;
  }

  .well:focus-within {
    border-color: var(--line-strong);
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 11px 4px 11px 14px;
    border: 0;
    outline: 0;
    background: none;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  p {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 20px;
    margin: 0;
    color: var(--text-soft);
    font-size: 13.5px;
  }

  i {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--tone);
    box-shadow: 0 0 6px color-mix(in srgb, var(--tone) 60%, transparent);
  }

  .waiting i {
    animation: wait 1.1s ease-in-out infinite;
  }

  .error {
    color: var(--danger);
  }

  .login {
    justify-self: start;
    padding: 9px 16px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--plate);
    font-weight: 500;
    transition: border-color var(--quick);
  }

  .login:hover:enabled {
    border-color: var(--led);
  }

  .login:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .logout {
    justify-self: start;
    color: var(--text-faint);
    font-size: 13px;
  }

  .logout:hover {
    color: var(--text);
  }

  @keyframes wait {
    50% { opacity: 0.25; }
  }
</style>
