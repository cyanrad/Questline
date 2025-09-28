// resources
import {
    type Category,
    type Subject,
    type Property,
    type PropertyValue,
    type Project,
    type Task,
    type SubjectPerc,
} from "./Objects";

// === Variables ===
// Data that's global to the entire project, to avoid var drilling
// It's absolutely fucking forbidden to modify or read this directly

// = Resource Names =
// resource names as consistent between both backend and frontend
export const COLORS: string[] = ["zinc", "orange", "amber", "green", "teal", "cyan", "blue", "purple", "pink", "rose"];
export const CATEGORY_RESOURCE = "categories";
export const SUBJECT_RESOURCE = "subjects";
export const PROPERTY_RESOURCE = "properties";
export const PROPERTY_VALUE_RESOURCE = "property-values";
export const PROJECT_RESOURCE = "projects";
export const TASK_RESOURCE = "tasks";
export const SUBJECT_PERC_RESOURCE = "subject-percs";

export const XP_PER_LEVEL: number = 2000;

// = Global Resource States =
// note to self never make a glob null please
let GLOBAL_CATEGORIES: Category[] = $state([]);
let GLOBAL_SUBJECTS: Subject[] = $state([]);
let GLOBAL_PROPERTIES: Property[] = $state([]);
let GLOBAL_PROPERTY_VALUES: PropertyValue[] = $state([]);
let GLOBAL_PROJECTS: Project[] = $state([]);
let GLOBAL_TASKS: Task[] = $state([]);
let GLOBAL_SUBJECT_PERCS: SubjectPerc[] = $state([]);

// = Resource Registery =
// useful for dealing with the generic functions
const RESOURCE_REGISTRY = new Map<string, any[]>();
RESOURCE_REGISTRY.set(CATEGORY_RESOURCE, GLOBAL_CATEGORIES);
RESOURCE_REGISTRY.set(SUBJECT_RESOURCE, GLOBAL_SUBJECTS);
RESOURCE_REGISTRY.set(PROPERTY_RESOURCE, GLOBAL_PROPERTIES);
RESOURCE_REGISTRY.set(PROPERTY_VALUE_RESOURCE, GLOBAL_PROPERTY_VALUES);
RESOURCE_REGISTRY.set(PROJECT_RESOURCE, GLOBAL_PROJECTS);
RESOURCE_REGISTRY.set(TASK_RESOURCE, GLOBAL_TASKS);
RESOURCE_REGISTRY.set(SUBJECT_PERC_RESOURCE, GLOBAL_SUBJECT_PERCS);

// === Functions ===
// glob functions to limit interactions with the global vars
// these functions are best invoked in visible places such as App.svelte onMount and are best not be used inside one off functions
// and yes I'm reassigning the variable to iteself a couple of times, no I'm not an idiot this is just how the wonderful svelte reactivity works :)
// nvm I'm a fucking idiot, I just wasn't calling the function like a fucking pleb. keeping this comment cuz it's funny

// = validation =
// just checks to make sure shit doesn't go south, these are also implemented on the backend but you never know
const VALIDATION_RULES = {
    [CATEGORY_RESOURCE]: (item: Category) => {
        if (item.name === "") throw new Error(`unexpected condition in ${CATEGORY_RESOURCE} - name cannot be empty`);
        if (item.color === "") throw new Error(`unexpected condition in ${CATEGORY_RESOURCE} - color cannot be empty`);
    },
    [SUBJECT_RESOURCE]: (item: Subject) => {
        if (item.name === "") throw new Error(`unexpected condition in ${SUBJECT_RESOURCE} - name cannot be empty`);
    },
    [PROPERTY_RESOURCE]: (item: Property) => {
        if (item.name === "") throw new Error(`unexpected condition in ${PROPERTY_RESOURCE} - name cannot be empty`);
    },
    [PROPERTY_VALUE_RESOURCE]: (item: PropertyValue) => {
        if (item.value === "")
            throw new Error(`unexpected condition in ${PROPERTY_VALUE_RESOURCE} - value cannot be empty`);
    },
    [PROJECT_RESOURCE]: (item: Project) => {
        if (item.name === "") throw new Error(`unexpected condition in ${PROJECT_RESOURCE} - name cannot be empty`);
    },
    [TASK_RESOURCE]: (item: Task) => {
        if (item.title === "") throw new Error(`unexpected condition in ${TASK_RESOURCE} - title cannot be empty`);
    },
    [SUBJECT_PERC_RESOURCE]: (item: SubjectPerc) => {
        if (!item.taskId) throw new Error(`unexpected condition in ${SUBJECT_PERC_RESOURCE} - taskId cannot be empty`);
        if (!item.subjectId)
            throw new Error(`unexpected condition in ${SUBJECT_PERC_RESOURCE} - subjectId cannot be empty`);
    },
};

