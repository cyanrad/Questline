<script lang="ts">
    // styles
    import "./app.css";

    import { onMount, setContext } from "svelte";

    // components
    import Header from "./Header.svelte";
    import TasksPage from "./tasks/TasksPage.svelte";

    // api
    import { type Project, type Task } from "./api/Objects";
    import ConfigPage from "./pages/ConfigPage.svelte";
    import ProjectsPage from "./pages/ProjectsPage.svelte";
    import {
        setGlobalCategories,
        setGlobalSubjects,
        setGlobalProperties,
        setGlobalPropertyValues,
    } from "./api/Globals.svelte";
    import { getCategories, getSubjects, getProperties, getPropertyValues } from "./api/Api";

    onMount(async () => {
        setGlobalCategories(await getCategories());
        setGlobalSubjects(await getSubjects());
        setGlobalProperties(await getProperties());
        setGlobalPropertyValues(await getPropertyValues());
    });

    let activeTab: number = $state(2);
    let tasksData: Task[] = $state([]);
    let projectsData: Project[] = $state([]);
</script>

<main>
    <div class="top-0 max-w-full">
        <Header bind:activeTab />
        <div class="h-8"></div>
    </div>

    <div class="w-[95vw] mx-auto flex justify-center">
        {#if activeTab == 1}
            <TasksPage bind:tasksData />
        {:else if activeTab == 2}
            <ProjectsPage bind:projectsData />
        {:else if activeTab == 5}
            <ConfigPage />
        {:else}
            <div></div>
        {/if}
    </div>
</main>
