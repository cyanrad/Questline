export interface Category {
    id: string;
    name: string;
    color: string;
}

export interface Project {
    id: string;
    name: string;
    category: Category;
}

export interface Property {
    id: string;
    name: string;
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
    subject: Subject;
    percentage: number;
}

export interface Task {
    id: string;
    title: string;
    description: string;
    project: Project;
    propertyValues: PropertyValue[];
    subjectPercs: SubjectPerc[];
    activeEffort: number;
}

export interface XP {
    id: string;
    subject: Subject;
    xp: number;
}

export function getTaskXP(task: Task) {
    let xpModifier = task.propertyValues.reduce((product, property) => product * property.xpModifier, 1);

    return task.subjectPercs.reduce((xps, subject) => {
        xps[subject.subject.name] = Math.round(task.activeEffort * (subject.percentage / 100) * xpModifier);
        return xps;
    }, {});
}

export function getGold(task: Task) {
    let xpModifier = task.propertyValues.reduce((product, property) => product * property.xpModifier, 1);

    return Math.round((task.activeEffort * xpModifier) / 20);
}
