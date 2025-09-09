import { type Category, type Subject } from "./Objects";

// API requests
const currentPort = window.location.port || (window.location.protocol === "https:" ? "443" : "80");
export const API_URL = currentPort == "5173" ? "http://localhost:8080" : "";
export function joinURLPath(...segments) {
    return segments.join("/");
}

export const CATEGORY_RESOURCE = "categories";
export const SUBJECT_RESOURCE = "subjects";

// Util internal functions
export function handleFetchFailError(resource: string, response: Response) {
    if (!response.ok) {
        throw new Error(`fetching ${resource} failed: ${response.status}`);
    }
}

// === Glob Vars ===
// Data that's global to the entire project, to avoid var drilling
// It's absolutely fucking forbidden to modify this directly, but reading is fine due to $state() event convenience
// note to self never make a glob null please
export const COLORS: string[] = ["zinc", "orange", "amber", "green", "teal", "cyan", "blue", "purple", "pink", "rose"];
let GLOBAL_CATEGORIES: Category[] = $state([]);
let GLOBAL_SUBJECTS: Subject[] = $state([]);

// === Glob Funcs ===
// glob functinos to limit interactions with the global vars
// these functions are best invoked in visible places such as App.svelte onMount and are best not be used inside one off functions
// and yes I'm reassigning the variable to iteself a couple of times, no I'm not an idiot this is just how the wonderful svelte reactivity works :)
// nvm I'm a fucking idiot, I just wasn't calling the function like a fucking pleb. keeping this comment cuz it's funny

// = colors =
// used to dynamically generate bg for tag like UI
// doing it here becuase it's really akward to concat in the class str and usually messes up the LSP
export function getColorBG(color: string) {
    return `bg-${color}-200`;
}

// = categories =
export function getGlobalCategories(): Category[] {
    return GLOBAL_CATEGORIES;
}

// invoked only at the start of the program
export function setGlobalCategories(newCategories: Category[]) {
    if (newCategories === null || newCategories.length == 0) {
        GLOBAL_CATEGORIES = [];
    } else {
        GLOBAL_CATEGORIES = newCategories;
    }
}

// invoked only when a new category is created
export function pushGlobalCategory(newCategory: Category) {
    if (newCategory.name == "") {
        throw new Error("unexpected condition in setCategories - categories with no name passed");
    } else if (newCategory.color == "") {
        throw new Error("unexpected condition in setCategories - categories with no color passed");
    }

    GLOBAL_CATEGORIES.push(newCategory);
}

// invoked only when a new category is created
export function updateGlobalCategory(newCategory: Category) {
    if (newCategory.name == "") {
        throw new Error("unexpected condition in updateCategories - categories with no name passed");
    } else if (newCategory.color == "") {
        throw new Error("unexpected condition in updateCategories - categories with no color passed");
    }

    for (let i = 0; i < GLOBAL_CATEGORIES.length; i++) {
        if (GLOBAL_CATEGORIES[i].id == newCategory.id) {
            GLOBAL_CATEGORIES[i] = newCategory;
            return;
        }
    }
    throw new Error("unexpected condition in updateCategories - catagory was not found");
}

// = subjects =
export function getGlobalSubjects(): Subject[] {
    return GLOBAL_SUBJECTS;
}

export function getGlobalSubjectById(id: string): Subject {
    for (const subject of GLOBAL_SUBJECTS) {
        if (subject.id == id) {
            return subject;
        }
    }

    return null;
}

// invoked only at the start of the program
export function setGlobalSubjects(newSubjects: Subject[]) {
    if (newSubjects === null || newSubjects.length == 0) {
        GLOBAL_SUBJECTS = [];
    } else {
        GLOBAL_SUBJECTS = newSubjects;
    }
}

// invoked only when a new subject is created
export function pushGlobalSubject(newSubject: Subject) {
    if (newSubject.name == "") {
        throw new Error("unexpected condition in setSubjects - subjects with no name passed");
    }

    GLOBAL_SUBJECTS.push(newSubject);
}

// invoked only when a new subject is created
export function updateGlobalSubject(newSubject: Subject) {
    if (newSubject.name == "") {
        throw new Error("unexpected condition in updateSubjects - subjects with no name passed");
    }

    for (let i = 0; i < GLOBAL_SUBJECTS.length; i++) {
        if (GLOBAL_SUBJECTS[i].id == newSubject.id) {
            GLOBAL_SUBJECTS[i] = newSubject;
            return;
        }
    }
    throw new Error("unexpected condition in updateSubjects - subject was not found");
}
