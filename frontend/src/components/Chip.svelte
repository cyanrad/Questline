<script lang="ts">
    import { getColorBG } from "../api/Globals.svelte";

    let { color, data } = $props();

    let colorClass: string = $derived.by(() => {
        if (color == "inverted") {
            // special case for specific elements
            return "text-emerald-300 bg-zinc-900";
        } else {
            return `${getColorBG(color)} text-zinc-900`;
        }
    });
</script>

<div class="{colorClass} p-1 rounded-md text-sm pl-1.5 pr-1.5 inline-block cursor-default">
    {data}
</div>
