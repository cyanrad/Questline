<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import TextInput from "../components/TextInput.svelte";
    import TextDropdownInput from "../components/TextDropdownInput.svelte";
    import ChipDropdown from "../components/ChipDropdown.svelte";

    // resources
    import {
        getDefaultProjectPropertyValueIds,
        getGlobalPropertyValueById,
        getGlobalPropertyValuesByPropertyId,
        getGlobalCategories,
    } from "../api/Globals.svelte";
    import { generateResourceKVC, generateResourceKV } from "../api/Transforms";
    import { type Project } from "../api/Objects";

    // output: the bindable data that will be modified
    let { output = $bindable<Omit<Project, "id">>() } = $props();

    // resources
    let categoriesKV = $derived(generateResourceKV(getGlobalCategories()));

    // TODO: why the fuck are they different
    const textInputMinWidth: string = "178";
    const textDropdownMinWidth: string = "171";

    onMount(() => {
        output = {
            name: "",
            categoryId: "",
            propertyValueIds: getDefaultProjectPropertyValueIds(),
        };
    });
</script>

<div class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col p-2 gap-2">
    <!-- title -->
    <TextInput bind:tempInput={output.name} placeholder={"Title"} minw={textInputMinWidth} />

    <!-- category -->
    <TextDropdownInput
        bind:formOutput={output.categoryId}
        placeholder={"Category"}
        optionsKV={categoriesKV}
        minw={textDropdownMinWidth}
    />

    <!-- properties -->
    <h2 class="text-md text-emerald-300 font-bold mt-2">Properties</h2>
    <div class="flex gap-1">
        {#each output.propertyValueIds.map(getGlobalPropertyValueById) as propertyValue, i}
            <!-- probably not the best way to do this -->
            <div>
                <ChipDropdown
                    color={propertyValue.color}
                    input={propertyValue.value}
                    bind:output={output.propertyValueIds[i]}
                    optionsKVC={generateResourceKVC(getGlobalPropertyValuesByPropertyId(propertyValue.propertyId))}
                />
            </div>
        {/each}
    </div>
</div>
