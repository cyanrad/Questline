<script lang="ts">
  import { untrack } from 'svelte';
  import { Tasks } from '../../bindings/questline/services/index.js';
  import { game, messageOf, Status, type Input, type Task } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import EditForm from '../ui/EditForm.svelte';
  import Editor from '../ui/Editor.svelte';
  import LedSlider from '../ui/LedSlider.svelte';
  import Picker from '../ui/Picker.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { STATUSES } from '../ui/StatusGlyph.svelte';
  import StatusPicker from '../ui/StatusPicker.svelte';

  const MAX_TAGS = 3;

  let { task, onclose }: { task: Task | null; onclose: () => void } = $props();

  function initial(): Input {
    if (task) {
      const { id: _id, coins: _coins, shine: _shine, boss: _boss, createdAt: _created, updatedAt: _updated, ...input } = $state.snapshot(task);
      return { ...input, tagIds: input.tagIds ?? [] };
    }
    // A new task most likely belongs to the open project, or else with the task created before it.
    const latest = game.tasks.reduce<Task | null>((a, b) => (a && a.createdAt >= b.createdAt ? a : b), null);
    return {
      projectId: game.openProject?.id ?? latest?.projectId ?? game.projects[0]?.id ?? 0,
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

  let error = $state('');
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

  const minutes = $derived(done ? actual : expected);
  const coins = preview(
    untrack(() => task?.coins ?? 0),
    () => (minutes ? Tasks.Coins(form.importance, form.impedance, minutes) : null),
  );

  function setStatus(status: Status): void {
    // Only one duration is shown at a time. Finishing starts from the estimate, and reopening
    // turns the time it really took into the new estimate.
    if (status === Status.Done) actual ??= expected;
    else if (done) expected = actual ?? expected;
    form.status = status;
  }

  async function save(): Promise<void> {
    await projectPicker?.commit();
    await game.save(task?.id ?? null, $state.snapshot(input));
  }

  async function createProject(name: string): Promise<void> {
    try {
      form.projectId = (await game.createProject(name)).id;
    } catch (e) {
      error = messageOf(e);
    }
  }
</script>

<EditForm
  label={task ? 'Edit task' : 'New task'}
  bind:title={form.title}
  bind:error
  {dirty}
  {save}
  remove={task ? () => game.remove(task.id) : undefined}
  {onclose}
>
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
    <StatusPicker options={STATUSES} value={form.status} onpick={(s) => setStatus(s as Status)} />
  </div>

  <div class="description">
    <Editor bind:value={form.description} label="Description" />
  </div>

  <div class="row">
    <LedSlider bind:value={form.importance} rating="importance" label="Importance" />
    <LedSlider bind:value={form.impedance} rating="impedance" label="Impedance" />
    {#if done}
      <DurationInput bind:minutes={actual} label="Actual duration" tone="var(--status-done)" />
    {:else}
      <DurationInput bind:minutes={expected} label="Expected duration" />
    {/if}
    <span class="amount">
      <Currency kind="coin" size={14} />
      <PixelNumber value={coins.value} tone="var(--coin)" size={3} />
    </span>
  </div>
</EditForm>

<style>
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
</style>
