<script lang="ts">
    // styles
    import "./app.css";

    import Header from "./Header.svelte";
    import TasksPage from "./tasks/TasksPage.svelte";

    let activeTab = $state(1);
    let tasksData = $state([
        {
            category: "Work",
            title: "This Is My First Task",
            project: "Carsforce V2",
            description:
                "The goal of this task is to do a bunch of stuff indeed",
            properties: {
                status: "In Progress",
                priority: "Crucrial",
                urgency: "This Week",
                expectedDuration: "3 Hrs",
            },
        },
        {
            category: "Work",
            title: "This Is My First Task",
            project: "Carsforce V2",
            description:
                "The goal of this task is to do a bunch of stuff indeed",
            properties: {
                status: "In Progress",
                priority: "Crucrial",
                urgency: "This Week",
                expectedDuration: "3 Hrs",
            },
        },
    ]);
</script>

<main>
    <Header {activeTab} />
    <div class="h-8"></div>

    <div class="w-[95vw] mx-auto">
        {#if activeTab == 1}
            <TasksPage {tasksData} />
        {/if}
    </div>
</main>
