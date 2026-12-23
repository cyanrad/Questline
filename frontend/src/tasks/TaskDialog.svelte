<script lang="ts">
  import { untrack } from 'svelte';
  import { game, messageOf, Status, type Input, type Task } from '../game.svelte.js';
  import { isShortcut } from '../lib/keys.js';
  import Currency from '../ui/Currency.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import DotNumber from '../ui/DotNumber.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import Editor from '../ui/Editor.svelte';
  import Icon from '../ui/Icon.svelte';
  import IconButton from '../ui/IconButton.svelte';
  import LedSlider from '../ui/LedSlider.svelte';
  import Picker from '../ui/Picker.svelte';
  import StatusGlyph, { STATUSES } from '../ui/StatusGlyph.svelte';
  import { previewCoins } from './coins.svelte.js';

  const MAX_TAGS = 3;

  let { task, onclose }: { task: Task | null; onclose: () => void } = $props();

  function initial(): Input {
    if (task) {
      const { id: _id, coins: _coins, createdAt: _created, updatedAt: _updated, ...input } = $state.snapshot(task);
      return { ...input, tagIds: input.tagIds ?? [] };
    }
    // A new task most likely belongs with the one created before it.
    const latest = game.tasks.reduce<Task | null>((a, b) => (a && a.createdAt >= b.createdAt ? a : b), null);
    return {
      projectId: latest?.projectId ?? game.projects[0]?.id ?? 0,
      title: '',
      description: '',
      importance: 3,
      impedance: 3,
      status: Status.Todo,
      expectedMinutes: 0,
      actualMinutes: null,
      tagIds: [],
    };
  }

  const before = untrack(initial);
  let form = $state<Input>(structuredClone(before));
  let expected = $state<number | null>(before.expectedMinutes || null);
  let actual = $state<number | null>(before.actualMinutes);

  let busy = $state(false);
  let error = $state('');
  /** Set by a first attempt to close with unsaved changes. A second attempt discards them. */
  let discarding = $state(false);
  let deleting = $state(false);
  let projectPicker = $state<ReturnType<typeof Picker>>();

  const done = $derived(form.status === Status.Done);
  const project = $derived(game.projects.find((p) => p.id === form.projectId) ?? null);
  const tags = $derived(game.tags.filter((t) => form.tagIds!.includes(t.id)));
  const input = $derived<Input>({
    ...form,
    expectedMinutes: expected ?? 0,
    actualMinutes: done ? actual : null,
  });
  const dirty = $derived(JSON.stringify(input) !== JSON.stringify(before));

  const coins = previewCoins(untrack(() => task?.coins ?? 0), () => ({
    importance: form.importance,
    impedance: form.impedance,
    minutes: done ? actual : expected,
  }));

  function setStatus(status: Status): void {
    form.status = status;
    // Only one duration is shown at a time, so carry it over to the other if that one is empty.
    if (status === Status.Done) actual ??= expected;
    else expected ??= actual;
  }

  async function save(): Promise<void> {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await projectPicker?.commit();
      await game.save(task?.id ?? null, $state.snapshot(input));
      onclose();
    } catch (e) {
      error = messageOf(e);
      busy = false;
    }
  }

  function close(): void {
    if (busy) return;
    if (dirty && !discarding) discarding = true;
    else onclose();
  }

  async function remove(): Promise<void> {
    if (!deleting) {
      deleting = true;
      return;
    }
    busy = true;
    try {
      await game.remove(task!.id);
      onclose();
    } catch (e) {
      error = messageOf(e);
      busy = false;
    }
  }

  async function createProject(name: string): Promise<void> {
    try {
      form.projectId = (await game.createProject(name)).id;
    } catch (e) {
      error = messageOf(e);
    }
  }

  // Capture phase, so the markdown editor never sees it.
  function onkeydowncapture(e: KeyboardEvent): void {
    if (!isShortcut(e, 'Enter')) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) void save();
  }

  const focus = (node: HTMLElement): void => node.focus();
</script>

<svelte:window {onkeydowncapture} />

