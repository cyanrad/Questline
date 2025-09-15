<script lang="ts">
    import { onMount, setContext } from "svelte";

    // styles
    import "./app.css";

    // components
    import Header from "./Header.svelte";
    import TasksPage from "./tasks/TasksPage.svelte";
    import ConfigPage from "./pages/ConfigPage.svelte";
    import ProjectsPage from "./pages/ProjectsPage.svelte";

    // resources
    import { type Project, type Task } from "./api/Objects";
    import {
        setGlobalCategories,
        setGlobalSubjects,
        setGlobalProperties,
        setGlobalPropertyValues,
        setGlobalProjects,
    } from "./api/Globals.svelte";

    // api
    import { getCategories, getSubjects, getProperties, getPropertyValues, getProjects } from "./api/Api";

    // === Variables ===
    // status
    let activeTab: number = $state(2);
    let tasksData: Task[] = $state([]);
    let isReady: boolean = $state(false);

    // === Functions ===
    onMount(async () => {
        setGlobalCategories(await getCategories());
        setGlobalSubjects(await getSubjects());
        setGlobalProperties(await getProperties());
        setGlobalPropertyValues(await getPropertyValues());
        setGlobalProjects(await getProjects());
        isReady = true;
    });
</script>

<main>
    <div class="top-0 max-w-full">
        <Header bind:activeTab />
        <div class="h-8"></div>
    </div>

    <div class="w-[95vw] mx-auto flex justify-center">
        {#if isReady}
            {#if activeTab == 1}
                <TasksPage bind:tasksData />
            {:else if activeTab == 2}
                <ProjectsPage />
            {:else if activeTab == 5}
                <ConfigPage />
            {:else}
                <div></div>
            {/if}
        {/if}
    </div>
</main>
