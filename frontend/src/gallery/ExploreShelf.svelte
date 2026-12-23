<script lang="ts">
  import { PursuitKind, type Pursuit } from '../../bindings/questline/core/gallery/models.js';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import Tile from './Tile.svelte';

  let {
    pursuits,
    price,
    start,
    end,
  }: {
    pursuits: Pursuit[];
    price: number;
    start: (kind: PursuitKind, name: string, tile: HTMLElement) => Promise<boolean>;
    end: (p: Pursuit) => void;
  } = $props();

  let kind = $state(PursuitKind.Hobby);
  let name = $state('');

  const DAY = 86_400_000;
  // The ones still going on come first.
  const sorted = $derived(pursuits.toSorted((a, b) => Number(a.endedAt !== null) - Number(b.endedAt !== null) || b.id - a.id));

  function note(p: Pursuit): string {
    if (p.endedAt !== null) return 'over';
    const left = p.endsFrom - Date.now();
    const days = Math.max(Math.floor((Date.now() - p.startedAt) / DAY), 0);
    if (left <= 0) return `day ${days + 1}, hold to end`;
    return `day ${days + 1}, at least ${Math.ceil(left / DAY)} to go`;
  }

  async function begin(tile: HTMLElement): Promise<void> {
    if (await start(kind, name, tile)) name = '';
  }

  const focus = (node: HTMLElement): void => node.focus();
</script>

<div class="new">
  <span class="kinds">
    <IconButton icon="hobby" label="Hobby" lit={kind === PursuitKind.Hobby} tone="var(--status-done)" onclick={() => (kind = PursuitKind.Hobby)} />
    <IconButton
      icon="project"
      label="Side project"
      lit={kind === PursuitKind.SideProject}
      tone="var(--status-in-progress)"
      onclick={() => (kind = PursuitKind.SideProject)}
    />
  </span>
  <input
    class="well"
    type="text"
    maxlength="40"
    autocomplete="off"
    placeholder={kind === PursuitKind.Hobby ? 'A new hobby' : 'A new side project'}
    aria-label={kind === PursuitKind.Hobby ? 'A new hobby' : 'A new side project'}
    bind:value={name}
    {@attach focus}
  />
</div>
<Tile name="Start it" hint="Hold to start" {price} ready={name.trim() !== ''} dim={name.trim() === ''} tone="var(--ember)" act={(tile) => void begin(tile)}>
  <span class="lantern lit"><Icon name="flame" size={34} /></span>
</Tile>
{#each sorted as p (p.id)}
  <Tile
    name={p.name}
    note={note(p)}
    hint="Hold to end"
    hold
    ready={p.endedAt === null && Date.now() >= p.endsFrom}
    dim={p.endedAt !== null}
    tone="var(--ember)"
    act={() => end(p)}
  >
    <span class={['lantern', { lit: p.endedAt === null }]}>
      <Icon name={p.kind === PursuitKind.Hobby ? 'hobby' : 'project'} size={26} />
    </span>
  </Tile>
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

  .lantern {
    display: grid;
    place-items: center;
    width: 82px;
    height: 88px;
    color: var(--groove);
  }

  .lit {
    color: #ffc370;
    background: radial-gradient(closest-side, #ff9a2e4d, transparent);
  }
</style>
