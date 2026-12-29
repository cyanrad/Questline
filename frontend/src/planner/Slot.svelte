<script lang="ts">
  import { game, Status, type Project, type Task } from '../game.svelte.js';
  import { toneOf } from '../projects/verticals.js';
  import CardTimer from '../tasks/CardTimer.svelte';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import { range, toneOfKind, type Block } from './calendar.ts';

  let { block, task, project, height, slim, missed, check }: {
    block: Block; task: Task | undefined; project: Project | undefined;
    /** In pixels. What fits decides what is shown. */
    height: number;
    /** Something else is beside it. */
    slim: boolean;
    missed: boolean;
    check: () => void;
  } = $props();

  const LINE = 15.5;

  const done = $derived(task?.status === Status.Done);
  const running = $derived(task?.status === Status.InProgress);
  /** Too low for anything below the title. */
  const flat = $derived(height < 40);
  const timed = $derived(running && !flat && !slim);
  /** How the task is doing, beside its coins. The timer already says that it runs. */
  const mark = $derived(
    done ? { icon: 'check' as const, tone: 'var(--status-done)', label: 'Done' }
    : timed ? null
    : running ? { icon: 'play' as const, tone: 'var(--status-in-progress)', label: 'In progress' }
    : missed ? { icon: 'planner' as const, tone: 'var(--ember)', label: 'Missed' }
    : null,
  );
  const title = $derived(task?.title ?? block.title);
  const lines = $derived(Math.max(1, Math.floor((height - (flat ? 4 : 30)) / LINE)));
</script>

{#if task}
  <span
    class={['block task', { flat, tiny: height < 18 }]}
    style:--tone={toneOf(project?.vertical ?? '')}
  >
    <span class={['title', { one: lines === 1 }]} style:--lines={lines}>{title}</span>
    {#if timed}
      <span class="timer"><CardTimer {task} /></span>
    {/if}
    {#if !(slim && flat) && height >= 14}
      <span class="worth">
        {#if mark}<i style:color={mark.tone} title={mark.label}><Icon name={mark.icon} size={10} /></i>{/if}
        <Currency kind="coin" size={9} />{task.coins}
      </span>
    {/if}
  </span>
{:else}
  <span class={['block plain', { flat, tiny: height < 18 }]} style:--tone={toneOfKind(block.color)}>
    <span class="caption">
      <span class={['title', { one: lines === 1 }]} style:--lines={lines}>{title}</span>
      {#if block.note && height >= 54}<span class="note">{block.note}</span>{/if}
    </span>
  </span>
  {#if block.checkable && height >= 12}
    <button
      type="button"
      class={['light', { on: block.checked }]}
      style:--tone={toneOfKind(block.color)}
      title={block.checked ? 'Done' : 'Check off'}
      aria-label="{title}, {range(block)}"
      aria-pressed={block.checked}
      onpointerdown={(e) => e.stopPropagation()}
      onclick={(e) => {
        e.stopPropagation();
        check();
      }}
    ></button>
  {/if}
{/if}

<style>
  /* The surface is solid and the same for all. Its color says what the time is for, and nothing else changes it. */
  .block {
    position: absolute;
    inset: 0 0 1px;
    overflow: clip;
    display: flex;
    flex-direction: column;
    padding: 5px 7px;
    border: 1px solid color-mix(in srgb, var(--tone) 45%, var(--plate));
    border-radius: min(var(--radius-s), 8px);
    background: color-mix(in srgb, var(--tone) 13%, var(--plate));
    text-align: left;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.29;
    pointer-events: none;
    transition: border-color var(--quick);
  }

  .title {
    position: relative;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--lines);
    line-clamp: var(--lines);
    overflow: hidden;
    overflow-wrap: break-word;
  }

  .caption {
    min-width: 0;
    min-height: 0;
  }

  /* Keep the name below the weekday header as the start of a long block scrolls away. */
  .plain:not(.flat) .caption,
  .task:not(.flat) .title {
    position: sticky;
    top: 57px;
  }

  .task:not(.flat) {
    padding-bottom: 20px;
  }

  .task:not(.flat) .worth {
    position: absolute;
    bottom: 5px;
  }

  .flat {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    padding-block: 0;
  }

  .flat .title {
    flex: 1;
    min-width: 0;
  }

  .tiny {
    padding-inline: 5px;
    border-radius: 3px;
    font-size: 10px;
    line-height: 1;
  }

  /* A clamped line breaks between words, which would leave half of the block empty. */
  .title.one {
    display: block;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  :global(.slot:is(:hover, .open)) > .block {
    border-color: var(--tone);
  }

  .worth {
    position: relative;
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: auto;
    color: var(--coin);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .flat .worth {
    margin: 0;
  }

  .tiny .worth {
    font-size: 9.5px;
  }

  .timer {
    position: absolute;
    right: 5px;
    bottom: 4px;
    pointer-events: auto;
  }

  .worth i {
    display: grid;
  }

  .note {
    display: block;
    margin-top: 2px;
    color: var(--text-soft);
    font-size: 11px;
    font-weight: 400;
    white-space: pre-line;
  }

  /* A lamp that is lit by doing it. */
  .light {
    position: absolute;
    top: min(3px, calc(50% - 10px));
    right: 3px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
  }

  .plain:has(+ .light) {
    padding-right: 24px;
  }

  .light::before {
    content: '';
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--led-off);
    box-shadow: inset 0 1px 1px var(--recess), 0 0 0 1px color-mix(in srgb, var(--tone) 45%, transparent);
    transition: background var(--quick), box-shadow var(--quick);
  }

  .light:hover::before {
    box-shadow: inset 0 1px 1px var(--recess), 0 0 0 1.5px var(--tone);
  }

  .light.on::before {
    background: var(--tone);
    box-shadow: 0 0 8px color-mix(in srgb, var(--tone) 75%, transparent);
  }
</style>
