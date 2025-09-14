export interface Category {
    id: string;
    name: string;
    color: string;
}

export interface Project {
    id: string;
    name: string;
    categoryId: string;
    propertyValueIds: string[];
}

export interface Property {
    id: string;
    name: string;
    isProject: boolean;
}

export interface PropertyValue {
    id: string;
    value: string;
    priority: number;
    propertyId: string;
    color: string;
    xpModifier: number;
    isComplete: boolean;
}

export interface Subject {
    id: string;
    name: string;
    parentSubjectId: string;
}

export interface SubjectPerc {
    id: string;
    taskId: string;
    subjectId: string;
    percentage: number;
}

export interface Task {
    id: string;
    title: string;
    description: string;
    projectId: string;
    propertyValueIds: string[];
    subjectPercIds: string[];
    activeEffort: number;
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
