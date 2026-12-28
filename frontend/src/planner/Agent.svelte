<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { Planner } from '../../bindings/questline/api/index.js';
  import type { Message, Suggestion } from '../../bindings/questline/core/planner/models.js';
  import { game, messageOf, Status, type Task } from '../game.svelte.js';
  import { timerMinutes } from '../lib/timer.js';
  import { robot } from '../robot/robot.svelte.js';
  import ModelPicker from '../robot/ModelPicker.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import { exactRequest, organizeToday, plainTime, planToday } from './agent.ts';
  import { minute, range, spoken, type Block } from './calendar.ts';

  let {
    active, focus, today, revision, tasks, preview = $bindable(), reveal, commit,
  }: {
    active: boolean; focus: string; today: string; revision: number | undefined; tasks: Map<number, Task>;
    preview: Block[];
    reveal: (b: Block, inspect: boolean) => void;
    commit: (blocks: Block[], revision: number) => Promise<void>;
  } = $props();

  let messages = $state.raw<Message[]>([]);
  let draft = $state('');
  let busy = $state(false);
  let saving = $state(false);
  let error = $state('');
  let reviewed = $state(-1);
  let list = $state<HTMLDivElement>();
  let version = 0;
  let taskVersions = new Map<number, number>();

  const name = (b: Block) => tasks.get(b.taskId)?.title ?? b.title;
  const describe = (b: Block) => `${b.day} ${range(b)} ${name(b)}`;
  const note = (text: string) => messages = [...messages, { role: 'agent', text }];

  onMount(() => {
    void robot.load().catch((e) => error = messageOf(e));
    return () => { version++; };
  });

  $effect(() => {
    if (!list || !active) return;
    void messages;
    void busy;
    void preview;
    void tick().then(() => list?.scrollTo({ top: list.scrollHeight }));
  });

  function changed(): boolean {
    return reviewed !== revision || preview.some((b) => b.taskId && tasks.get(b.taskId)?.updatedAt !== taskVersions.get(b.taskId));
  }

  function discard(reason = 'Discarded. Nothing was added.'): void {
    preview = [];
    note(reason);
  }

  $effect(() => {
    if (!preview.length || saving) return;
    if (changed()) {
      discard('The calendar or a task changed. Ask for a fresh plan.');
      return;
    }
    const timeout = setTimeout(() => discard('This preview expired. Ask for a fresh plan.'), 600_000);
    return () => clearTimeout(timeout);
  });

  async function suggest(text: string, context: Message[]): Promise<Suggestion> {
    const literal = plainTime(text, today);
    if (literal) return { revision: revision!, blocks: [literal], text: '' };
    const now = new Date();
    const projects = game.shownProjects.map((p) => p.id);
    if (organizeToday(text)) {
      const view = await Planner.View(today, today);
      const plans = Map.groupBy(view.sessions ?? [], (s) => s.taskId);
      const todos = [...tasks.values()].filter((t) => projects.includes(t.projectId) && t.status === Status.Todo)
        .map((t) => ({ ...t, worked: timerMinutes(t, now.getTime()), sessions: plans.get(t.id) ?? [] }));
      return { revision: view.revision, ...planToday(todos, view.blocks ?? [], today, minute(now)) };
    }
    return Planner.Suggest({ today, now: minute(now), focus, projects, messages: context.slice(-20) });
  }

  async function save(blocks: Block[], at: number): Promise<void> {
    saving = true;
    error = '';
    try {
      await commit(blocks, at);
      preview = [];
      note(blocks.length === 1 ? 'Added ' + describe(blocks[0]) + '.' : `Added ${blocks.length} sessions. Undo removes them together.`);
      reveal(blocks[0], true);
    } catch (e) {
      error = messageOf(e);
    } finally {
      saving = false;
    }
  }

  async function send(): Promise<void> {
    const text = draft.trim();
    if (!text || busy || saving || revision === undefined) return;
    const turn = ++version;
    const user = { role: 'user', text };
    const context = [...messages];
    const proposal = preview;
    if (proposal.length) context.push({ role: 'agent', text: 'Pending preview\n' + proposal.map(describe).join('\n').slice(0, 3500) });
    const versions = new Map([...tasks.values()].map((t) => [t.id, t.updatedAt]));
    messages = [...messages, user];
    draft = '';
    busy = true;
    error = '';
    try {
      const answer = await suggest(text, [...context, user]);
      if (turn !== version) return;
      const blocks = (answer.blocks ?? []).sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
      if (!blocks.length) {
        note(answer.text);
        return;
      }
      if (revision !== answer.revision || blocks.some((b) => b.taskId && (!tasks.has(b.taskId) || tasks.get(b.taskId)?.updatedAt !== versions.get(b.taskId)))) {
        note('The calendar or a task changed while I was planning. Please try again.');
        return;
      }
      if (!proposal.length && !answer.text.includes('?') && exactRequest(text, today, blocks)) {
        await save(blocks, answer.revision);
        return;
      }
      if (answer.text) note(answer.text);
      reviewed = answer.revision;
      taskVersions = versions;
      preview = blocks;
      reveal(blocks[0], false);
    } catch (e) {
      error = messageOf(e);
      if (!draft) draft = text;
    } finally {
      if (turn === version) busy = false;
    }
  }
