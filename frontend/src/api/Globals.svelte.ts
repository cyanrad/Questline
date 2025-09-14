import { type Category, type Subject, type Property, type PropertyValue } from "./Objects";

// API requests
const currentPort = window.location.port || (window.location.protocol === "https:" ? "443" : "80");
export const API_URL = currentPort == "5173" ? "http://localhost:8080" : "";
export function getAPIURI(...segments: string[]) {
    return API_URL + "/" + API_RESOURCE_PATH + "/" + segments.join("/");
}
export const API_RESOURCE_PATH = "resource";

export const CATEGORY_RESOURCE = "categories";
export const SUBJECT_RESOURCE = "subjects";
export const PROPERTY_RESOURCE = "properties";
export const PROPERTY_VALUE_RESOURCE = "property-values";
export const PROJECT_RESOURCE = "projects";
export const TASK_RESOURCE = "tasks";
export const SUBJECT_PERC_RESOURCE = "subject-percs";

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
let GLOBAL_PROPERTIES: Property[] = $state([]);
let GLOBAL_PROPERTY_VALUES: PropertyValue[] = $state([]);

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

export function generateResourceKV(resourceArr) {
    return resourceArr.map((resource) => ({
        key: resource.id,
        value: resource.name || resource.value,
    }));
}

export function generateResourceKVC(resourceArr) {
    return resourceArr.map((resource) => ({
        key: resource.id,
        value: resource.name || resource.value,
        color: resource.color,
    }));
}

// = categories =
export function getGlobalCategories(): Category[] {
    return GLOBAL_CATEGORIES;
}

export function setGlobalCategories(newCategories: Category[]) {
    if (newCategories === null || newCategories.length == 0) {
        GLOBAL_CATEGORIES = [];
    } else {
        GLOBAL_CATEGORIES = newCategories;
    }
}

export function pushGlobalCategory(newCategory: Category) {
    if (newCategory.name == "") {
        throw new Error("unexpected condition in setCategories - categories with no name passed");
    } else if (newCategory.color == "") {
        throw new Error("unexpected condition in setCategories - categories with no color passed");
    }

    GLOBAL_CATEGORIES.push(newCategory);
}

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

export function setGlobalSubjects(newSubjects: Subject[]) {
    if (newSubjects === null || newSubjects.length == 0) {
        GLOBAL_SUBJECTS = [];
    } else {
        GLOBAL_SUBJECTS = newSubjects;
    }
}

export function pushGlobalSubject(newSubject: Subject) {
    if (newSubject.name == "") {
        throw new Error("unexpected condition in setSubjects - subjects with no name passed");
    }

    GLOBAL_SUBJECTS.push(newSubject);
}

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

// = properties =
export function getGlobalProperties(): Property[] {
    return GLOBAL_PROPERTIES;
}

export function setGlobalProperties(newProperties: Property[]) {
    if (newProperties === null || newProperties.length == 0) {
        GLOBAL_PROPERTIES = [];
    } else {
        GLOBAL_PROPERTIES = newProperties;
    }
}

export function pushGlobalProperty(newProperty: Property) {
    if (newProperty.name == "") {
        throw new Error("unexpected condition in setProperties - properties with no name passed");
    }

    GLOBAL_PROPERTIES.push(newProperty);
}

export function updateGlobalProperty(newProperty: Property) {
    if (newProperty.name == "") {
        throw new Error("unexpected condition in updateProperties - properties with no name passed");
    }

    for (let i = 0; i < GLOBAL_PROPERTIES.length; i++) {
        if (GLOBAL_PROPERTIES[i].id == newProperty.id) {
            GLOBAL_PROPERTIES[i] = newProperty;
            return;
        }
    }
    throw new Error("unexpected condition in updateProperties - property was not found");
}

export function getGlobalPropertyById(id: string): Property {
    for (const property of GLOBAL_PROPERTIES) {
        if (property.id == id) {
            return property;
        }
    }

    return null;
}

// = property values =
export function getGlobalPropertyValues(): PropertyValue[] {
    return GLOBAL_PROPERTY_VALUES;
}

export function setGlobalPropertyValues(newValues: PropertyValue[]) {
    if (newValues === null || newValues.length === 0) {
        GLOBAL_PROPERTY_VALUES = [];
    } else {
        GLOBAL_PROPERTY_VALUES = newValues;
    }
}

export function pushGlobalPropertyValue(newValue: PropertyValue) {
    if (newValue.value === "") {
        throw new Error("unexpected condition in pushGlobalPropertyValue - empty value");
    }
    GLOBAL_PROPERTY_VALUES.push(newValue);
}

export function updateGlobalPropertyValue(updatedValue: PropertyValue) {
    if (updatedValue.value === "") {
        throw new Error("unexpected condition in updateGlobalPropertyValue - empty value");
    }

    for (let i = 0; i < GLOBAL_PROPERTY_VALUES.length; i++) {
        if (GLOBAL_PROPERTY_VALUES[i].id === updatedValue.id) {
            GLOBAL_PROPERTY_VALUES[i] = updatedValue;
            return;
        }
    }
    throw new Error("unexpected condition in updateGlobalPropertyValue - value not found");
}

export function getGlobalPropertyValuesByPropertyId(propertyId: string): PropertyValue[] {
    const result: PropertyValue[] = [];
    for (let i = 0; i < GLOBAL_PROPERTY_VALUES.length; i++) {
        const propertyValue = GLOBAL_PROPERTY_VALUES[i];
        if (propertyValue.propertyId == propertyId) {
            result.push(propertyValue);
        }
    }
    return result;
}

export function getGlobalPropertyValueById(id: string): PropertyValue {
    for (const propertyValue of GLOBAL_PROPERTY_VALUES) {
        if (propertyValue.id == id) {
            return propertyValue;
        }
    }

    return null;
}

export function getDefaultProjectPropertyValueIds(): string[] {
    let defaultPropertyValues = [];
    for (const property of getGlobalProperties()) {
        if (property.isProject == true) {
            let propVals = getGlobalPropertyValuesByPropertyId(property.id);
            if (propVals.length > 0) defaultPropertyValues.push(propVals[0].id);
        }
    }
    return defaultPropertyValues;
}
