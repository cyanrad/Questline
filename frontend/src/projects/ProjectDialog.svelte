<script lang="ts">
  import { untrack } from 'svelte';
  import { Projects } from '../../bindings/questline/services/index.js';
  import { game, ProjectStatus, type Project, type ProjectInput } from '../game.svelte.js';
  import EditForm from '../ui/EditForm.svelte';
  import Editor from '../ui/Editor.svelte';
  import Estimate from '../ui/Estimate.svelte';
  import LedSlider from '../ui/LedSlider.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { INDEFINITE, PROJECT_STATUSES } from '../ui/StatusGlyph.svelte';
  import StatusPicker from '../ui/StatusPicker.svelte';
  import VerticalPicker from './VerticalPicker.svelte';

  let { project, onclose }: { project: Project | null; onclose: () => void } = $props();

  const before: ProjectInput = untrack(() => ({
    title: project?.title ?? '',
    description: project?.description ?? '',
    importance: project?.importance ?? 3,
    scale: project ? project.scale : 3,
    status: project?.status ?? ProjectStatus.Todo,
    vertical: project?.vertical ?? game.likelyVertical,
  }));
  let form = $state<ProjectInput>({ ...before });
  let error = $state('');

  const dirty = $derived(JSON.stringify(form) !== JSON.stringify(before));

  const estimate = preview(
    untrack(() => ({ gems: project?.gems ?? 0, bonus: 0, words: 0 })),
    () => Projects.Preview(project?.id ?? 0, $state.snapshot(form)),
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
  <VerticalPicker value={form.vertical} onpick={(v) => (form.vertical = v)} />

  <div class="description">
    <Editor bind:value={form.description} label="Description" words={estimate.value.words} />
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
      <Estimate kind="gem" amount={estimate.value.gems} bonus={estimate.value.bonus} />
    {/if}
  </div>
</EditForm>