// = Generic Functions =
export function getResource<T>(resourceType: string): T[] {
    const resource = RESOURCE_REGISTRY.get(resourceType);
    if (!resource) {
        throw new Error(`Unknown resource type: ${resourceType}`);
    }
    return resource as T[];
}

export function getResourceById<T extends { id: number }>(resourceType: string, id: number): T | null {
    const resource = getResource<T>(resourceType);
    for (const item of resource) {
        if (item.id === id) {
            return item;
        }
    }
    return null;
}

export function getManyResourcesById<T extends { id: number }>(resourceType: string, ids: number[]): T[] {
    const resource = getResource<T>(resourceType);
    const idSet = new Set(ids);
    return resource.filter((item) => idSet.has(item.id));
}

export function setResource<T>(resourceType: string, newItems: T[]) {
    const resource = RESOURCE_REGISTRY.get(resourceType);
    if (!resource) {
        throw new Error(`Unknown resource type: ${resourceType}`);
    }

    if (newItems === null || newItems.length === 0) {
        resource.length = 0; // Clear the array while maintaining reactivity
    } else {
        resource.length = 0;
        resource.push(...newItems);
    }
}

export function pushResource<T>(resourceType: string, newItem: T) {
    const resource = RESOURCE_REGISTRY.get(resourceType);
    if (!resource) {
        throw new Error(`Unknown resource type: ${resourceType}`);
    }

    const validator = VALIDATION_RULES[resourceType];
    if (validator) {
        validator(newItem);
    }

    resource.push(newItem);
}

export function updateResource<T extends { id: number }>(resourceType: string, updatedItem: T) {
    const resource = RESOURCE_REGISTRY.get(resourceType);
    if (!resource) {
        throw new Error(`Unknown resource type: ${resourceType}`);
    }

    const validator = VALIDATION_RULES[resourceType];
    if (validator) {
        validator(updatedItem);
    }

    for (let i = 0; i < resource.length; i++) {
        if (resource[i].id === updatedItem.id) {
            resource[i] = updatedItem;
            return;
        }
    }
    throw new Error(`unexpected condition in update${resourceType} - item was not found`);
}

// = Implementations =
// = Categories =
export function getGlobalCategories(): Category[] {
    return getResource<Category>(CATEGORY_RESOURCE);
}

export function setGlobalCategories(newCategories: Category[]) {
    setResource<Category>(CATEGORY_RESOURCE, newCategories);
}

export function pushGlobalCategory(newCategory: Category) {
    pushResource<Category>(CATEGORY_RESOURCE, newCategory);
}

export function updateGlobalCategory(newCategory: Category) {
    updateResource<Category>(CATEGORY_RESOURCE, newCategory);
}

export function getGlobalCategoryById(id: number): Category | null {
    return getResourceById<Category>(CATEGORY_RESOURCE, id);
}

export function getManyGlobalCategoriesById(ids: number[]): Category[] {
    return getManyResourcesById<Category>(CATEGORY_RESOURCE, ids);
}

// = Subjects =
export function getGlobalSubjects(): Subject[] {
    return getResource<Subject>(SUBJECT_RESOURCE);
}

export function setGlobalSubjects(newSubjects: Subject[]) {
    setResource<Subject>(SUBJECT_RESOURCE, newSubjects);
}

export function pushGlobalSubject(newSubject: Subject) {
    pushResource<Subject>(SUBJECT_RESOURCE, newSubject);
}

export function updateGlobalSubject(newSubject: Subject) {
    updateResource<Subject>(SUBJECT_RESOURCE, newSubject);
}

export function getGlobalSubjectById(id: number): Subject | null {
    return getResourceById<Subject>(SUBJECT_RESOURCE, id);
}

export function getManyGlobalSubjectsById(ids: number[]): Subject[] {
    return getManyResourcesById<Subject>(SUBJECT_RESOURCE, ids);
}

// = Properties =
export function getGlobalProperties(): Property[] {
    return getResource<Property>(PROPERTY_RESOURCE);
}

export function setGlobalProperties(newProperties: Property[]) {
    setResource<Property>(PROPERTY_RESOURCE, newProperties);
}

export function pushGlobalProperty(newProperty: Property) {
    pushResource<Property>(PROPERTY_RESOURCE, newProperty);
}

export function updateGlobalProperty(newProperty: Property) {
    updateResource<Property>(PROPERTY_RESOURCE, newProperty);
}

export function getGlobalPropertyById(id: number): Property | null {
    return getResourceById<Property>(PROPERTY_RESOURCE, id);
}

export function getManyGlobalPropertiesById(ids: number[]): Property[] {
    return getManyResourcesById<Property>(PROPERTY_RESOURCE, ids);
}

// = Property Values =
export function getGlobalPropertyValues(): PropertyValue[] {
    return getResource<PropertyValue>(PROPERTY_VALUE_RESOURCE);
}

