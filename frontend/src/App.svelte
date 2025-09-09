<script lang="ts">
    // styles
    import "./app.css";

    import { onMount, setContext } from "svelte";

    // components
    import Header from "./Header.svelte";
    import TasksPage from "./tasks/TasksPage.svelte";

    // api
    import { initTestingData, sampleTask, type Task } from "./api/Objects";
    import ConfigPage from "./config/ConfigPage.svelte";
    import { setGlobalCategories } from "./api/Globals.svelte";
    import { getCategories } from "./api/Categories";

    onMount(async () => {
        setGlobalCategories(await getCategories());

        initTestingData();
        tasksData = [sampleTask];
    });

    let activeTab: number = $state(4);
    let tasksData: Task[] | null = $state(null);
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
