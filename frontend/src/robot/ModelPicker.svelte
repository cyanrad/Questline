<script lang="ts">
  import type { Effort, Provider } from '../../bindings/questline/core/agent/models.js';
  import { messageOf } from '../game.svelte.js';
  import IconButton from '../ui/IconButton.svelte';
  import type { Talk } from './talk.svelte.js';

  // Who answers: provider, model and effort, the way Steel has it.
  let { talk, onerror }: { talk: Talk; onerror: (message: string) => void } = $props();

  const TONES: Record<string, string> = {
    claude: '#fb923c', openai: '#34d399', low: '#a1a1aa', medium: '#4ade80', high: '#60a5fa', xhigh: '#c084fc', max: '#fb923c',
  };
  const EFFORTS: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'x High', max: 'Max' };

  type Menu = 'provider' | 'model' | 'effort' | 'key';
  let open = $state<Menu | null>(null);
  let key = $state('');
  let root: HTMLElement;

  const choice = $derived(talk.choice);
  const provider = $derived(talk.providers.find((p) => p.provider === choice?.provider));
  const model = $derived(provider?.models?.find((m) => m.id === choice?.model));

  async function attempt(action: () => Promise<void>): Promise<void> {
    open = null;
    try {
      await action();
    } catch (e) {
      onerror(messageOf(e));
    }
  }

  /** Keeps the effort if the other model knows it too. */
  function pick(provider: Provider, id?: string, effort: Effort = choice!.effort): void {
    const models = talk.providers.find((p) => p.provider === provider)?.models ?? [];
    const next = models.find((m) => m.id === id) ?? models[0];
    const efforts = next.efforts ?? [];
    void attempt(() => talk.choose({ provider, model: next.id, effort: efforts.includes(effort) ? effort : efforts[Math.min(1, efforts.length - 1)] }));
  }

  const toggle = (menu: Menu) => (open = open === menu ? null : menu);
  const focus = (node: HTMLElement): void => node.focus();
</script>

<svelte:window onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = null)} />

{#snippet item(label: string, chosen: boolean, tone: string, act: () => void, off = '')}
  <button type="button" role="option" aria-selected={chosen} class={{ chosen }} style:--tone={tone} disabled={!!off} title={off || undefined} onclick={act}>{label}</button>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="who"
  bind:this={root}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !open) return;
    e.preventDefault();
    e.stopPropagation();
    open = null;
  }}
>
  {#if choice && provider && model}
    <span class="slot">
      <button type="button" class="trigger" style:--tone={TONES[provider.provider]} aria-haspopup="listbox" aria-expanded={open === 'provider'} onclick={() => toggle('provider')}>{provider.name}</button>
      {#if open === 'provider'}
        <div class="menu" role="listbox" aria-label="Provider">
          {#each talk.providers as p (p.provider)}
            {@render item(p.name, p === provider, TONES[p.provider], () => pick(p.provider), p.installed ? '' : `${p.provider === 'claude' ? 'Claude Code' : 'Codex'} isn't installed`)}
          {/each}
        </div>
      {/if}
    </span>
    <i>/</i>
    <span class="slot">
      <button type="button" class="trigger" style:--tone="var(--text-soft)" aria-haspopup="listbox" aria-expanded={open === 'model'} onclick={() => toggle('model')}>{model.name}</button>
      {#if open === 'model'}
        <div class="menu" role="listbox" aria-label="Model">
          {#each provider.models ?? [] as m (m.id)}{@render item(m.name, m === model, 'var(--text)', () => pick(provider.provider, m.id))}{/each}
        </div>
      {/if}
    </span>
    <i>/</i>
    <span class="slot">
      <button type="button" class="trigger" style:--tone={TONES[choice.effort]} aria-haspopup="listbox" aria-expanded={open === 'effort'} onclick={() => toggle('effort')}>{EFFORTS[choice.effort]}</button>
      {#if open === 'effort'}
        <div class="menu" role="listbox" aria-label="Effort">
          {#each model.efforts ?? [] as effort (effort)}{@render item(EFFORTS[effort], effort === choice.effort, TONES[effort], () => pick(provider.provider, model.id, effort))}{/each}
        </div>
      {/if}
    </span>
    <span class="slot">
      <IconButton icon="key" label={provider.hasKey ? 'Uses your API key' : 'Uses its own login. Click to set an API key'} lit={provider.hasKey} onclick={() => toggle('key')} />
      {#if open === 'key'}
        <div class="menu wide">
          <input
            type="password"
            autocomplete="off"
            placeholder={provider.hasKey ? 'Empty removes the key' : `${provider.name} API key`}
            aria-label="API key"
            bind:value={key}
            {@attach focus}
            onkeydown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              void attempt(async () => {
                await talk.saveKey(key);
                key = '';
              });
            }}
          />
        </div>
      {/if}
    </span>
  {/if}
</div>

<style>
  .who {
    display: flex;
    align-items: center;
    gap: 5px;
    user-select: none;
  }

  .slot {
    position: relative;
    display: inline-flex;
  }

  i {
    color: var(--text-faint);
    font-size: 11px;
    font-style: normal;
    opacity: 0.6;
  }

  .trigger {
    padding: 3px;
    color: var(--tone);
    font-size: 12.5px;
    font-weight: 500;
    opacity: 0.8;
    transition: opacity var(--quick);
  }

  .trigger:is(:hover, :focus-visible, [aria-expanded='true']) {
    opacity: 1;
  }

  .menu {
    position: absolute;
    z-index: 6;
    left: -8px;
    bottom: calc(100% + 7px);
    display: flex;
    flex-direction: column;
    min-width: 116px;
    padding: 5px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-m);
    background: var(--plate);
    box-shadow: var(--shadow-lifted);
    animation: open 140ms cubic-bezier(0.2, 0.9, 0.3, 1);
  }

  .menu button {
    padding: 5px 9px;
    border-radius: var(--radius-s);
    color: var(--text-soft);
    font-size: 13px;
    text-align: left;
    white-space: nowrap;
    transition: color var(--quick), background var(--quick);
  }

  .menu button:is(:hover, :focus-visible):enabled {
    background: var(--tint);
    color: var(--tone);
  }

  .menu button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .menu .chosen {
    color: var(--tone);
  }

  .wide {
    width: 230px;
  }

  input {
    padding: 6px 9px;
    border: 0;
    outline: 0;
    background: none;
  }

  @keyframes open {
    from { opacity: 0; transform: translateY(4px); }
  }
</style>
