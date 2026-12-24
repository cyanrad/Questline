<script lang="ts">
  import { Provider, type Status } from '../../bindings/questline/core/agent/models.js';
  import { Ideas } from '../../bindings/questline/services/index.js';
  import { game, messageOf, type Ask } from '../game.svelte.js';
  import { clock } from '../ui/clock.js';
  import IconButton from '../ui/IconButton.svelte';

  // Asks the agent for something new. It opens in place: a wish, who to ask, and nothing else.
  let {
    ask,
    label,
    open = $bindable(false),
  }: {
    ask: Pick<Ask, 'kind'> & Partial<Ask>;
    /** What it comes up with. */
    label: string;
    open?: boolean;
  } = $props();

  let wish = $state('');
  let key = $state('');
  let keying = $state(false);
  let error = $state('');
  let providers = $state.raw<Status[]>([]);

  const request = $derived<Ask>({ currency: '' as Ask['currency'], room: '', tagId: 0, again: 0, ...ask, remark: wish });
  const busy = $derived(game.ideas.busy);
  /** Whether it is this very thing that is being worked on. */
  const mine = $derived(!!busy && busy.kind === request.kind && busy.currency === request.currency && busy.room === request.room);
  const trouble = $derived(error || (game.ideas.troubleKind === ask.kind ? game.ideas.trouble : ''));
  const hint = $derived(ask.again ? 'What should change?' : 'Any wishes?');
  const chosen = $derived(providers.find((p) => p.chosen));

  const since = $derived.by(() => {
    const seconds = Math.max(Math.floor((clock.now - game.askedAt) / 1000), 0);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  async function attempt(action: () => Promise<void>): Promise<void> {
    try {
      error = '';
      await action();
    } catch (e) {
      error = messageOf(e);
    }
  }

  function show(): void {
    open = true;
    void attempt(async () => void (providers = (await Ideas.Providers()) ?? []));
  }

  const choose = (provider: Provider) => attempt(async () => void (providers = (await Ideas.Choose(provider)) ?? []));

  const go = () =>
    attempt(async () => {
      await game.ask(request);
      wish = '';
      open = false;
    });

  const saveKey = () =>
    attempt(async () => {
      if (!chosen) return;
      providers = (await Ideas.SaveKey(chosen.provider, key)) ?? [];
      key = '';
      keying = false;
    });

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === 'Enter') void (keying ? saveKey() : go());
    else if (e.key === 'Escape') {
      if (keying) keying = false;
      else open = false;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  const focus = (node: HTMLElement): void => node.focus();
</script>

{#if mine}
  <span class="busy">
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path class="stick" d="M2.4 13.6 8.8 7.2" />
      <path class="star a" d="M11 1.8v3.6M9.2 3.6h3.6" /><path class="star b" d="M13.6 7.6v2.2M12.5 8.7h2.2" /><path class="star c" d="M5 2.4v2M4 3.4h2" />
    </svg>
    <time>{since}</time>
    <IconButton icon="stop" label="Stop" tone="var(--danger)" onclick={() => void game.stopAsking()} />
  </span>
{:else if open}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="form" {onkeydown}>
    <span class="line well">
      {#if keying}
        <input type="password" autocomplete="off" placeholder={chosen?.hasKey ? 'Empty removes the key' : 'API key'} aria-label="API key" bind:value={key} {@attach focus} />
        <IconButton icon="check" label="Keep it in the keychain" onclick={saveKey} />
      {:else}
        <input type="text" maxlength="300" autocomplete="off" placeholder={hint} aria-label={hint} bind:value={wish} {@attach focus} />
        <IconButton icon="wand" label={busy ? 'Still thinking about something else' : label} disabled={!!busy} onclick={go} />
      {/if}
    </span>
    <span class="who">
      {#each providers as p (p.provider)}
        <button type="button" class={{ chosen: p.chosen }} disabled={!p.installed} aria-pressed={p.chosen} title={p.installed ? `Ask ${p.name}` : `${p.name} isn't installed`} onclick={() => choose(p.provider)}>{p.name}</button>
      {/each}
      <IconButton icon="key" label={chosen?.hasKey ? 'Uses your API key' : 'Uses its own login. Click to set an API key'} lit={keying || !!chosen?.hasKey} onclick={() => (keying = !keying)} />
      <span class="end"><IconButton icon="close" label="Close" onclick={() => (open = false)} /></span>
    </span>
    {#if trouble}<p title={trouble}>{trouble}</p>{/if}
  </div>
{:else}
  <span class="closed">
    <IconButton icon="wand" label={busy ? 'Still thinking about something else' : label} onclick={show} />
    {#if trouble}<i class="trouble" title={messageOf(trouble)}></i>{/if}
  </span>
{/if}

<style>
  .busy {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }

  svg {
    width: 34px;
    height: 34px;
    overflow: visible;
    fill: none;
    stroke: var(--pearl);
    stroke-width: 1.3;
    stroke-linecap: round;
  }

  .stick {
    transform-origin: 2.4px 13.6px;
    animation: wave 1.3s ease-in-out infinite;
  }

  .star {
    transform-box: fill-box;
    transform-origin: 50% 50%;
    animation: twinkle 1.3s ease-in-out infinite;
  }

  .b { animation-delay: 0.22s; }
  .c { animation-delay: 0.44s; }

  time {
    color: var(--text-soft);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .form {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 9px;
    width: 100%;
    min-width: 0;
  }

  .line {
    display: flex;
    align-items: center;
    padding-right: 3px;
  }

  .line:focus-within {
    border-color: var(--line-strong);
  }

  input {
    flex: 1;
    min-width: 0;
    padding: 8px 4px 8px 11px;
    border: 0;
    outline: 0;
    background: none;
    color: inherit;
  }

  input::placeholder {
    color: var(--text-faint);
  }

  .who {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .who > button {
    padding: 4px 8px;
    border-radius: var(--radius-s);
    color: var(--text-faint);
    font-size: 13px;
    transition: color var(--quick), background var(--quick);
  }

  .who > button:hover:enabled {
    color: var(--text);
  }

  .who > button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .who > .chosen {
    color: var(--text);
    background: var(--tint);
  }

  .end {
    margin-left: auto;
  }

  p {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    margin: 0;
    color: var(--danger);
    font-size: 12px;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }

  .closed {
    position: relative;
    display: grid;
  }

  .trouble {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--danger);
  }

  @keyframes wave {
    50% { transform: rotate(-9deg); }
  }

  @keyframes twinkle {
    0%, 100% { transform: scale(0.35); opacity: 0.25; }
    50% { transform: scale(1.25); opacity: 1; }
  }
</style>
