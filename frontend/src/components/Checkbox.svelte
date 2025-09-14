<script lang="ts">
    import { COLORS } from "../api/Globals.svelte";
    import { type ElementDimensions, getElementDimensions } from "./Util";

    let { tempInput = $bindable() } = $props();
</script>

<div
    class="{tempInput ? 'bg-emerald-300' : 'bg-zinc-900'} rounded-md size-6 relative hover:bg-indigo-300 cursor-pointer"
    onclick={() => {
        tempInput = !tempInput;
    }}
></div>
