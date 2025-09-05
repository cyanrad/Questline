<script lang="ts">
    import {
        getTaskXP,
        getGold,
        projects,
        updateProject,
    } from "../api/Objects";
    import Dropdown from "./Dropdown.svelte";

    let { data = $bindable() } = $props();
    let xp = $derived(getTaskXP(data));
    let gold = $derived(getGold(data));

    let currentlyEditing = $state("");
    let boundVal = $state("");
    let dropdownSelected: boolean = $state(false);

    let dropdownPosition: { x: number; y: number; w: number } | null =
        $state(null);

    $effect(() => {
        if (dropdownSelected) {
            updateProject(data, boundVal);
            dropdownSelected = false;
            currentlyEditing = "";
        }
    });

    function handleInput(e: Event) {
        boundVal = (e.currentTarget as HTMLElement).textContent || "";

        // to handle dynamic changes in size
        if (currentlyEditing == "project") {
            updateDropdownPosition(e, false);
        }
    }

    function initBoundStr() {
        if (currentlyEditing == "title") {
            boundVal = data.title;
        } else if (currentlyEditing == "description") {
            boundVal = data.description;
        } else if (currentlyEditing == "activeEffort") {
            boundVal = data.activeEffort;
        } else if (currentlyEditing == "project") {
            boundVal = data.project.name;
        }
    }

    function updateDropdownPosition(e: Event, isInitial: boolean) {
        const el = e.currentTarget as HTMLElement; // the element with on:click
        const rect = el.getBoundingClientRect();
        dropdownPosition = {
            x: Math.round(rect.left),
            y: Math.round(rect.bottom - (isInitial ? 0 : 8)),
            w: Math.max(Math.round(rect.width + (isInitial ? 7 : 0)), 192),
        };
    }

    function saveInput() {
        if (currentlyEditing == "title") {
            data.title = boundVal;
        } else if (currentlyEditing == "description") {
            data.description = boundVal;
        } else if (currentlyEditing == "activeEffort") {
            data.activeEffort = Number(boundVal);
        } else if (currentlyEditing == "project") {
            updateProject(data, boundVal);
        }
    }
    function focusOnCreate(node) {
        node.focus();

        // Place cursor at the end
        const range = document.createRange();
        const selection = window.getSelection();
        range.selectNodeContents(node);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
    }

    // TODO: this should work even when the element is not focused
    function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            saveInput();
            currentlyEditing = "";
        } else if (e.key === "Escape") {
            e.preventDefault();
            currentlyEditing = "";
        }
    }
</script>

<div
    class="rounded-xl bg-zinc-800 {data.project.category.colorClass.borderClass}
            border-2 flex flex-col text-zinc-300 w-[40vw] p-2 pl-4"
>
    <!-- Text -->
    <div class="text-md font-bold text-emerald-200 flex items-center">
        {#if currentlyEditing != "title"}
            <button
                class="hover:underline hover:cursor-pointer"
                onclick={() => {
                    currentlyEditing = "title";
                    initBoundStr();
                }}
            >
                {data.title}
            </button>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-[2rem] cursor-text"
                use:focusOnCreate
            >
                {data.title}
            </div>
        {/if}
        <div class="ml-1 mr-1">•</div>
        {#if currentlyEditing != "project"}
            <button
                class="hover:underline hover:cursor-pointer"
                onclick={(e) => {
                    currentlyEditing = "project";
                    initBoundStr();
                    updateDropdownPosition(e, true);
                }}
            >
                {data.project.name}
            </button>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-48 cursor-text"
                use:focusOnCreate
            >
                {data.project.name}
            </div>
            {#if dropdownPosition !== null}
                <Dropdown
                    {...dropdownPosition}
                    bind:input={boundVal}
                    bind:dropdownSelected
                />
            {/if}
        {/if}
    </div>

    <div
        class="text-md text-left mb-4 rounded-md cursor-pointer min-h-6"
        onclick={() => {
            currentlyEditing = "description";
            initBoundStr();
        }}
    >
        {#if currentlyEditing != "description"}
            <p class="pl-1 pr-1 hover:underline">{data.description}</p>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 pl-1 pr-1 rounded-md focus:outline-none cursor-text"
                use:focusOnCreate
            >
                {data.description}
            </div>
        {/if}
    </div>

    <!-- Properties -->
    <div class="flex gap-2 mb-2">
        {#each data.propertyValues as property}
            <div
                class="{property.color.textClass} 
                       {property.color.backgroundClass} 
                       p-1 rounded-md text-sm pl-1.5 pr-1.5"
            >
                {property.value}
            </div>
        {/each}
    </div>

    <!-- Effort, Tags, & XP -->
    <div class="flex gap-2 mb-2 items-center">
        <!-- Active Effort -->
        <div class="text-emerald-200 font-bold text-sm">
            {#if currentlyEditing != "activeEffort"}
                <button
                    class="hover:underline hover:cursor-pointer"
                    onclick={() => {
                        currentlyEditing = "activeEffort";
                        initBoundStr();
                    }}
                >
                    {data.activeEffort}m
                </button>
            {:else}
                <div
                    contenteditable="true"
                    oninput={handleInput}
                    onkeydown={handleKeydown}
                    class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-[2rem] cursor-text"
                    use:focusOnCreate
                >
                    {data.activeEffort}
                </div>
            {/if}
            ->
        </div>

        {#each data.subjectPercs as subject}
            <div
                class="bg-zinc-700 text-emerald-200 p-1 rounded-md text-sm pl-1.5 pr-1.5"
            >
                {subject.subject.name}
                {#if subject.percentage != 100}
                    • {subject.percentage}%
                {/if}
                ({xp[subject.subject.name]} xp)
            </div>
        {/each}
        +
        <div
            class="bg-amber-100 text-amber-800 p-1 rounded-md text-sm pl-1.5 pr-1.5"
        >
            {gold}
        </div>
    </div>
</div>
