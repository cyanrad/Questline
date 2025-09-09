<script lang="ts">
    import { onMount } from "svelte";
    import { COLORS } from "../api/Globals.svelte";
    import { type ElementDimensions, getElementDimensions } from "./Util";

    let { tempInput = $bindable() } = $props();
    let dropdownToggled: boolean = $state(false);

    function getDropdownToggleColor(): string {
        let color: string;
        if (dropdownToggled) {
            color = "bg-indigo-300";
        } else if (tempInput != "") {
            color = "bg-" + tempInput + "-300";
        } else {
            color = "bg-emerald-300";
        }
        return color;
    }
</script>

<div class="bg-zinc-900 rounded-md size-6 relative">
    <!-- colorpciker toggle button -->
    <div
        class="{getDropdownToggleColor()} hover:bg-indigo-300 rounded-full size-4 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer"
        onclick={() => (dropdownToggled = !dropdownToggled)}
    ></div>

    <!-- colorpicker dropdown -->
    {#if dropdownToggled}
        <div
            class="absolute bg-zinc-900 top-6 left-1/2 -translate-x-1/2 rounded-md border-2 border-indigo-300 grid grid-cols-5 gap-x-5 pr-8"
        >
            {#each COLORS as color}
                <div
                    class="rounded-full size-4 ml-2 mr-2 mt-1 mb-1 {'bg-' + color + '-300'}
                    cursor-pointer hover:border-2 {'border-' + color + '-500'}"
                    onclick={() => {
                        tempInput = color;
                        dropdownToggled = !dropdownToggled;
                    }}
                ></div>
            {/each}
        </div>
    {/if}
</div>
