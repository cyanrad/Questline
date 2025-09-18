// resource
import { type Project, type Subject } from "./Objects";
import { getDefaultProjectPropertyValueIds } from "./Globals.svelte";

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

// export function getTaskXP(task: Task) {
//     let xpModifier = task.propertyValueIds.reduce((product, property) => product * property.xpModifier, 1);
//
//     return task.subjectPercs.reduce((xps, subject) => {
//         xps[subject.subject.name] = Math.round(task.activeEffort * (subject.percentage / 100) * xpModifier);
//         return xps;
//     }, {});
// }
//
// export function getGold(task: Task) {
//     let xpModifier = task.propertyValues.reduce((product, property) => product * property.xpModifier, 1);
//
//     return Math.round((task.activeEffort * xpModifier) / 20);
// }
