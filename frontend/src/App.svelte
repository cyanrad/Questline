<script lang="ts">
    // styles
    import "./app.css";

    import { onMount, setContext } from "svelte";

    // components
    import Header from "./Header.svelte";
    import TasksPage from "./tasks/TasksPage.svelte";

    // api
    import { type Task } from "./api/Objects";
    import ConfigPage from "./config/ConfigPage.svelte";
    import {
        setGlobalCategories,
        setGlobalSubjects,
        setGlobalProperties,
        setGlobalPropertyValues,
    } from "./api/Globals.svelte";
    import { getCategories } from "./api/Categories";
    import { getSubjects } from "./api/Subjects";
    import { getProperties } from "./api/Properties";
    import { getPropertyValues } from "./api/PropertyValues";

    onMount(async () => {
        setGlobalCategories(await getCategories());
        setGlobalSubjects(await getSubjects());
        setGlobalProperties(await getProperties());
        setGlobalPropertyValues(await getPropertyValues());
    });

    let activeTab: number = $state(4);
    let tasksData: Task[] = $state([]);
</script>

<main>
    <div class="top-0 max-w-full">
        <Header bind:activeTab />
        <div class="h-8"></div>
    </div>

    <div class="w-[95vw] mx-auto flex justify-center">
        {#if activeTab == 1}
            <TasksPage bind:tasksData />
        {:else if activeTab == 4}
            <ConfigPage />
        {:else}
            <div></div>
        {/if}
    </div>
</main>