export function setGlobalPropertyValues(newValues: PropertyValue[]) {
    setResource<PropertyValue>(PROPERTY_VALUE_RESOURCE, newValues);
}

export function pushGlobalPropertyValue(newValue: PropertyValue) {
    pushResource<PropertyValue>(PROPERTY_VALUE_RESOURCE, newValue);
}

export function updateGlobalPropertyValue(updatedValue: PropertyValue) {
    updateResource<PropertyValue>(PROPERTY_VALUE_RESOURCE, updatedValue);
}

export function getGlobalPropertyValueById(id: number): PropertyValue | null {
    return getResourceById<PropertyValue>(PROPERTY_VALUE_RESOURCE, id);
}

export function getManyGlobalPropertyValuesById(ids: number[]): PropertyValue[] {
    return getManyResourcesById<PropertyValue>(PROPERTY_VALUE_RESOURCE, ids);
}

export function getGlobalPropertyValuesByPropertyId(propertyId: number): PropertyValue[] {
    const result: PropertyValue[] = [];
    const propertyValues = getResource<PropertyValue>(PROPERTY_VALUE_RESOURCE);

    for (let i = 0; i < propertyValues.length; i++) {
        const propertyValue = propertyValues[i];
        if (propertyValue.propertyId === propertyId) {
            result.push(propertyValue);
        }
    }
    return result;
}

export function getDefaultProjectPropertyValueIds(): number[] {
    let defaultPropertyValues = [];
    for (const property of getGlobalProperties()) {
        if (property.isProject) {
            let propVals = getGlobalPropertyValuesByPropertyId(property.id);
            if (propVals.length > 0) defaultPropertyValues.push(propVals[0].id);
        }
    }
    return defaultPropertyValues;
}

export function getDefaultTaskPropertyValueIds(): number[] {
    let defaultPropertyValues = [];
    for (const property of getGlobalProperties()) {
        if (!property.isProject) {
            let propVals = getGlobalPropertyValuesByPropertyId(property.id);
            if (propVals.length > 0) defaultPropertyValues.push(propVals[0].id);
        }
    }
    return defaultPropertyValues;
}

// = Projects =
export function getGlobalProjects(): Project[] {
    return getResource<Project>(PROJECT_RESOURCE);
}

export function setGlobalProjects(newProjects: Project[]) {
    setResource<Project>(PROJECT_RESOURCE, newProjects);
}

export function pushGlobalProject(newProject: Project) {
    pushResource<Project>(PROJECT_RESOURCE, newProject);
}

export function updateGlobalProject(newProject: Project) {
    updateResource<Project>(PROJECT_RESOURCE, newProject);
}

export function getGlobalProjectById(id: number): Project | null {
    return getResourceById<Project>(PROJECT_RESOURCE, id);
}

export function getManyGlobalProjectsById(ids: number[]): Project[] {
    return getManyResourcesById<Project>(PROJECT_RESOURCE, ids);
}

// = Tasks =
export function getGlobalTasks(): Task[] {
    return getResource<Task>(TASK_RESOURCE);
}

export function setGlobalTasks(newTasks: Task[]) {
    setResource<Task>(TASK_RESOURCE, newTasks);
}

export function pushGlobalTask(newTask: Task) {
    pushResource<Task>(TASK_RESOURCE, newTask);
}

export function updateGlobalTask(newTask: Task) {
    updateResource<Task>(TASK_RESOURCE, newTask);
}

export function getGlobalTaskById(id: number): Task | null {
    return getResourceById<Task>(TASK_RESOURCE, id);
}

export function getManyGlobalTasksById(ids: number[]): Task[] {
    return getManyResourcesById<Task>(TASK_RESOURCE, ids);
}

// = Subject Percentages =
export function getGlobalSubjectPercs(): SubjectPerc[] {
    return getResource<SubjectPerc>(SUBJECT_PERC_RESOURCE);
}

export function setGlobalSubjectPercs(newSubjectPercs: SubjectPerc[]) {
    setResource<SubjectPerc>(SUBJECT_PERC_RESOURCE, newSubjectPercs);
}

export function pushGlobalSubjectPerc(newSubjectPerc: SubjectPerc) {
    pushResource<SubjectPerc>(SUBJECT_PERC_RESOURCE, newSubjectPerc);
}

export function updateGlobalSubjectPerc(newSubjectPerc: SubjectPerc) {
    updateResource<SubjectPerc>(SUBJECT_PERC_RESOURCE, newSubjectPerc);
}

export function getGlobalSubjectPercById(id: number): SubjectPerc | null {
    return getResourceById<SubjectPerc>(SUBJECT_PERC_RESOURCE, id);
}

export function getManyGlobalSubjectPercsById(ids: number[]): SubjectPerc[] {
    return getManyResourcesById<SubjectPerc>(SUBJECT_PERC_RESOURCE, ids);
}
