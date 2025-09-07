<script lang="ts">
    // styles
    import './app.css';

    // components
    import Header from './Header.svelte';
    import TasksPage from './tasks/TasksPage.svelte';

    // api
    import { sampleTask, type Task } from './api/Objects';

    let activeTab: number = $state(1);
    let tasksData: Task[] = $state([sampleTask]);
</script>

<main>
    <div class="sticky top-0 max-w-full">
        <Header bind:activeTab />
        <div class="h-8"></div>
    </div>

    <div class="w-[95vw] mx-auto">
        {#if activeTab == 1}
            <TasksPage bind:tasksData />
        {:else}
            <div></div>
        {/if}
    </div>
</main>
