<script lang="ts">
  import { messageOf } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import IconButton from '../ui/IconButton.svelte';
  import { Status, connection } from './connection.svelte.js';

  // The addresses of the server with the preferred one first, how the one in use is doing, and its login.
  let address = $state('');
  let busy = $state<'connect' | 'login' | 'update' | ''>('');
  let error = $state('');

  const link = $derived(connection.state);
  const list = $derived(link.servers ?? []);
  const typed = $derived(address.trim() !== '');
  const TONES: Record<string, string> = {
    [Status.Online]: 'var(--status-done)', [Status.Offline]: 'var(--status-blocked)', [Status.Refused]: 'var(--status-blocked)', [Status.Login]: 'var(--ember)', [Status.Connecting]: 'var(--status-todo)',
  };
  const said = $derived(
    { [Status.Online]: 'Connected', [Status.Connecting]: 'Connecting', [Status.Login]: 'Cloudflare wants to know who you are' }[link.status as string] ?? messageOf(link.message),
  );

  // An address typed without http or https is in use as either.
  const used = (server: string): boolean => link.server === server || link.server.endsWith(`://${server}`);

  async function run(what: typeof busy, action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = what;
    error = '';
    try {
      await action();
      if (what === 'connect') address = '';
    } catch (e) {
      error = messageOf(e);
    }
    busy = '';
  }

  const connect = (): void => {
    if (typed) void run('connect', () => connection.add(address.trim()));
    else void connection.retry();
  };
  const focus = (node: HTMLElement): void => {
    if (!touch) node.focus();
  };
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    connect();
  }}
>
  {#if list.length}
    <ul>
      {#each list as server, i (server)}
        <li class={{ used: used(server) }}>
          <i style:--tone={used(server) ? TONES[link.status] : 'var(--line-strong)'}></i>
          <span title={server}>{server}</span>
          {#if i > 0}<IconButton icon="up" label="Prefer this one" disabled={!!busy} onclick={() => void run('connect', () => connection.raise(server))} />{/if}
          <IconButton icon="close" label="Remove" tone="var(--danger)" disabled={!!busy} onclick={() => void run('connect', () => connection.remove(server))} />
        </li>
      {/each}
    </ul>
  {/if}
  <div class="well">
    <input type="text" inputmode="url" autocapitalize="none" placeholder={list.length ? 'Another address' : 'Address of the server'} aria-label="Address of the server" autocomplete="off" spellcheck="false" bind:value={address} {@attach focus} />
    <IconButton icon={typed || !list.length ? 'right' : 'reset'} type="submit" label={typed || !list.length ? 'Add' : 'Try again'} lit={typed} disabled={!!busy || (!typed && !list.length)} />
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
  {#if link.update}
    <button type="button" class="update" disabled={!!busy || connection.updating} onclick={() => void run('update', connection.update)}>Update to {link.update}</button>
  {/if}
  {#if link.version}<small>Version {link.version}</small>{/if}
</form>

<style>
  form {
    display: grid;
    gap: 13px;
  }

  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 2px 5px 2px 11px;
    color: var(--text-faint);
  }

  li.used {
    color: var(--text);
  }

  li span {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .login,
  .update {
    justify-self: start;
    padding: 9px 16px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-m);
    background: var(--plate);
    font-weight: 500;
    transition: border-color var(--quick);
  }

  .login:hover:enabled,
  .update:hover:enabled {
    border-color: var(--led);
  }

  .login:disabled,
  .update:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .logout {
    justify-self: start;
    color: var(--text-faint);
    font-size: 13px;
  }

  small {
    color: var(--text-faint);
    font-size: 12.5px;
  }

  .logout:hover {
    color: var(--text);
  }

  @keyframes wait {
    50% { opacity: 0.25; }
  }
</style>
