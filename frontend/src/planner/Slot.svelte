<script lang="ts">
  import type { BossName } from '../bosses/art.js';
  import { bossBitmap } from '../bosses/image.js';
  import { game, Status, type Project, type Task } from '../game.svelte.js';
  import { toneOf } from '../projects/verticals.js';
  import CardTimer from '../tasks/CardTimer.svelte';
  import Currency from '../ui/Currency.svelte';
  import Icon from '../ui/Icon.svelte';
  import { range, toneOfKind, type Block } from './calendar.ts';

  let { block, task, project, height, slim, over, missed, check }: {
    block: Block; task: Task | undefined; project: Project | undefined;
    /** In pixels. What fits decides what is shown. */
    height: number;
    /** Something else is beside it. */
    slim: boolean;
    over: boolean; missed: boolean;
    check: () => void;
  } = $props();

  const ART = 92;
  const LINE = 15.5;

  const done = $derived(task?.status === Status.Done);
  const running = $derived(task?.status === Status.InProgress);
  const title = $derived(task?.title ?? block.title);
  /** Too low for anything below the title. */
  const flat = $derived(height < 40);
  const lines = $derived(Math.max(1, Math.floor((height - (flat ? 4 : 30)) / LINE)));
  const boss = $derived((task?.boss || null) as BossName | null);
</script>

<!-- A task lies on top of the day like its card on the board. Everything else is carved into it, because it is
     only there to show what time is left. -->
{#if task}
  <span
    class={['task', { flat, slim, tiny: height < 18, done, running, missed, boss: boss && !done }]}
    style:--tone={toneOf(project?.vertical ?? '')}
    style:--boss={boss ? `var(--boss-${boss})` : undefined}
  >
    {#if boss && !slim && height >= 52}
      {#await bossBitmap(boss, ART) then src}<img {src} alt="" draggable="false" />{/await}
    {/if}
    <span class={['title', { one: lines === 1 }]} style:--lines={lines}>{title}</span>
    {#if running && !flat && !slim}
      <span class="timer"><CardTimer {task} /></span>
    {/if}
    {#if !(slim && flat) && height >= 14}
      <span class="worth">
        {#if done}<Icon name="check" size={10} />{/if}
        <Currency kind="coin" size={9} />{task.coins}
      </span>
    {/if}
  </span>
{:else}
  <span class={['plain', block.color, { flat, tiny: height < 18, over, checked: block.checked }]} style:--tone={toneOfKind(block.color)}>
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
  .task,
  .plain {
    position: absolute;
    inset: 0 0 1px;
    overflow: clip;
    display: flex;
    flex-direction: column;
    padding: 5px 7px;
    border-radius: min(var(--radius-s), 8px);
    text-align: left;
    font-size: 12px;
    line-height: 1.29;
    pointer-events: none;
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

  .task {
    border: 1.5px solid color-mix(in srgb, var(--tone) 62%, transparent);
    background: linear-gradient(color-mix(in srgb, var(--tone) 9%, transparent) 0 0), var(--plate);
    box-shadow: var(--shadow-plate);
    font-weight: 500;
    transition: border-color var(--quick), box-shadow var(--quick);
  }

  :global(.slot:is(:hover, .open)) > .task:not(.done) {
    border-color: var(--tone);
  }

  .boss {
    background: radial-gradient(130% 150% at 100% 100%, color-mix(in srgb, var(--boss) 30%, var(--plate)), var(--plate) 72%);
  }

  .boss .title,
  .boss .worth {
    text-shadow: 0 1px 3px var(--halo), 0 0 8px var(--halo);
  }

  img {
    position: absolute;
    right: -14px;
    bottom: -20px;
    width: 92px;
    height: 92px;
    opacity: 0.85;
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

  .running {
    border-color: var(--status-in-progress);
    box-shadow: var(--shadow-plate), 0 0 12px color-mix(in srgb, var(--status-in-progress) 32%, transparent);
  }

  .timer {
    position: absolute;
    right: 5px;
    bottom: 4px;
    pointer-events: auto;
  }

  .missed {
    border-style: dashed;
    border-color: color-mix(in srgb, var(--ember) 70%, transparent);
    background: var(--well);
    box-shadow: none;
  }

  .missed .title {
    color: var(--text-soft);
  }

  .done {
    border-color: color-mix(in srgb, var(--tone) 26%, transparent);
    background: color-mix(in srgb, var(--plate) 70%, var(--well));
    box-shadow: none;
  }

  .done .title {
    color: var(--text-soft);
  }

  .done .worth :global(svg:first-child) {
    color: var(--status-done);
  }

  .done img {
    filter: var(--defeated);
    opacity: 0.5;
  }

  .plain {
    background: color-mix(in srgb, var(--tone) 8%, transparent);
    box-shadow: inset 0 1px 2px color-mix(in srgb, var(--recess) 45%, transparent);
    color: color-mix(in srgb, var(--tone) 42%, var(--text-soft));
    transition: background var(--quick);
  }

  :global(.slot:is(:hover, .open)) > .plain {
    background: color-mix(in srgb, var(--tone) 15%, transparent);
  }

  /* Perforated, like the head of a column on the board. */
  .rest {
    background: radial-gradient(circle 0.75px, color-mix(in srgb, var(--tone) 24%, transparent) 100%, transparent) 0 0 / 7px 7px,
      color-mix(in srgb, var(--tone) 5%, transparent);
  }

  :global(.slot:is(:hover, .open)) > .rest {
    background: radial-gradient(circle 0.75px, color-mix(in srgb, var(--tone) 34%, transparent) 100%, transparent) 0 0 / 7px 7px,
      color-mix(in srgb, var(--tone) 11%, transparent);
  }

  .over:not(.checked) {
    opacity: 0.6;
  }

  .checked {
    background: color-mix(in srgb, var(--tone) 17%, transparent);
  }

  .note {
    display: block;
    margin-top: 2px;
    color: var(--text-faint);
    font-size: 11px;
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
