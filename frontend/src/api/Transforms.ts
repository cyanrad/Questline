// resource
import { PropertyValue, Task, type Project, type Subject, type SubjectPerc } from "./Objects";
import {
    getDefaultProjectPropertyValueIds,
    getDefaultTaskPropertyValueIds,
    getGlobalSubjectPercById,
} from "./Globals.svelte";

// = resource =
// subjects
export function getSubjectHeirarchy(
    originalSubjects: Subject[]
): { id: string; parentId: string; subjectName: string; parentNames: string[] }[] {
    const subjectMap = new Map<string, Subject>();
    originalSubjects.forEach((subject) => {
        subjectMap.set(subject.id, subject);
    });

    return originalSubjects.map((subject) => {
        const parentNames: string[] = [];
        let currentParentId = subject.parentSubjectId;

        while (currentParentId) {
            const parent = subjectMap.get(currentParentId);
            if (parent) {
                parentNames.unshift(parent.name);
                currentParentId = parent.parentSubjectId;
            } else {
                break;
            }
        }

        return {
            subjectName: subject.name,
            id: subject.id,
            parentId: subject.parentSubjectId,
            parentNames,
        };
    });
}

// projects
export function getDefaultProject(): Omit<Project, "id"> {
    return {
        name: "",
        categoryId: "",
        propertyValueIds: getDefaultProjectPropertyValueIds(),
    };
}

export function isProjectValid(project: Omit<Project, "id">): boolean {
    if (project === null) return false;

    return (
        typeof project.name === "string" &&
        project.name.trim() !== "" &&
        typeof project.categoryId === "string" &&
        project.categoryId.trim() !== "" &&
        Array.isArray(project.propertyValueIds) &&
        project.propertyValueIds.length === getDefaultProjectPropertyValueIds().length &&
        project.propertyValueIds.every((id) => typeof id === "string") &&
        project.propertyValueIds.length > 0
    );
}

// tasks
export function getDefaultTask(): Omit<Task, "id"> {
    return {
        title: "",
        description: "",
        projectId: "",
        propertyValueIds: getDefaultTaskPropertyValueIds(),
        subjectPercIds: [""],
        activeEffort: null,
    };
}

export function isTaskValid(task: Omit<Task, "id">): boolean {
    if (task === null) return false;
    return (
        typeof task.title === "string" &&
        typeof task.description === "string" &&
        Array.isArray(task.propertyValueIds) &&
        Array.isArray(task.subjectPercIds) &&
        task.title !== "" &&
        task.projectId !== "" &&
        task.propertyValueIds.length === getDefaultTaskPropertyValueIds().length &&
        task.subjectPercIds.length >= 1
    );
}

export function getTaskXP(propertyValues: PropertyValue[], subjectPercs: SubjectPerc[], activeEffort: number) {
    let xpModifier = propertyValues.reduce((product, property) => product * property.xpModifier, 1);

    return subjectPercs.reduce((xps, subjectPerc) => {
        xps[subjectPerc.subjectId] = Math.round(activeEffort * (subjectPerc.percentage / 100) * xpModifier);
        return xps;
    }, {});
}

export function getGold(propertyValues: PropertyValue[], activeEffort: number) {
    let xpModifier = propertyValues.reduce((product, property) => product * property.xpModifier, 1);

    return Math.round((activeEffort * xpModifier) / 20);
}

// = KVs =
// dropdown components need a KV (id, name) pairs to both show the value name and id of the resource being selected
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

// = color =
// used to generate bg for elements with custom user defined colors
export function getColorBG(color: string) {
    return `bg-${color}-200`;
}
