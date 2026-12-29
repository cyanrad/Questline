<script lang="ts">
  import { untrack } from 'svelte';
  import { Tasks } from '../../bindings/questline/api/index.js';
  import { game, messageOf, Status, type Gain, type Input, type Task } from '../game.svelte.js';
  import { formatDuration } from '../lib/duration.js';
  import DurationInput from '../ui/DurationInput.svelte';
  import EditForm from '../ui/EditForm.svelte';
  import Editor from '../ui/Editor.svelte';
  import Estimate from '../ui/Estimate.svelte';
  import LedSlider from '../ui/LedSlider.svelte';
  import Picker from '../ui/Picker.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { STATUSES } from '../ui/StatusGlyph.svelte';
  import StatusPicker from '../ui/StatusPicker.svelte';
  import { clock } from '../ui/clock.js';
  import IconButton from '../ui/IconButton.svelte';
  import { localDay, minute, moment, range, short, spent, type Block } from '../planner/calendar.js';

  const MAX_TAGS = 3;

  let { task, conversion, onclose }: {
    task: Task | null;
    conversion?: { block: Block; save: (input: Input) => Promise<void> };
    onclose: () => void;
  } = $props();

  function initial(): Input {
    if (task) {
      const { id: _id, coins: _coins, bonus: _bonus, shine: _shine, boss: _boss, xp: _xp, createdAt: _created, updatedAt: _updated, ...input } = $state.snapshot(task);
      return { ...input, tagIds: input.tagIds ?? [] };
    }
    // A new task most likely belongs to the open project, or else with the task created before it.
    const onShow = new Set(game.shownProjects.map((p) => p.id));
    const latest = game.tasks.filter((t) => onShow.has(t.projectId)).reduce<Task | null>((a, b) => (a && a.createdAt >= b.createdAt ? a : b), null);
    const block = conversion?.block;
    return {
      projectId: game.openProject?.id ?? latest?.projectId ?? game.shownProjects[0]?.id ?? game.projects[0]?.id ?? 0,
      title: block?.title ?? '',
      description: block?.note ?? '',
      importance: 3,
      impedance: 3,
      status: block?.checked ? Status.Done : Status.Todo,
      expectedMinutes: block?.minutes ?? 0,
      actualMinutes: block?.checked ? block.minutes : null,
      spentMinutes: null,
      countedUntil: null,
      tagIds: [],
    };
  }

  const before = untrack(initial);
  let form = $state<Input>(structuredClone(before));
  let expected = $state<number | null>(before.expectedMinutes || null);

  let error = $state('');
  let projectPicker = $state<ReturnType<typeof Picker>>();

  const done = $derived(form.status === Status.Done);
  const now = $derived(new Date(clock.minute));
  const sessions = $derived(conversion ? [conversion.block] : task ? game.plans.get(task.id) : undefined);
  /** What the calendar says it took. A finished task doesn't grow any more. */
  const counted = $derived(before.countedUntil ? before.actualMinutes! : spent(sessions, localDay(now), minute(now)));
  /** How long it took, if the user says so. Otherwise the calendar does. */
  let said = $state<number | null>(
    untrack(() => (before.countedUntil || (conversion && counted) ? null : (before.actualMinutes ?? before.spentMinutes))),
  );
  const took = $derived(said ?? (counted || null));
  const project = $derived(game.projects.find((p) => p.id === form.projectId) ?? null);
  const tags = $derived(game.tags.filter((t) => form.tagIds!.includes(t.id)));
  const input = $derived<Input>({
    ...form,
    expectedMinutes: expected ?? 0,
    actualMinutes: done ? took : null,
    spentMinutes: done ? null : said || null,
    countedUntil: done && said === null ? (before.countedUntil ?? moment(now)) : null,
  });
  // Until when the calendar counts for a block that becomes a task is nothing that the user changed.
  const dirty = $derived(JSON.stringify(conversion ? { ...input, countedUntil: null } : input) !== JSON.stringify(before));

  const estimate = preview(
    untrack(() => ({ coins: task?.coins ?? 0, bonus: task?.bonus ?? 0, words: 0, xp: task?.xp ?? 0, gains: [] as Gain[] | null })),
    // What it took so far counts, whoever says so.
    () => Tasks.Preview(task?.id ?? 0, { ...$state.snapshot(input), spentMinutes: done ? null : took }),
  );

  function setStatus(status: Status): void {
    // Finishing takes the time from the calendar, or else from the estimate. Reopening turns the time it
    // really took into the new estimate, but changing your mind about finishing changes nothing.
    if (status === Status.Done) {
      if (before.status === Status.Done) said = before.countedUntil ? null : before.actualMinutes;
      else if (!took) said = expected;
    } else if (before.status === Status.Done) {
      if (done) expected = took || expected;
      said = null;
    } else if (done) said = before.spentMinutes;
    form.status = status;
  }

  async function storeTask(allowUnchanged = false): Promise<Task> {
    await projectPicker?.commit();
    if (allowUnchanged && task && !dirty) return task;
    return game.save(task?.id ?? null, $state.snapshot(input));
  }

  async function save(): Promise<void> {
    if (conversion) {
      await projectPicker?.commit();
      return conversion.save($state.snapshot(input));
    }
    await storeTask();
  }

  async function schedule(): Promise<void> {
    game.planTaskId = (await storeTask(true)).id;
    game.go('planner');
  }

  /** Saves the task as it is on screen, and makes another like it that is still to be done. */
  async function duplicate(): Promise<void> {
    await save();
    const copy = $state.snapshot(input);
    await game.save(null, {
      ...copy,
      // A copy earns nothing and took no time. Only being blocked comes along.
      status: copy.status === Status.Blocked ? Status.Blocked : Status.Todo,
      expectedMinutes: copy.actualMinutes ?? copy.expectedMinutes,
      actualMinutes: null,
      spentMinutes: null,
      countedUntil: null,
      // A finished task may still name skills that are gone.
      tagIds: copy.tagIds!.filter((id) => game.tags.some((t) => t.id === id)),
    });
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
  label={conversion ? 'Convert block to task' : task ? 'Edit task' : 'New task'}
  saveLabel={conversion ? 'Convert to task' : 'Save'}
  bind:title={form.title}
  bind:error
  {dirty}
  {save}
  schedule={done || conversion ? undefined : schedule}
  duplicate={task ? duplicate : undefined}
  remove={task ? () => game.remove(task.id) : undefined}
  {onclose}
>
  {#if conversion}
    <div class="session">
      {done ? 'Create completed task' : 'Create task'} · {short(conversion.block.day)} · {range(conversion.block)}
    </div>
  {/if}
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
    <Editor bind:value={form.description} label="Description" words={estimate.value.words} />
  </div>

  <div class="row measures">
    <LedSlider bind:value={form.importance} rating="importance" label="Importance" />
    <LedSlider bind:value={form.impedance} rating="impedance" label="Impedance" />
    {#if !done}<DurationInput bind:minutes={expected} label="Expected duration" />{/if}
    {#if done || (task && form.status === Status.InProgress) || took}
      <span class="took">
        <!-- An empty field is still something that the user said. -->
        <DurationInput
          bind:minutes={() => took, (minutes) => (said = minutes ?? 0)}
          label={said === null ? 'Actual duration, from the calendar' : 'Actual duration'}
          placeholder="0m" tone={done ? 'var(--status-done)' : 'var(--status-in-progress)'}
        />
        {#if said !== null && counted}
          <IconButton icon="planner" label="Take it from the calendar ({formatDuration(counted)})" onclick={() => (said = null)} />
        {/if}
      </span>
    {/if}
    <Estimate
      kind="coin"
      amount={estimate.value.coins}
      bonus={estimate.value.bonus}
      xp={estimate.value.xp}
      gains={estimate.value.gains}
    />
  </div>
</EditForm>

<style>
  .session {
    font-size: 13px;
    color: var(--text-soft);
  }

  .belongs {
    margin-top: -8px;
    align-items: flex-start;
  }

  /* What it would bring gets a line of its own when there is a lot to say. */
  .measures {
    flex-wrap: wrap;
    row-gap: 12px;
  }

  .took {
    display: flex;
    align-items: center;
    gap: 2px;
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
    background: var(--tint);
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
