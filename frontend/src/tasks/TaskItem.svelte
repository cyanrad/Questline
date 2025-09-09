<script lang="ts">
    import { getTaskXP, getGold } from "../api/Objects";
    import ProjectDropdown from "./ProjectDropdown.svelte";
    import PropertyDropdown from "./PropertyDropdown.svelte";
    import SubjectDropdown from "./SubjectDropdown.svelte";

    let { data = $bindable() } = $props();
    let xp = $derived(getTaskXP(data));
    let gold = $derived(getGold(data));

    let currentlyEditing = $state("");
    let boundVal = $state("");
    let dropdownSelected: boolean = $state(false);

    let dropdownPosition: { x: number; y: number; w: number } | null = $state(null);
    let dropdownBoundElement: HTMLElement | null = $state(null);

    let projects = [];
    function updateProject(var1, var2) {}
    function updateProperty(var1, var2, var3) {}
    function updateSubject(var1, var2, var3) {}
    function deleteSubject(var1, var2) {}
    function addSubject(var1, var2) {}

    $effect(() => {
        if (dropdownSelected) {
            if (currentlyEditing == "project") {
                updateProject(data, boundVal);
            } else if (currentlyEditing.split("-")[0] == "property") {
                updateProperty(data, currentlyEditing.split("-")[1], boundVal);
            } else if (currentlyEditing == "subject-add") {
                addSubject(data, boundVal);
            }

            dropdownSelected = false;
            currentlyEditing = "";
        }
    });

    function handleInput(e: Event) {
        boundVal = (e.currentTarget as HTMLElement).textContent || "";

        // to handle dynamic changes in size
        if (currentlyEditing == "project") {
            updateDropdownPositionEvent(e);
        }
    }

    function updateDropdownPosition() {
        const rect = dropdownBoundElement.getBoundingClientRect();

        const style = getComputedStyle(dropdownBoundElement);
        const paddingBottom = parseFloat(style.paddingBottom) || 0;

        dropdownPosition = {
            x: Math.round(rect.left),
            y: Math.round(rect.bottom - paddingBottom),
            w: Math.max(Math.round(rect.width), 192),
        };
    }
    function updateDropdownPositionEvent(e: Event) {
        dropdownBoundElement = e.currentTarget as HTMLElement; // the element with on:click
        updateDropdownPosition();
    }

    function saveInput() {
        if (currentlyEditing == "title") {
            data.title = boundVal;
        } else if (currentlyEditing == "description") {
            data.description = boundVal;
        } else if (currentlyEditing == "activeEffort") {
            data.activeEffort = Number(boundVal);
        } else if (currentlyEditing == "project") {
            updateProject(data, boundVal);
        } else if (currentlyEditing.split("-")[0] == "subject") {
            updateSubject(data, currentlyEditing.split("-")[1], Number(boundVal));
        } else if (currentlyEditing == "subject-add") {
            addSubject(data, boundVal);
        }
    }

    function deleteSubjectButtonPressed() {
        deleteSubject(data, currentlyEditing.split("-")[1]);
        currentlyEditing = "";
    }

    function focusOnCreate(node) {
        node.focus();

        // Place cursor at the end
        const range = document.createRange();
        const selection = window.getSelection();
        range.selectNodeContents(node);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);

        // changes the bound element to this one
        dropdownBoundElement = node as HTMLElement; // the element with on:click
        updateDropdownPosition();
    }

    // TODO: this should work even when the element is not focused
    function handleKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") {
            e.preventDefault();
            saveInput();
            currentlyEditing = "";
        } else if (e.key === "Escape") {
            e.preventDefault();
            currentlyEditing = "";
        }
    }
</script>

<div
    class="rounded-xl bg-zinc-800 {data.project.category.colorClass.borderClass}
            border-2 flex flex-col text-zinc-300 w-[40vw] p-2 pl-4"
