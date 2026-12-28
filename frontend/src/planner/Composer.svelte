<script lang="ts">
  import { game, messageOf, Status, type Project, type Task } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import { toneOf } from '../projects/verticals.js';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import { KINDS, named, upcoming, type Block } from './calendar.ts';
  import When from './When.svelte';

  // Asks what some time is for. A task that exists, one that is made up on the spot, or anything else.
  let { draft, habit, today, now, move, pick, create, plain }: {
    draft: Block;
    /** It will repeat, so tasks are out of the question. */
    habit: boolean;
    today: string; now: number;
    move: (slot: Pick<Block, 'day' | 'start' | 'minutes'>) => void;
    pick: (task: Task) => Promise<void>;
    create: (title: string, project: Project | string) => Promise<void>;
    plain: (kind: string, title: string) => Promise<void>;
  } = $props();

  const MOST = 5;
  let text = $state('');
  let active = $state(0);
  let busy = $state(false);
  let error = $state('');

  const projects = $derived(new Map(game.projects.map((p) => [p.id, p])));
  const words = $derived(text.toLowerCase().split(/[\s-]+/).filter(Boolean));
  const matches = $derived.by(() => {
    if (habit) return [];
    const onShow = new Set(game.shownProjects.map((p) => p.id));
    // What has no time yet comes first, and then what is worth the most.
    const waiting = (t: Task) => {
      const plan = upcoming(game.plans.get(t.id), today, now);
      return !plan || plan.missed ? 0 : 1;
    };
    return game.tasks
      .filter((t) => t.status !== Status.Done && onShow.has(t.projectId))
      .filter((t) => {
        const all = `${t.title} ${projects.get(t.projectId)?.title}`.toLowerCase();
        return words.every((w) => all.includes(w));
      })
      .sort((a, b) => waiting(a) - waiting(b) || b.coins - a.coins)
      .slice(0, MOST);
  });

  interface Option { key: string; title: string; project: Project | null; name: string; coins?: number; run: () => Promise<void> }

  const options = $derived.by<Option[]>(() => {
    const list: Option[] = matches.map((t) => {
      const project = projects.get(t.projectId) ?? null;
      return { key: `t${t.id}`, title: t.title, project, name: project?.title ?? '', coins: t.coins, run: () => pick(t) };
    });
    if (habit || !text.trim()) return list;
    const { project, prefix, title } = named(text, game.projects);
    // Most likely it belongs with the task before it.
    const latest = game.tasks.reduce<Task | null>((a, b) => (a && a.createdAt >= b.createdAt ? a : b), null);
    const home = project ?? projects.get(latest?.projectId ?? 0) ?? game.shownProjects[0] ?? game.projects[0];
    const whole = project ? title : text.trim();
    if (home) list.push({ key: 'new', title: whole, project: home, name: home.title, run: () => create(whole, home) });
    if (prefix && !project) list.push({ key: 'both', title, project: null, name: prefix, run: () => create(title, prefix) });
    return list;
  });

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await action();
    } catch (e) {
      error = messageOf(e);
      busy = false;
    }
  }

  function onkeydown(e: KeyboardEvent): void {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (options[active]) void run(options[active].run);
      else if (habit && text.trim()) void run(() => plain('life', text.trim()));
    }
  }

  const focus = (node: HTMLElement): void => {
    if (!touch) node.focus({ preventScroll: true });
  };
</script>

<input
  class="what"
  type="text"
  placeholder={habit ? 'Name the habit' : 'What is this time for?'}
  aria-label={habit ? 'Name the habit' : 'What is this time for?'}
  autocomplete="off"
  bind:value={text}
  oninput={() => (active = 0)}
  {onkeydown}
  {@attach focus}
/>
{#if options.length}
  <ul>
    {#each options as o, i (o.key)}
      <li>
        <button type="button" class={{ active: i === active }} disabled={busy} onpointermove={() => (active = i)} onclick={() => void run(o.run)} tabindex="-1">
          <i style:--tone={toneOf(o.project?.vertical ?? '')}></i>
          <span class="title">{o.title}</span>
          {#if o.coins !== undefined}
            <span class="coins"><Currency kind="coin" size={9} />{o.coins}</span>
          {:else}
            <span class="fresh"><Icon name="add" size={11} /></span>
          {/if}
          <span class="project">{o.name}</span>
        </button>
      </li>
    {/each}
  </ul>
{/if}
<div class="kinds">
  {#each Object.entries(KINDS) as [kind, tone] (kind)}
    <button type="button" style:--tone={tone} disabled={busy || (habit && !text.trim())} onclick={() => void run(() => plain(kind, text.trim()))}>{kind}</button>
  {/each}
</div>
<When block={draft} onpick={move} />
{#if error}<p role="alert">{error}</p>{/if}

<style>
  .what {
    width: 100%;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font: var(--title-weight) 17px var(--font-title);
    font-stretch: var(--title-stretch);
  }

  .what::placeholder {
    color: var(--text-faint);
  }

  ul {
    margin: -4px -7px;
    padding: 0;
    list-style: none;
  }

  li button {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 9px;
    width: 100%;
    padding: 5px 7px;
    border-radius: var(--radius-s);
    text-align: left;
    font-size: 13px;
    line-height: 1.35;
  }

  .active {
    background: var(--tint);
  }

  li i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--tone);
  }

  .title,
  .project {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .project {
    grid-column: 2 / -1;
    color: var(--text-faint);
    font-size: 11.5px;
  }

  .coins {
    display: flex;
    align-items: center;
    gap: 4px;
    color: var(--coin);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .fresh {
    display: flex;
    color: var(--status-done);
  }

  .kinds {
    display: grid;
    grid-template-columns: repeat(6, auto);
    justify-content: space-between;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }

  .kinds button {
    padding: 3px 5px;
    border-radius: 5px;
    color: color-mix(in srgb, var(--tone) 60%, var(--text-soft));
    font-size: 12px;
    font-weight: 500;
    text-transform: capitalize;
  }

  .kinds button:hover:enabled {
    background: color-mix(in srgb, var(--tone) 18%, transparent);
    color: var(--text);
  }

  .kinds button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  p {
    margin: 0;
    color: var(--danger);
    font-size: 12px;
  }

  @media (hover: none) {
    .kinds button {
      padding: 9px 6px;
      font-size: 13px;
    }
  }
</style>
