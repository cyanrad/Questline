<script lang="ts">
    import { onMount, setContext } from "svelte";

    // styles
    import "./app.css";

    // components
    import Header from "./Header.svelte";
    import TasksPage from "./pages/TasksPage.svelte";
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
        setGlobalTasks,
        setGlobalSubjectPercs,
        getGlobalProjects,
    } from "./api/Globals.svelte";

    // api
    import {
        getCategories,
        getSubjects,
        getProperties,
        getPropertyValues,
        getProjects,
        getTasks,
        getSubjectPercs,
    } from "./api/Api";
    import { getSubjectXps } from "./api/Transforms";
    import LevelsPage from "./pages/LevelsPage.svelte";

    // === Variables ===
    // status
    let activeTab: number = $state(5);
    let tasksData: Task[] = $state([]);
    let isReady: boolean = $state(false);

    // === Functions ===
    onMount(async () => {
        setGlobalCategories(await getCategories());
        setGlobalSubjects(await getSubjects());
        setGlobalProperties(await getProperties());
        setGlobalPropertyValues(await getPropertyValues());
        setGlobalProjects(await getProjects());
        setGlobalTasks(await getTasks());
        setGlobalSubjectPercs(await getSubjectPercs());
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
                <TasksPage />
            {:else if activeTab == 2}
                <ProjectsPage />
            {:else if activeTab == 3}
                <LevelsPage />
            {:else if activeTab == 5}
                <ConfigPage />
            {:else}
                <div></div>
            {/if}
        {/if}
    </div>
</main>
