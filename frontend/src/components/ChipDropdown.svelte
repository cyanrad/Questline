<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // resources
    import { getColorBG } from "../api/Globals.svelte";

    // components
    import ChipClickable from "./ChipClickable.svelte";

    // === variables ===
    // Props
    let {
        color,
        input,
        output = $bindable<string>(),
        optionsKVC,
    }: {
        color: string;
        input: string;
        output?: string;
        optionsKVC: { key: string; value: string; color: string }[];
    } = $props();

    // State
    let chipText: string = $state(input);
    let isDropdownOpen: boolean = $state(false);
    let colorClass: string = $derived.by(() => {
        if (color === "inverted") {
            return "text-emerald-300 bg-zinc-900 hover:text-indigo-300";
        } else if (isDropdownOpen && optionsKVC.length > 0) {
            return "text-indigo-300 bg-zinc-900";
        } else {
            return `${getColorBG(color)} text-zinc-900 hover:bg-indigo-300`;
        }
    });

    // HTML
    let container: HTMLDivElement | null = null;

    // === functions ===
    // Handling mouse events to turn on and off the dropdown
    const onDocMouseDown = (e: MouseEvent) => {
        const target = e.target as Node | null;
        if (!container?.contains(target)) {
            isDropdownOpen = false;
        }
    };

    onMount(() => {
        document.addEventListener("mousedown", onDocMouseDown);
    });

    onDestroy(() => {
        document.removeEventListener("mousedown", onDocMouseDown);
    });

    // HTML event handlers
    function openDropdown() {
        isDropdownOpen = true;
    }

    function chooseOption(option: { key: string; value: string; color: string }) {
        output = option.key;
        chipText = option.value;
        color = option.color;
        isDropdownOpen = false;
    }
</script>

<div class="flex flex-col relative inline-block" bind:this={container}>
    <!-- chip -->
    <div
        class="{colorClass} p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-pointer inline-block select-none"
        on:mousedown|preventDefault={openDropdown}
    >
        {chipText}
    </div>

    <!-- dropdown -->
    {#if isDropdownOpen && optionsKVC.length > 0}
        <div
            class="absolute bg-zinc-900 rounded-md overflow-clip whitespace-nowrapp p-1 flex flex-col z-1 top-8 border-2 border-indigo-300 gap-y-1"
            on:mousedown|stopPropagation
        >
            {#each optionsKVC as option}
                <ChipClickable data={option.value} color={option.color} callback={() => chooseOption(option)} />
            {/each}
        </div>
    {/if}
</div>
