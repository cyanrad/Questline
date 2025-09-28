<script lang="ts">
    import { onMount, onDestroy } from "svelte";

    // components
    import TextInput from "../components/TextInput.svelte";
    import TextDropdownInput from "../components/TextDropdownInput.svelte";
    import ChipDropdown from "../components/ChipDropdown.svelte";
    import WideTextInput from "../components/WideTextInput.svelte";

    // resources
    import {
        getDefaultTaskPropertyValueIds,
        getGlobalPropertyValueById,
        getGlobalPropertyValuesByPropertyId,
        getGlobalCategories,
        getGlobalCategoryById,
        getGlobalProjects,
        getGlobalSubjects,
        getGlobalProjectById,
        getGlobalSubjectById,
        getGlobalSubjectPercs,
        getGlobalSubjectPercById,
    } from "../api/Globals.svelte";
    import { generateResourceKVC, generateResourceKV } from "../api/Transforms";
    import { type Task } from "../api/Objects";
    import { getSubjectPercs } from "../api/Api";

    // input
    // output: the bindable data that will be modified
    let { input = null, output = $bindable() }: { input?: Omit<Task, "id"> | null; output: Omit<Task, "id"> } =
        $props();

    // resources
    let projectsKV = $derived(generateResourceKV(getGlobalProjects()));
    let subjectKV = $derived(generateResourceKV(getGlobalSubjects()));

    // state
    let initProjectName: string = $derived(input !== null ? getGlobalProjectById(input.projectId).name : "");
    let initSubjectName: string = $derived(
        input !== null ? getGlobalSubjectById(getGlobalSubjectPercById(input.subjectPercIds[0]).subjectId).name : ""
    );

    // TODO: why the fuck are they different
    const textInputMinWidth: string = "178";
    const textDropdownMinWidth: string = "171";

    // TODO: this is exteremly hacky
    // defaulting the subjectpercid to subjectid
    onMount(() => {
        if (output.subjectPercIds.length >= 1) {
            console.log(output.subjectPercIds[0]);
            output.subjectPercIds[0] = getGlobalSubjectPercById(output.subjectPercIds[0]).subjectId;
            console.log(output.subjectPercIds[0]);
        }
    });
</script>

<div class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col p-2 gap-2">
    <!-- title -->
    <TextInput bind:tempInput={output.title} placeholder={"Title"} minw={textInputMinWidth} />

    <!-- project -->
    <TextDropdownInput
        bind:formOutput={output.projectId}
        formPlaceholder={initProjectName}
        optionsKV={projectsKV}
        placeholder={"Project"}
        minw={textDropdownMinWidth}
    />

    <!-- subject -->
    <TextDropdownInput
        bind:formOutput={output.subjectPercIds[0]}
        formPlaceholder={initSubjectName}
        optionsKV={subjectKV}
        placeholder={"subject"}
        minw={textDropdownMinWidth}
    />

    <!-- description -->
    <WideTextInput bind:tempInput={output.description} placeholder={"Description"} />

    <!-- active effort -->
    <TextInput bind:tempInput={output.activeEffort} placeholder={"Active Effort"} minw={textInputMinWidth} />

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
