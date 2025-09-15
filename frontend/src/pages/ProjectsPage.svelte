<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import PlusButton from "../components/PlusButton.svelte";
    import CreateProjectCard from "./CreateProjectCard.svelte";

    // resource
    import { type Project } from "../api/Objects";
    import { getDefaultProjectPropertyValueIds, getGlobalProjects } from "../api/Globals.svelte";

    // api
    import { postProject } from "../api/Api";
    import ProjectCard from "./ProjectCard.svelte";

    // === Variables ===
    // resource
    let projects: Project[] = $derived(getGlobalProjects());

    // state
    let isCreatingProject = $state(false);
    let newProjectData: Omit<Project, "id"> = $state({
        name: "",
        categoryId: "",
        propertyValueIds: getDefaultProjectPropertyValueIds(),
    });

    // === Functions ===
    // handling key events such as cancelling an edit or submitting a changes
    async function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            if (isCreatingProject) {
                let newProject = await postProject(newProjectData);
                isCreatingProject = false;
                newProjectData = {
                    name: "",
                    categoryId: "",
                    propertyValueIds: getDefaultProjectPropertyValueIds(),
                };
            }
        } else if (e.key === "Escape") {
            e.preventDefault();
            isCreatingProject = false;
        }
    }

    onMount(() => {
        document.addEventListener("keydown", handleKeydown);
    });

    onDestroy(() => {
        document.removeEventListener("keydown", handleKeydown);
    });
</script>

<div class="flex flex-col gap-4 items-center">
    <!-- creating a project -->
    {#if isCreatingProject}
        <CreateProjectCard bind:output={newProjectData} />
    {:else}
        <PlusButton
            callback={() => {
                isCreatingProject = true;
            }}
        />
    {/if}

    <!-- project list -->
    {#each projects as project, i}
        <ProjectCard input={project} editRequestCallback={() => {}} />
    {/each}
</div>
