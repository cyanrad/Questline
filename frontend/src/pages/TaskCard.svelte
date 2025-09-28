<script lang="ts">
    // components
    import TextInput from "../components/TextInput.svelte";
    import Chip from "../components/Chip.svelte";

    // resources
    import { type PropertyValue, type Task, type Project, type SubjectPerc, type Subject } from "../api/Objects";
    import {
        getGlobalTaskById,
        getGlobalPropertyValueById,
        getGlobalProjectById,
        getManyGlobalPropertyValuesById,
        getManyGlobalSubjectPercsById,
        getManyGlobalSubjectsById,
        getGlobalSubjectById,
        getGlobalSubjectPercs,
        getGlobalSubjects,
    } from "../api/Globals.svelte";
    import { getGold, getTaskXP } from "../api/Transforms";

    // === Variables ===
    // This is for now a read only component until I figure a smarter way to do task interaction
    let { input, editRequestCallback }: { input: Task; editRequestCallback: () => void } = $props();

    // resources
    let project: Project = $derived(getGlobalProjectById(input.projectId));
    let propertyValues: PropertyValue[] = $derived(getManyGlobalPropertyValuesById(input.propertyValueIds));
    let subjectPercs: SubjectPerc[] = $derived(getManyGlobalSubjectPercsById(input.subjectPercIds));
    let subjects: Subject[] = $derived.by(() => {
        let subjectIds: number[] = subjectPercs.map((value) => value.subjectId);
        return getManyGlobalSubjectsById(subjectIds);
    });
    let subjectXp = $derived(getTaskXP(propertyValues, subjectPercs, input.activeEffort));
    let gold = $derived(getGold(propertyValues, input.activeEffort));
</script>

<div class="rounded-xl bg-zinc-800 border-emerald-300 border-2 flex flex-col text-zinc-300 w-[40vw] p-2 pl-4">
    <!-- Title -->
    <div class="text-md font-bold text-emerald-200 flex items-center">
        {project.name}
        <div class="ml-1 mr-1">•</div>
        {input.title}

        <div class="bg-amber-100 text-amber-800 p-1 rounded-md text-sm pl-1.5 pr-1.5 m-2 cursor-default">
            {gold}
        </div>

        <!-- Edit -->
        <div
            class="rounded-full text-sm size-4 bg-amber-200 text-zinc-900 flex justify-center items-center hover:bg-indigo-300 cursor-pointer"
            onclick={editRequestCallback}
        >
            E
        </div>
    </div>

    <!-- desciption -->
    <div class="text-md text-left mb-4 rounded-md cursor-pointer min-h-6">
        {input.description}
    </div>

    <!-- Properties -->
    <div class="flex gap-2 mb-2">
        {#each propertyValues as property}
            <Chip data={property.value} color={property.color} />
        {/each}
    </div>

    <!-- Effort, Tags, & XP -->
    <div class="flex gap-2 mb-2 items-center">
        <!-- Active Effort -->
        <div class="text-emerald-200 font-bold text-sm">
            {input.activeEffort}m
            <!-- "->" arrow -->
            {#if subjectPercs.length > 0}
                -&gt;
            {/if}
        </div>

        <div class="flex items-center gap-2">
            <!-- Subjects -->
            {#each subjectPercs as subjectPerc}
                <Chip
                    color={"inverted"}
                    data={getGlobalSubjectById(subjectPerc.subjectId).name + // yes I know this is not the best way to do it
                        (subjectPerc.percentage !== 100 ? " • " + String(subjectPerc.percentage) + "% " : " • ") +
                        String(subjectXp[subjectPerc.subjectId]) +
                        "xp"}
                />
            {/each}
        </div>
    </div>
</div>
