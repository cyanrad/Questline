<script lang="ts">
  import { untrack } from 'svelte';
  import { Projects } from '../../bindings/questline/services/index.js';
  import { game, ProjectStatus, type Project, type ProjectInput } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import EditForm from '../ui/EditForm.svelte';
  import Editor from '../ui/Editor.svelte';
  import LedSlider from '../ui/LedSlider.svelte';
  import PixelNumber from '../ui/PixelNumber.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { INDEFINITE, PROJECT_STATUSES } from '../ui/StatusGlyph.svelte';
  import StatusPicker from '../ui/StatusPicker.svelte';

  let { project, onclose }: { project: Project | null; onclose: () => void } = $props();

  const before: ProjectInput = untrack(() => ({
    title: project?.title ?? '',
    description: project?.description ?? '',
    importance: project?.importance ?? 3,
    scale: project ? project.scale : 3,
    status: project?.status ?? ProjectStatus.Todo,
  }));
  let form = $state<ProjectInput>({ ...before });
  let error = $state('');

  const dirty = $derived(JSON.stringify(form) !== JSON.stringify(before));

  const gems = preview(
    untrack(() => project?.gems ?? 0),
    () => (form.scale ? Projects.Gems(project?.id ?? 0, form.importance, form.scale) : null),
  );

  function setScale(scale: number): void {
    // A project with no scale has no end, and one that just got a scale now has one.
    if (!scale) form.status = ProjectStatus.Indefinite;
    else if (!form.scale) form.status = ProjectStatus.Todo;
    form.scale = scale || null;
  }

  async function save(): Promise<void> {
    await game.saveProject(project?.id ?? null, $state.snapshot(form));
  }
</script>

<EditForm
  label={project ? 'Edit project' : 'New project'}
  bind:title={form.title}
  bind:error
  {dirty}
  {save}
  remove={project ? () => game.removeProject(project.id) : undefined}
  {onclose}
>
  <div class="description">
    <Editor bind:value={form.description} label="Description" />
  </div>

  <div class="row">
    <LedSlider bind:value={form.importance} rating="importance" label="Importance" />
    <LedSlider bind:value={() => form.scale ?? 0, setScale} rating="scale" label="Scale" optional />
    <StatusPicker
      options={form.scale ? PROJECT_STATUSES : [INDEFINITE]}
      value={form.status}
      onpick={(s) => (form.status = s as ProjectStatus)}
    />
    {#if form.scale}
      <span class="amount">
        <Currency kind="gem" size={14} />
        <PixelNumber value={gems.value} tone="var(--gem)" size={3} />
      </span>
    {/if}
  </div>
</EditForm>
