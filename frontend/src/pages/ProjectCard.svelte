<script lang="ts">
    // components
    import TextInput from "../components/TextInput.svelte";
    import Chip from "../components/Chip.svelte";

    // resources
    import { type PropertyValue, type Category, type Project } from "../api/Objects";
    import { getGlobalCategoryById, getGlobalProjectById, getGlobalPropertyValueById } from "../api/Globals.svelte";

    // === Variables ===
    // This is for now a read only component until I figure a smarter way to do project interaction
    let { input, editRequestCallback }: { input: Project; editRequestCallback: () => void } = $props();

    // resources
    let category: Category = $derived(getGlobalCategoryById(input.categoryId));
    let propertyValues: PropertyValue[] = $derived.by(() => {
        if (input.propertyValueIds !== undefined && input.propertyValueIds !== null) {
            return input.propertyValueIds.map((propertyValueId) => getGlobalPropertyValueById(propertyValueId));
        } else {
            return [];
        }
    });
</script>

<div class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col text-zinc-300 w-[20vw] p-2 pl-4">
    <div class="text-md font-bold text-emerald-200 flex items-center mb-2">
        <!-- Category -->
        <Chip color={category.color} data={category.name} />
        <div class="ml-1 mr-1">•</div>

        <!-- Title -->
        {input.name}
        <div class="ml-1 mr-1 cursor-default">•</div>

        <!-- Edit -->
        <div
            class="rounded-full text-sm size-4 bg-amber-200 text-zinc-900 flex justify-center items-center hover:bg-indigo-300 cursor-pointer"
            onclick={editRequestCallback}
        >
            E
        </div>
    </div>

    <div class="flex items-center gap-1">
        {#each propertyValues as propertyValue}
            <Chip color={propertyValue.color} data={propertyValue.value} />
        {/each}
    </div>
</div>
