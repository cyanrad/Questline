<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import PlusButton from "../components/PlusButton.svelte";
    import CreateProjectCard from "./CreateProjectCard.svelte";

    // resource
    import { type Project } from "../api/Objects";
    import {
        getDefaultProjectPropertyValueIds,
        getGlobalProjects,
        pushGlobalProject,
        updateGlobalProject,
    } from "../api/Globals.svelte";

    // api
    import { postProject, putProject } from "../api/Api";
    import ProjectCard from "./ProjectCard.svelte";
    import { getDefaultProject } from "../api/Transforms";

    // === Variables ===
    // resource
    let projects: Project[] = $derived(getGlobalProjects());

    // state
    let isCreatingProject = $state(false);
    let isEditingProject = $state(false);
    let currentlyEditingId: string | null = $state(null);
    let tempProjectData: Omit<Project, "id"> = $state(getDefaultProject());

    // === Functions ===
    // to reset the page's input fields state
    function resetState() {
        isCreatingProject = false;
        isEditingProject = false;
        tempProjectData = getDefaultProject();
        currentlyEditingId = null;
    }

    // handling key events such as cancelling an edit or submitting a changes
    async function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            // error conditions, we should not send the request in these cases
            // TODO: this validation should REALLY not be here
            if (
                tempProjectData.categoryId == "" ||
                tempProjectData.name == "" ||
                tempProjectData.propertyValueIds.length != getDefaultProjectPropertyValueIds().length
            ) {
                return;
            }

            if (isCreatingProject) {
                let newProject = await postProject(tempProjectData);
                resetState();
                pushGlobalProject(newProject);
            } else if (isEditingProject) {
                let newProject = await putProject(currentlyEditingId, tempProjectData);
                resetState();
                updateGlobalProject(newProject);
            }
            resetState();
        } else if (e.key === "Escape") {
            e.preventDefault();
            resetState();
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
        <CreateProjectCard bind:output={tempProjectData} />
    {:else}
        <PlusButton
            callback={() => {
                isCreatingProject = true;
                isEditingProject = false;
                tempProjectData = getDefaultProject();
                currentlyEditingId = null;
            }}
        />
    {/if}

    <!-- project list -->
    {#each projects as project, i}
        {#if isEditingProject && currentlyEditingId == project.id}
            <CreateProjectCard bind:output={tempProjectData} />
        {:else}
            <ProjectCard
                input={project}
                editRequestCallback={() => {
                    isEditingProject = true;
                    isCreatingProject = false;
                    tempProjectData = project;
                    currentlyEditingId = project.id;
                }}
            />
        {/if}
    {/each}
</div>
