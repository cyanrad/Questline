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
    import {
        postCategory,
        putCategory,
        postProperty,
        putProperty,
        postPropertyValue,
        putPropertyValue,
        postSubject,
        putSubject,
    } from "../api/Api";

    import { getSubjectHeirarchy } from "../api/Transforms";

    // resources
    import {
        getGlobalCategories,
        getGlobalSubjects,
        pushGlobalCategory,
        updateGlobalCategory,
        pushGlobalSubject,
        getGlobalSubjectById,
        updateGlobalSubject,
        pushGlobalProperty,
        updateGlobalProperty,
        setGlobalProperties,
        getGlobalProperties,
        updateGlobalPropertyValue,
        setGlobalPropertyValues,
        getGlobalPropertyValues,
        getGlobalPropertyValuesByPropertyId,
        pushGlobalPropertyValue,
    } from "../api/Globals.svelte";
    import { type Subject, type Category, type Property, type PropertyValue } from "../api/Objects";
    import Checkbox from "../components/Checkbox.svelte";

    const INPUT_NONE = "";
    const INPUT_EDITING_CATEGORY = "category-edit";
    const INPUT_CREATING_CATEGORY = "category-create";
    const INPUT_EDITING_SUBJECT = "subject-edit";
    const INPUT_CREATING_SUBJECT = "subject-create";
    const INPUT_EDITING_PROPERTY = "property-edit";
    const INPUT_CREATING_PROPERTY = "property-create";
    const INPUT_EDITING_PROPERTY_VALUE = "property-value-edit";
    const INPUT_CREATING_PROPERTY_VALUE = "property-value-create";
    let currentEditId: string | null = $state(null);

    let subjects: Subject[] | null = $derived(getGlobalSubjects());
    let subjectsHierarchy = $derived(getSubjectHeirarchy(subjects));
    let subjectsKV = $derived(
        subjects.map((subject) => ({
            key: subject.id,
            value: subject.name,
        }))
    );
    let categories: Category[] = $derived(getGlobalCategories());
    let properties: Property[] = $derived(getGlobalProperties());

    // field inputs
    let currentInput: string = $state(INPUT_NONE);
    let tempInput = $state(null);

    // TODO: for the love of god make this smaller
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
            case INPUT_CREATING_PROPERTY:
                if (tempInput.name == "") return;
                let newProperty = await postProperty(tempInput);
                pushGlobalProperty(newProperty);
                break;
            case INPUT_EDITING_PROPERTY:
                if (tempInput.name == "") return;
                let editedProperty: Property = await putProperty(currentEditId, tempInput);
                updateGlobalProperty(editedProperty);
                break;
            case INPUT_CREATING_PROPERTY_VALUE:
                if (
                    tempInput.value == "" ||
                    tempInput.priority < 0 ||
                    tempInput.propertyId == "" ||
                    tempInput.color == "" ||
                    tempInput.xpModifier < 0
                ) {
                    return;
                }

                let newPropertyValue = await postPropertyValue(tempInput);
                pushGlobalPropertyValue(newPropertyValue);
                break;
            case INPUT_EDITING_PROPERTY_VALUE:
                if (
                    tempInput.value == "" ||
                    tempInput.priority < 0 ||
                    tempInput.propertyId == "" ||
                    tempInput.color == "" ||
                    tempInput.xpModifier < 0
                ) {
                    return;
                }

                let editedPropertyValue: PropertyValue = await putPropertyValue(currentEditId, tempInput);
                updateGlobalPropertyValue(editedPropertyValue);
                break;
        }
    }

    function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            saveInput();
            currentInput = INPUT_NONE;
            tempInput = null;
            currentEditId = "";
        } else if (e.key === "Escape") {
            e.preventDefault();
            currentInput = INPUT_NONE;
            tempInput = null;
            currentEditId = "";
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

    <!-- Properties -->
    <div class="bg-zinc-800 border-emerald-300 border-1 max-w-full flex flex-col grow p-1.5 pl-2 pb-2 mb-4 rounded-xl">
        <h1 class="text-md text-left text-emerald-300 font-bold mb-1">Properties</h1>

        <div class="flex flex-col gap-y-1">
            {#each properties as property}
                <div class="flex items-center gap-2">
                    {#if currentInput == INPUT_EDITING_PROPERTY && currentEditId == property.id}
                        <TextInput bind:tempInput={tempInput.name} minw="108" />
                        <Checkbox bind:tempInput={tempInput.isProject} />
                    {:else}
                        <ChipClickable
                            color={"inverted"}
                            data={property.name}
                            callback={() => {
                                tempInput = { name: property.name, isProject: property.isProject };
                                currentInput = INPUT_EDITING_PROPERTY;
                                currentEditId = property.id;
                            }}
                        />
                    {/if}

                    <!-- Property Values -->
                    <!-- Create Property Values -->
                    {#if currentInput != INPUT_CREATING_PROPERTY_VALUE || currentEditId != property.id}
                        <PlusButton
                            callback={() => {
                                tempInput = {
                                    value: "",
                                    priority: "",
                                    propertyId: property.id,
                                    color: "",
                                    xpModifier: "1",
                                    isComplete: false,
                                };
                                currentInput = INPUT_CREATING_PROPERTY_VALUE;
                                currentEditId = property.id;
                            }}
                        />
                    {/if}

                    <div class="text-emerald-300 font-bold">-></div>
                    <!-- Edit Property Values -->
                    {#each getGlobalPropertyValuesByPropertyId(property.id) as propertyValue}
                        <ChipClickable
                            color={propertyValue.color}
                            data={`${propertyValue.value} (${propertyValue.priority}) * ${propertyValue.xpModifier}`}
                            callback={() => {
                                tempInput = {
                                    value: propertyValue.value,
                                    priority: propertyValue.priority,
                                    propertyId: property.id,
                                    color: propertyValue.color,
                                    xpModifier: propertyValue.xpModifier,
                                    isComplete: propertyValue.isComplete,
                                };
                                currentInput = INPUT_EDITING_PROPERTY_VALUE;
                                currentEditId = propertyValue.id;
                            }}
                        />
                    {/each}
                </div>
                {#if (currentInput == INPUT_CREATING_PROPERTY_VALUE || currentInput == INPUT_EDITING_PROPERTY_VALUE) && tempInput.propertyId == property.id}
                    <div class="flex gap-x-2 mt-1 items-center">
                        <TextColorInput bind:tempInput={tempInput.value} bind:colorInput={tempInput.color} />
                        <TextInput bind:tempInput={tempInput.priority} />
                        <TextInput bind:tempInput={tempInput.xpModifier} />
                        <Checkbox bind:tempInput={tempInput.isComplete} />
                    </div>
                {/if}
            {/each}
        </div>

        <!-- creating a property -->
        <div class="flex items-center gap-2 mt-1">
            {#if currentInput != INPUT_CREATING_PROPERTY}
                <PlusButton
                    callback={() => {
                        tempInput = { name: "", isProject: false };
                        currentInput = INPUT_CREATING_PROPERTY;
                    }}
                />
            {:else}
                <TextInput bind:tempInput={tempInput.name} minw="108" />
                <Checkbox bind:tempInput={tempInput.isProject} />
            {/if}
        </div>
    </div>
</div>
