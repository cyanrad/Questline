export interface Category {
    id: number;
    name: string;
    color: string;
}

export interface Project {
    id: number;
    name: string;
    categoryId: number;
    propertyValueIds: number[];
}

export interface Property {
    id: number;
    name: string;
    isProject: boolean;
}

export interface PropertyValue {
    id: number;
    value: string;
    priority: number;
    propertyId: number;
    color: string;
    xpModifier: number;
    isComplete: boolean;
}

export interface Subject {
    id: number;
    name: string;
    parentSubjectId: number;
}

export interface SubjectPerc {
    id: number;
    taskId: number;
    subjectId: number;
    percentage: number;
}

export interface Task {
    id: number;
    title: string;
    description: string;
    projectId: number;
    propertyValueIds: number[];
    subjectPercIds: number[];
    activeEffort: number;
}
