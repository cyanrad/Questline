// resources
import {
    type Category,
    type Property,
    type PropertyValue,
    type Project,
    type Task,
    type Subject,
    type SubjectPerc,
} from "./Objects";

import {
    CATEGORY_RESOURCE,
    SUBJECT_RESOURCE,
    PROPERTY_RESOURCE,
    PROPERTY_VALUE_RESOURCE,
    PROJECT_RESOURCE,
    TASK_RESOURCE,
    SUBJECT_PERC_RESOURCE,
} from "./Globals.svelte";

// === Variables ===
// = API =
// used to get the current port to determine if the data is being served from a vite dev instance or production
// the production backend will serve both the frontend and act as an API layer, while in dev it only does the API part
const currentPort = window.location.port || (window.location.protocol === "https:" ? "443" : "80");
const API_URL = currentPort == "5173" ? "http://localhost:8080" : "";
const API_RESOURCE_PATH = "resource";

// === Functions ===
// = Generic API Functions =
async function getResources<T>(resource: string): Promise<T[]> {
    const response = await fetch(getAPIURI(resource));
    handleFetchFailError(resource, response);
    return await response.json();
}

async function postResource<TInput, TOutput>(
    resource: string,
    data: TInput,
    transformer?: (input: TInput) => any
): Promise<TOutput> {
    const body = transformer ? transformer(data) : data;

    const response = await fetch(getAPIURI(resource), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    handleFetchFailError(resource, response);

    return (await response.json()) as TOutput;
}

async function putResource<TInput, TOutput>(
    resource: string,
    id: string,
    data: TInput,
    transformer?: (input: TInput) => any
): Promise<TOutput> {
    const body = transformer ? transformer(data) : data;

    const response = await fetch(getAPIURI(resource, id), {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    handleFetchFailError(resource, response);

    return (await response.json()) as TOutput;
}

function getAPIURI(...segments: string[]) {
    return API_URL + "/" + API_RESOURCE_PATH + "/" + segments.join("/");
}

function handleFetchFailError(resource: string, response: Response) {
    if (!response.ok) {
        throw new Error(`fetching ${resource} failed: ${response.status}`);
    }
}

// = Categories =
export function categoryTransformer(input: Omit<Category, "id">) {
    return {
        name: String(input.name),
        color: String(input.color),
    };
}

export function getCategories() {
    return getResources<Category>(CATEGORY_RESOURCE);
}

export function postCategory(data: Omit<Category, "id">) {
    return postResource<Omit<Category, "id">, Category>(CATEGORY_RESOURCE, data, categoryTransformer);
}

export function putCategory(id: string, data: Omit<Category, "id">) {
    return putResource<Omit<Category, "id">, Category>(CATEGORY_RESOURCE, id, data, categoryTransformer);
}

// = Subjects =
export function subjectTransformer(input: Omit<Subject, "id">) {
    return {
        name: String(input.name),
        parentSubjectId: input.parentSubjectId ? Number(input.parentSubjectId) : null,
    };
}

export function getSubjects() {
    return getResources<Subject>(SUBJECT_RESOURCE);
}

export function postSubject(data: Omit<Subject, "id">) {
    return postResource<Omit<Subject, "id">, Subject>(SUBJECT_RESOURCE, data, subjectTransformer);
}

export function putSubject(id: string, data: Omit<Subject, "id">) {
    return putResource<Omit<Subject, "id">, Subject>(SUBJECT_RESOURCE, id, data, subjectTransformer);
}

// = Properties =
export function propertyTransformer(input: Omit<Property, "id">) {
    return {
        name: String(input.name),
        isProject: Boolean(input.isProject),
    };
}

export function getProperties() {
    return getResources<Property>(PROPERTY_RESOURCE);
}

export function postProperty(data: Omit<Property, "id">) {
    return postResource<Omit<Property, "id">, Property>(PROPERTY_RESOURCE, data, propertyTransformer);
}

export function putProperty(id: string, data: Omit<Property, "id">) {
    return putResource<Omit<Property, "id">, Property>(PROPERTY_RESOURCE, id, data, propertyTransformer);
}

// = Property Values =
export function propertyValueTransformer(input: Omit<PropertyValue, "id">) {
    return {
        value: String(input.value),
        priority: Number(input.priority),
        propertyId: Number(input.propertyId),
        color: String(input.color),
        xpModifier: Number(input.xpModifier),
        isComplete: Boolean(input.isComplete),
    };
}

export function getPropertyValues() {
    return getResources<PropertyValue>(PROPERTY_VALUE_RESOURCE);
}

export function postPropertyValue(data: Omit<PropertyValue, "id">) {
    return postResource<Omit<PropertyValue, "id">, PropertyValue>(
        PROPERTY_VALUE_RESOURCE,
        data,
        propertyValueTransformer
    );
}

export function putPropertyValue(id: string, data: Omit<PropertyValue, "id">) {
    return putResource<Omit<PropertyValue, "id">, PropertyValue>(
        PROPERTY_VALUE_RESOURCE,
        id,
        data,
        propertyValueTransformer
    );
}

// = Projects =
export function projectTransformer(input: Omit<Project, "id">) {
    return {
        name: String(input.name),
        categoryId: input.categoryId ? Number(input.categoryId) : null,
        propertyValueIds: input.propertyValueIds,
    };
}

export function getProjects() {
    // yes I know it's throwing an error but I'm too unbothered to create some strange ts concoction to solve this mess
    return getResources<Project>(PROJECT_RESOURCE).then((raw) => {
        if (raw !== null) {
            raw.map((row) => ({
                ...row,
                propertyValueIds: row.propertyValueIds ? JSON.parse(row.propertyValueIds) : [],
            }));
        } else {
            return [];
        }
    });
}

export function postProject(data: Omit<Project, "id">) {
    return postResource<Omit<Project, "id">, Project>(PROJECT_RESOURCE, data, projectTransformer);
}

export function putProject(id: string, data: Omit<Project, "id">) {
    return putResource<Omit<Project, "id">, Project>(PROJECT_RESOURCE, id, data, projectTransformer);
}

// = Tasks =
export function taskTransformer(input: Omit<Task, "id">) {
    console.log({
        title: String(input.title),
        description: input.description ? String(input.description) : null,
        projectId: input.projectId ? Number(input.projectId) : null,
        activeEffort: Number(input.activeEffort),
        propertyValueIds: input.propertyValueIds,
        subjectPercIds: input.subjectPercIds,
    });
    return {
        title: String(input.title),
        description: input.description ? String(input.description) : null,
        projectId: input.projectId ? Number(input.projectId) : null,
        activeEffort: Number(input.activeEffort),
        propertyValueIds: input.propertyValueIds,
        subjectPercIds: input.subjectPercIds,
    };
}

export function getTasks() {
    return getResources<Task>(TASK_RESOURCE).then((raw) =>
        raw
            ? raw.map((row) => ({
                  ...row,
                  propertyValueIds: row.propertyValueIds ? JSON.parse(row.propertyValueIds) : [],
                  subjectPercIds: row.subjectPercIds ? JSON.parse(row.subjectPercIds) : [],
              }))
            : []
    );
}

export function postTask(data: Omit<Task, "id">) {
    return postResource<Omit<Task, "id">, Task>(TASK_RESOURCE, data, taskTransformer);
}

export function putTask(id: string, data: Omit<Task, "id">) {
    return putResource<Omit<Task, "id">, Task>(TASK_RESOURCE, id, data, taskTransformer);
}

// = Subject Percentages =
export function subjectPercTransformer(input: Omit<SubjectPerc, "id">) {
    return {
        taskId: Number(input.taskId),
        subjectId: Number(input.subjectId),
        percentage: Number(input.percentage),
    };
}

export function getSubjectPercs() {
    return getResources<SubjectPerc>(SUBJECT_PERC_RESOURCE);
}

export function postSubjectPerc(data: Omit<SubjectPerc, "id">) {
    return postResource<Omit<SubjectPerc, "id">, SubjectPerc>(SUBJECT_PERC_RESOURCE, data, subjectPercTransformer);
}

export function putSubjectPerc(id: string, data: Omit<SubjectPerc, "id">) {
    return putResource<Omit<SubjectPerc, "id">, SubjectPerc>(SUBJECT_PERC_RESOURCE, id, data, subjectPercTransformer);
}
