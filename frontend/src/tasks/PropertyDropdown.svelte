<script lang="ts">
    import {
        projects,
        type PropertyValue,
        propertyValues,
    } from "../api/Objects";

    let {
        x,
        y,
        w,
        selecterProperty,
        input = $bindable(),
        dropdownSelected = $bindable(),
    } = $props();

    let options = $derived.by(() =>
        propertyValues.filter((p) => p.property.name === selecterProperty),
    );
</script>

<div
    class="fixed absolute bg-zinc-900 rounded-b-md overflow-clip whitespace-nowrapp p-1 flex flex-col gap-1"
    style="left: {x}px; top: {y}px; width: {w}px"
>
    {#each options as option}
        <div
            class="font-normal text-sm hover:bg-indigo-300 cursor-pointer text-zinc-950 pl-2 pr-2 rounded-md
                    {option.color.backgroundClass}"
            onclick={() => {
                input = option.value;
                dropdownSelected = true;
            }}
        >
            {option.value}
        </div>
    {/each}
</div>
