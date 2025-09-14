<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import PlusButton from "../components/PlusButton.svelte";
    import CreateProjectCard from "./CreateProjectCard.svelte";

    // resource
    import { type Project } from "../api/Objects";

    // api
    import { postProject } from "../api/Api";

    // === Variables ===
    let { projectsData = $bindable() } = $props();

    // state
    let isCreatingProject = $state(false);
    let newProjectData: Omit<Project, "id"> = $state({
        name: "",
        categoryId: "",
        propertyValueIds: [],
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
                    propertyValueIds: [],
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
    {#if isCreatingProject}
        <CreateProjectCard bind:output={newProjectData} />
    {:else}
        <PlusButton
            callback={() => {
                isCreatingProject = true;
            }}
        />
    {/if}
</div>