</script>

{#if active}
  <header>
    <strong>Agent</strong>
    <IconButton icon="add" label="New conversation" disabled={saving || busy} onclick={() => {
      messages = []; preview = []; error = ''; draft = '';
    }} />
  </header>
  <div class="conversation" role="log" bind:this={list}>
    {#if !messages.length}
      <p>Give me an exact time to add a block, or ask me to plan your day for review.</p>
      <button class="example" type="button" onclick={() => draft = 'Organize my to-do tasks for today'}>Organize my to-dos for today</button>
    {/if}
    {#each messages as m}
      <p class={{ user: m.role === 'user' }}>{m.text}</p>
    {/each}
    {#if busy && !saving}<p class="muted">Planning…</p>{/if}
    {#if preview.length}
      <p class="muted">Preview · Select a time to see it on the calendar.</p>
      {#each preview as b (b.id)}
        <button type="button" class="entry" onclick={() => reveal(b, true)}>
          <span>{spoken(b.day, today)} · {range(b)}</span>
          {name(b)}
        </button>
      {/each}
    {/if}
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if preview.length}
    <div class="review">
      <button type="button" disabled={busy || saving} onclick={() => discard()}>Discard</button>
      <button type="button" class="approve" disabled={busy || saving || changed()} onclick={() => void save(preview, reviewed)}>
        {saving ? 'Adding…' : 'Approve'} {preview.length}
      </button>
    </div>
  {/if}
  <div class="compose well">
    <textarea
      aria-label="Ask the planner" placeholder={preview.length ? 'Suggest a change…' : 'Ask the planner…'}
      rows="2" maxlength="3000" bind:value={draft}
      onkeydown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          void send();
        }
      }}
    ></textarea>
    <div class="actions">
      {#if busy && !saving}
        <IconButton icon="stop" label="Stop planning" onclick={() => { version++; busy = false; note('Stopped.'); }} />
      {:else}
        <IconButton icon="send" label="Send" lit={!!draft.trim()} disabled={!draft.trim() || saving || revision === undefined} onclick={() => void send()} />
      {/if}
    </div>
  </div>
  <footer><ModelPicker onerror={(e) => error = e} /></footer>
{/if}

<style>
  header, .review, .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  header {
    flex: none;
    height: 50px;
    padding: 0 8px 0 15px;
    border-bottom: 1px solid var(--edge);
    font: var(--title-weight) 15px var(--font-title);
  }

  .conversation {
    flex: 1;
    min-height: 0;
    padding: 14px;
    overflow-y: auto;
    overflow-wrap: anywhere;
    font-size: 13px;
  }

  p {
    margin: 0 0 12px;
    white-space: pre-wrap;
  }

  .user {
    border-radius: var(--radius-m);
    background: var(--tint);
    padding: 8px 10px;
    margin-left: 18px;
  }

  .muted, .example, .review {
    color: var(--text-soft);
    font-size: 12px;
  }

  .entry, .example {
    display: block;
    width: 100%;
    text-align: left;
    padding: 8px 10px;
    border: 1px solid var(--edge);
    border-radius: var(--radius-s);
    margin-bottom: 6px;
  }

  .entry:hover, .example:hover, .review button:hover {
    background: var(--tint);
  }

  .entry span {
    display: block;
    color: var(--ember);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .review {
    padding: 8px 10px;
    border-top: 1px solid var(--edge);
  }

  .review button {
    padding: 6px 10px;
    border-radius: var(--radius-s);
  }

  .approve {
    color: var(--status-done);
    background: color-mix(in srgb, var(--status-done) 10%, transparent);
  }

  button:disabled {
    opacity: 0.45;
  }

  .compose {
    margin: 0 10px;
    background: var(--panel);
    border-radius: var(--radius-m);
  }

  textarea {
    display: block;
    width: 100%;
    padding: 10px 10px 0;
    font: inherit;
    font-size: 13px;
    background: none;
    color: var(--text);
    border: 0;
    resize: none;
    field-sizing: content;
    max-height: 110px;
  }

  .actions {
    justify-content: flex-end;
    padding: 0 4px 4px;
  }

  footer {
    padding: 5px 8px;
  }

  [role='alert'] {
    padding: 0 12px;
    font-size: 12px;
    color: var(--danger);
    overflow-wrap: anywhere;
  }
</style>