<Dialog label={task ? 'Edit task' : 'New task'} width="660px" onclose={close}>
  <!-- Any further work means the user didn't want to discard after all. -->
  <form
    class={{ discarding }}
    oninput={() => (discarding = false)}
    onsubmit={(e) => {
      e.preventDefault();
      void save();
    }}
  >
    <div class="head">
      <input
        class="title"
        type="text"
        placeholder="Title"
        aria-label="Title"
        autocomplete="off"
        bind:value={form.title}
        {@attach focus}
        onkeydown={(e) => {
          // A plain Enter in a one-line field shouldn't save a half-filled task.
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) e.preventDefault();
        }}
      />
      {#if task}
        <IconButton
          icon="trash"
          label={deleting ? 'Click again to delete' : 'Delete'}
          tone="var(--danger)"
          lit={deleting}
          disabled={busy}
          onclick={remove}
          onblur={() => (deleting = false)}
        />
      {/if}
      <IconButton icon="check" label="Save (Ctrl+Enter)" type="submit" tone="var(--status-done)" disabled={busy} />
    </div>

    <div class="row belongs">
      <div class="project">
        <Picker
          bind:this={projectPicker}
          options={game.projects}
          labelOf={(p) => p.title}
          icon="project"
          label="Project"
          selected={project}
          onpick={(p) => (form.projectId = p.id)}
          oncreate={createProject}
        />
      </div>
      {#if game.tags.length > 0}
        <div class="tags">
          {#each tags as tag (tag.id)}
            <button
              type="button"
              class="chip"
              title="Remove {tag.name}"
              onclick={() => (form.tagIds = form.tagIds!.filter((id) => id !== tag.id))}
            >
              {tag.name}
            </button>
          {/each}
          {#if tags.length < MAX_TAGS}
            <div class="add-tag">
              <Picker
                options={game.tags.filter((t) => !form.tagIds!.includes(t.id))}
                labelOf={(t) => t.name}
                icon="tag"
                label="Tag"
                onpick={(t) => (form.tagIds = [...form.tagIds!, t.id])}
              />
            </div>
          {/if}
        </div>
      {/if}
      <div class="statuses" role="radiogroup" aria-label="Status">
        {#each STATUSES as s (s.value)}
          <button
            type="button"
            role="radio"
            title={s.label}
            aria-label={s.label}
            aria-checked={form.status === s.value}
            onclick={() => setStatus(s.value)}
          >
            <StatusGlyph status={s.value} lit={form.status === s.value} />
          </button>
        {/each}
      </div>
    </div>

    <div class="description">
      <Editor bind:value={form.description} label="Description" />
    </div>

    <div class="row">
      <LedSlider bind:value={form.importance} icon="importance" label="Importance" />
      <LedSlider bind:value={form.impedance} icon="impedance" label="Impedance" tone="var(--ember)" />
      {#if done}
        <DurationInput bind:minutes={actual} label="Actual duration" tone="var(--status-done)" />
      {:else}
        <DurationInput bind:minutes={expected} label="Expected duration" />
      {/if}
      <span class="coins">
        <Currency kind="coin" size={14} />
        <DotNumber value={coins.value} tone="var(--coin)" pitch={3} />
      </span>
    </div>

    {#if error}<p role="alert">{error}</p>{/if}
  </form>
</Dialog>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-height: calc(100vh - 64px);
    padding: 18px 20px 20px;
    border-radius: 16px;
    transition: box-shadow var(--quick);
  }

  .discarding {
    box-shadow: 0 0 0 1.5px var(--ember), 0 0 26px color-mix(in srgb, var(--ember) 30%, transparent);
  }

  .head,
  .row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
  }

  .head {
    gap: 4px;
  }

  .title {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    font-size: 21px;
    font-weight: 500;
    letter-spacing: -0.01em;
  }

  .title::placeholder {
    color: var(--text-faint);
  }

  .belongs {
    margin-top: -8px;
    align-items: flex-start;
  }

  .project {
    flex: 0 1 190px;
    min-width: 120px;
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: 28px;
  }

  .chip {
    max-width: 150px;
    padding: 2px 10px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: 99px;
    background: #ffffff12;
    color: var(--text-soft);
    font-size: 13px;
  }

  .chip:hover {
    color: var(--danger);
    text-decoration: line-through;
  }

  .add-tag {
    width: 74px;
  }

  .description {
    flex: 1 1 210px;
    min-height: 110px;
    display: grid;
  }

  .coins {
    display: flex;
    align-items: center;
    gap: 9px;
    margin-left: auto;
  }

  .statuses {
    display: flex;
    flex: none;
    margin: 0 -1px 0 auto;
  }

  .statuses button {
    display: grid;
    place-items: center;
    width: 32px;
    height: 30px;
    border-radius: var(--radius-s);
  }

  .statuses button:hover {
    background: #ffffff0d;
  }

  p {
    margin: 0;
    color: var(--danger);
    font-size: 13px;
  }
</style>
