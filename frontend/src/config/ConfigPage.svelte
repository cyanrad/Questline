<script lang="ts">
    import { getContext, onDestroy, onMount } from "svelte";

    // components
    import PlusButton from "../components/PlusButton.svelte";
    import TextColorInput from "../components/TextColorInput.svelte";
    import TextInput from "../components/TextInput.svelte";
    import TextDropdownInput from "../components/TextDropdownInput.svelte";
    import ChipClickable from "../components/ChipClickable.svelte";
    import Chip from "../components/Chip.svelte";

    // api
    import { getCategories, postCategory, putCategory } from "../api/Categories";
    import {
        getGlobalCategories,
        getGlobalSubjects,
        pushGlobalCategory,
        updateGlobalCategory,
        pushGlobalSubject,
        getGlobalSubjectById,
        updateGlobalSubject,
    } from "../api/Globals.svelte";
    import { type Subject, type Category } from "../api/Objects";
    import { getSubjectHeirarchy, postSubject, putSubject } from "../api/Subjects";

    const INPUT_NONE = "";
    const INPUT_EDITING_CATEGORY = "category-edit";
    const INPUT_CREATING_CATEGORY = "category-create";
    const INPUT_EDITING_SUBJECT = "subject-edit";
    const INPUT_CREATING_SUBJECT = "subject-create";
    let currentEditId: string | null = $state(null);

    let subjects: Subject[] | null = $derived(getGlobalSubjects());
    let subjectsHierarchy = $derived(getSubjectHeirarchy(subjects));
    let subjectsKV = $derived(
        subjects.map((subject) => ({
            key: subject.id,
            value: subject.name,
        }))
    );
    let categories: Category[] | null = $derived(getGlobalCategories());

    // field inputs
    let currentInput: string = $state(INPUT_NONE);
    let tempInput = $state(null);

    async function saveInput() {
        switch (currentInput) {
            case INPUT_CREATING_CATEGORY:
                if (tempInput.text == "" || tempInput.color == "") return;
                let newCategory = await postCategory({ name: tempInput.text, color: tempInput.color });
                pushGlobalCategory(newCategory);
                break;
            case INPUT_EDITING_CATEGORY:
                if (tempInput.text == "" || tempInput.color == "") return;
                let newCatagory: Category = await putCategory(currentEditId, {
                    name: tempInput.text,
                    color: tempInput.color,
                });
                updateGlobalCategory(newCatagory);
                break;
            case INPUT_CREATING_SUBJECT:
                if (tempInput.subjectName == "") return;
                let newSubject: Subject = await postSubject({
                    name: tempInput.subjectName,
                    parentSubjectId: tempInput.parentID,
                });
                pushGlobalSubject(newSubject);
                break;
            case INPUT_EDITING_SUBJECT:
                if (tempInput.subjectName == "") return;
                let editedSubject: Subject = await putSubject(currentEditId, {
                    name: tempInput.subjectName,
                    parentSubjectId: tempInput.parentID,
                });
                updateGlobalSubject(editedSubject);
                break;
        }
    }

    function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            saveInput();
            currentInput = INPUT_NONE;
            tempInput = null;
        } else if (e.key === "Escape") {
            e.preventDefault();
            currentInput = INPUT_NONE;
            tempInput = null;
        }
    }

    onMount(() => {
        document.addEventListener("keydown", handleKeydown);
    });

    onDestroy(() => {
        document.removeEventListener("keydown", handleKeydown);
    });
</script>

<div class="gap-4 items-center w-[50vw]">
    <!-- Category -->
    <div class="bg-zinc-800 border-emerald-300 border-1 max-w-full flex flex-col grow p-1.5 pl-2 pb-2 mb-4 rounded-xl">
        <h1 class="text-md text-left text-emerald-300 font-bold mb-1">Categories</h1>
        <div class="flex items-center gap-2">
            {#each categories as category}
                {#if currentInput == INPUT_EDITING_CATEGORY && currentEditId == category.id}
                    <TextColorInput bind:tempInput={tempInput.text} bind:colorInput={tempInput.color} />
                {:else}
                    <ChipClickable
                        color={category.color}
                        data={category.name}
                        callback={() => {
                            tempInput = { text: category.name, color: category.color };
                            currentEditId = category.id;
                            currentInput = INPUT_EDITING_CATEGORY;
                        }}
                    />
                {/if}
            {/each}
            {#if currentInput != INPUT_CREATING_CATEGORY}
                <PlusButton
                    callback={() => {
                        tempInput = { text: "", color: "" };
                        currentInput = INPUT_CREATING_CATEGORY;
                    }}
                />
            {:else}
                <TextColorInput bind:tempInput={tempInput.text} bind:colorInput={tempInput.color} />
            {/if}
        </div>
    </div>

    <!-- Subjects -->
    <div class="bg-zinc-800 border-emerald-300 border-1 max-w-full flex flex-col grow p-1.5 pl-2 pb-2 mb-4 rounded-xl">
        <h1 class="text-md text-left text-emerald-300 font-bold mb-1">Subjects</h1>
        <!-- subject list -->
        {#each subjectsHierarchy as subject}
            {#if currentInput == INPUT_EDITING_SUBJECT && currentEditId == subject.id}
                <div class="flex items-center gap-2 mt-1 mb-1">
                    <TextInput bind:tempInput={tempInput.subjectName} minw="108" />
                    <TextDropdownInput
                        bind:formOutput={tempInput.parentID}
                        formPlaceholder={(() => {
                            let temp = getGlobalSubjectById(tempInput.parentID);
                            if (temp !== null) {
                                return temp.name;
                            }
                            return "";
                        })()}
                        minw="108"
                        optionsKV={subjectsKV}
                    />
                </div>
            {:else}
                <div class="flex">
                    {#each subject.parentNames as parent}
                        <div class="mb-1">
                            <Chip color={"inverted"} data={parent} />
                        </div>
                        <span class="text-emerald-300 ml-1 mr-1">-></span>
                    {/each}
                    <div class="mb-1">
                        <ChipClickable
                            color={"inverted"}
                            data={subject.subjectName}
                            callback={() => {
                                tempInput = { subjectName: subject.subjectName, parentID: subject.parentId };
                                currentInput = INPUT_EDITING_SUBJECT;
                                currentEditId = subject.id;
                            }}
                        />
                    </div>
                </div>
            {/if}
        {/each}

        <!-- creating a subject -->
        <div class="flex items-center gap-2 mt-1">
            {#if currentInput != INPUT_CREATING_SUBJECT}
                <PlusButton
                    callback={() => {
                        tempInput = { subjectName: "", parentID: null };
                        currentInput = INPUT_CREATING_SUBJECT;
                    }}
                />
            {:else}
                <TextInput bind:tempInput={tempInput.subjectName} minw="108" />
                <TextDropdownInput
                    bind:formOutput={tempInput.parentID}
                    formPlaceholder=""
                    minw="108"
                    optionsKV={subjectsKV}
                />
            {/if}
        </div>
    </div>
</div>