>
    <!-- Title -->
    <div class="text-md font-bold text-emerald-200 flex items-center">
        {#if currentlyEditing != "title"}
            <button
                class="hover:text-indigo-300 hover:cursor-pointer"
                onclick={() => {
                    currentlyEditing = "title";
                }}
            >
                {data.title}
            </button>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-[2rem] cursor-text text-indigo-300"
                use:focusOnCreate
            >
                {data.title}
            </div>
        {/if}

        <div class="ml-1 mr-1">•</div>

        <!-- Project -->
        {#if currentlyEditing != "project"}
            <button
                class="hover:text-indigo-300 hover:cursor-pointer"
                onclick={(e) => {
                    currentlyEditing = "project";
                    updateDropdownPositionEvent(e);
                }}
            >
                {data.project.name}
            </button>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-48 cursor-text text-indigo-300"
                use:focusOnCreate
            >
                {data.project.name}
            </div>
            {#if dropdownPosition !== null}
                <ProjectDropdown {...dropdownPosition} bind:input={boundVal} bind:dropdownSelected />
            {/if}
        {/if}

        <div class="bg-amber-100 text-amber-800 p-1 rounded-md text-sm pl-1.5 pr-1.5 m-2 cursor-default">
            {gold}
        </div>
    </div>

    <div
        class="text-md text-left mb-4 rounded-md cursor-pointer min-h-6"
        onclick={() => {
            currentlyEditing = "description";
        }}
    >
        {#if currentlyEditing != "description"}
            <p class="pl-1 pr-1 hover:text-indigo-300">{data.description}</p>
        {:else}
            <div
                contenteditable="true"
                oninput={handleInput}
                onkeydown={handleKeydown}
                class="bg-zinc-900 pl-1 pr-1 rounded-md focus:outline-none cursor-text"
                use:focusOnCreate
            >
                {data.description}
            </div>
        {/if}
    </div>

    <!-- Properties -->
    <div class="flex gap-2 mb-2">
        {#each data.propertyValues as property}
            {#if currentlyEditing != `property-${property.property.name}`}
                <div
                    class="{property.color.textClass} 
                       {property.color.backgroundClass} 
                       p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-pointer hover:bg-indigo-300"
                    onclick={(e) => {
                        currentlyEditing = `property-${property.property.name}`;
                        updateDropdownPositionEvent(e);
                    }}
                >
                    {property.value}
                </div>
            {:else}
                <div
                    class="text-indigo-300 bg-zinc-900 p-1 rounded-md text-sm pl-1.5 pr-1.5 cursor-pointer min-w-48"
                    onclick={(e) => {
                        currentlyEditing = "";
                    }}
                    use:focusOnCreate
                >
                    {property.value}
                </div>
                <PropertyDropdown
                    {...dropdownPosition}
                    selecterProperty={currentlyEditing.split("-")[1]}
                    bind:dropdownSelected
                    bind:input={boundVal}
                />
            {/if}
        {/each}
    </div>

    <!-- Effort, Tags, & XP -->
    <div class="flex gap-2 mb-2 items-center">
        <!-- Active Effort -->
        <div class="text-emerald-200 font-bold text-sm">
            {#if currentlyEditing != "activeEffort"}
                <button
                    class="hover:text-indigo-300 hover:cursor-pointer"
                    onclick={() => {
                        currentlyEditing = "activeEffort";
                    }}
                >
                    {data.activeEffort}m
                </button>
            {:else}
                <div
                    contenteditable="true"
                    oninput={handleInput}
                    onkeydown={handleKeydown}
                    class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-[2rem] cursor-text text-indigo-300"
                    use:focusOnCreate
                >
                    {data.activeEffort}
                </div>
            {/if}

            <!-- -> arrow -->
            {#if data.subjectPercs.length > 0}
                -&gt;
            {/if}
        </div>

        <div class="flex items-center gap-2">
            <!-- Subjects -->
            {#each data.subjectPercs as subject}
                {#if currentlyEditing != `subject-${subject.subject.name}`}
                    <div
                        class="bg-zinc-700 text-emerald-200 p-1 rounded-md text-sm pl-1.5 pr-1.5 hover:text-indigo-300 cursor-pointer"
                        onclick={() => {
                            currentlyEditing = `subject-${subject.subject.name}`;
                        }}
                    >
                        {subject.subject.name}
                        {#if subject.percentage != 100}
                            • {subject.percentage}%
                        {/if}
                        ({xp[subject.subject.name]} xp)
                    </div>
                {:else}
                    <div class="bg-zinc-900 flex items-center rounded-md">
                        <div
                            contenteditable="true"
                            oninput={handleInput}
                            onkeydown={handleKeydown}
                            class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-10 cursor-text text-indigo-300 text-sm"
                            use:focusOnCreate
                        >
                            {subject.percentage}
                        </div>
                        <div
                            class="w-[18px] h-[18px] rounded-full relative cursor-pointer ml-2 rotate-45 group"
                            onclick={() => {
                                deleteSubjectButtonPressed();
                            }}
                        >
                            <div
                                class="bg-red-400 h-[12px] w-[4px] left-[7px] top-[3px] absolute rounded-full group-hover:bg-indigo-300"
                            ></div>
                            <div
                                class="bg-red-400 h-[4px] w-[12px] left-[3px] top-[7px] absolute rounded-full group-hover:bg-indigo-300"
                            ></div>
                        </div>
                    </div>
                {/if}
            {/each}

            <!-- Add subject -->
            {#if currentlyEditing != "subject-add"}
                <div
                    class="bg-emerald-300 w-[18px] h-[18px] rounded-full relative hover:bg-indigo-300 cursor-pointer"
                    onclick={() => {
                        currentlyEditing = "subject-add";
                    }}
                >
                    <div class="bg-zinc-900 h-[12px] w-[4px] left-[7px] top-[3px] absolute rounded-full"></div>
                    <div class="bg-zinc-900 h-[4px] w-[12px] left-[3px] top-[7px] absolute rounded-full"></div>
                </div>
            {:else}
                <div
                    contenteditable="true"
                    oninput={handleInput}
                    onkeydown={handleKeydown}
                    class="bg-zinc-900 rounded-md p-1 focus:outline-none inline-block min-w-48 cursor-text text-indigo-300 text-sm"
                    use:focusOnCreate
                ></div>
                {#if dropdownPosition !== null}
                    <SubjectDropdown {...dropdownPosition} bind:input={boundVal} bind:dropdownSelected />
                {/if}
            {/if}
        </div>
    </div>
</div>
