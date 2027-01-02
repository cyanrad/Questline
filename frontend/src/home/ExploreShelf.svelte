<script lang="ts">
  import { untrack } from 'svelte';
  import { PursuitKind, type Pursuit } from '../../bindings/questline/core/home/models.js';
  import { game, type Vertical } from '../game.svelte.js';
  import VerticalPicker from '../projects/VerticalPicker.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { label } from './label.svelte.js';
  import Tile from './Tile.svelte';

  let {
    pursuits,
    price,
    was,
    start,
  }: { pursuits: Pursuit[]; price: number; was: number; start: (kind: PursuitKind, name: string, vertical: Vertical, tile: HTMLElement) => Promise<boolean> } = $props();

  let kind = $state(PursuitKind.Hobby);
  let name = $state('');
  let vertical = $state(untrack(() => game.likelyVertical));

  const KINDS = [
    { kind: PursuitKind.Hobby, icon: 'hobby' as const, label: 'Hobby', tone: 'var(--status-done)' },
    { kind: PursuitKind.SideProject, icon: 'project' as const, label: 'Side project', tone: 'var(--status-in-progress)' },
  ];
  const chosen = $derived(KINDS.find((k) => k.kind === kind)!);
  const since = (p: Pursuit) => new Date(p.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

  async function begin(tile: HTMLElement): Promise<void> {
    if (await start(kind, name, vertical, tile)) name = '';
  }

  const focus = (node: HTMLElement): void => node.focus();
</script>

<div class="new">
  <span class="kinds">
    {#each KINDS as k (k.kind)}
      <IconButton icon={k.icon} label={k.label} lit={kind === k.kind} tone={k.tone} onclick={() => (kind = k.kind)} />
    {/each}
  </span>
  <input
    class="well"
    type="text"
    maxlength="40"
    autocomplete="off"
    placeholder="A new {chosen.label.toLowerCase()}"
    aria-label="A new {chosen.label.toLowerCase()}"
    bind:value={name}
    {@attach focus}
  />
  {#if kind === PursuitKind.SideProject}
    <VerticalPicker value={vertical} onpick={(v) => (vertical = v)} />
  {/if}
</div>
<Tile name="Start it" hint="Hold to start" {price} {was} ready={name.trim() !== ''} dim={name.trim() === ''} tone={chosen.tone} act={(tile) => void begin(tile)}>
  <span class="picture" style:color={chosen.tone}><Icon name={chosen.icon} size={36} /></span>
</Tile>
{#each [...pursuits].reverse() as p (p.id)}
  <span class="started well" {@attach label.on(() => ({ text: p.name, note: since(p) }))}>
    <Icon name={p.kind === PursuitKind.Hobby ? 'hobby' : 'project'} size={26} />
  </span>
{/each}

<style>
  .new {
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    width: 236px;
    margin-right: 4px;
  }

  .kinds {
    display: flex;
    gap: 4px;
  }

  input {
    width: 100%;
    padding: 10px 12px;
    outline: 0;
  }

  input:focus {
    border-color: var(--line-strong);
  }

  input::placeholder {
    color: var(--text-faint);
  }

  .picture {
    display: grid;
    place-items: center;
    width: 82px;
    height: 84px;
  }

  .started {
    flex: none;
    display: grid;
    place-items: center;
    width: 64px;
    color: var(--text-soft);
  }
</style>
