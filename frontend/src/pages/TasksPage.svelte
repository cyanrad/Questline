<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import PlusButton from "../components/PlusButton.svelte";
    import CreateTaskCard from "./CreateTaskCard.svelte";

    // resource
    import { type Task } from "../api/Objects";
    import {
        getDefaultTaskPropertyValueIds,
        getGlobalTasks,
        pushGlobalTask,
        updateGlobalTask,
    } from "../api/Globals.svelte";

    // api
    import { postTask, putTask } from "../api/Api";
    import TaskCard from "./TaskCard.svelte";
    import { getDefaultTask, getSubjectXps, isTaskValid } from "../api/Transforms";

    // === Variables ===
    // resource
    let tasks: Task[] = $derived(getGlobalTasks());

    // state
    let isCreatingTask = $state(false);
    let isEditingTask = $state(false);
    let currentlyEditingId: string | null = $state(null);
    let tempTaskData: Omit<Task, "id"> = $state(getDefaultTask());

    // === Functions ===
    // to reset the page's input fields state
    function resetState() {
        isCreatingTask = false;
        isEditingTask = false;
        tempTaskData = getDefaultTask();
        currentlyEditingId = null;
    }

    // handling key events such as cancelling an edit or submitting a changes
    async function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            // error conditions, we should not send the request in these cases
            if (!isTaskValid(tempTaskData)) {
                return;
            }

            if (isCreatingTask) {
                // a bit hacky but the subjectPercId here is actually a subjectId
                tempTaskData.subjectPercIds = [String(tempTaskData.subjectPercIds) + "-100"];
                let newTask = await postTask(tempTaskData);
                resetState();
                pushGlobalTask(newTask);
            } else if (isEditingTask) {
                // a bit hacky but the subjectPercId here is actually a subjectId
                tempTaskData.subjectPercIds = [String(tempTaskData.subjectPercIds) + "-100"];
                let newTask = await putTask(currentlyEditingId, tempTaskData);
                resetState();
                updateGlobalTask(newTask);
            } else {
                resetState();
            }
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
    <!-- creating a task -->
    {#if isCreatingTask}
        <CreateTaskCard bind:output={tempTaskData} />
    {:else}
        <PlusButton
            callback={() => {
                isCreatingTask = true;
                isEditingTask = false;
                tempTaskData = getDefaultTask();
                currentlyEditingId = null;
            }}
        />
    {/if}

    <!-- task list -->
    {#each tasks as task, i}
        {#if isEditingTask && currentlyEditingId == task.id}
            <CreateTaskCard input={task} bind:output={tempTaskData} />
        {:else}
            <TaskCard
                input={task}
                editRequestCallback={() => {
                    isEditingTask = true;
                    isCreatingTask = false;
                    tempTaskData = task;
                    currentlyEditingId = task.id;
                }}
            />
        {/if}
    {/each}
</div>
