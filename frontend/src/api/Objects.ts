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
    category: Category;
}

export interface PropertyValue {
    id: string;
    value: string;
    property: Property;
    color: string;
    xpModifier: number;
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

export function updateProject(task: Task, projectName: string) {
    let found: Project | null = null;
    for (const project of projects) {
        if (project.name == projectName) {
            found = project;
            break;
        }
    }

    if (found !== null) {
        task.project = found;
    }
}

export function addSubject(task: Task, subjectName: string) {
    let found: Subject | null = null;
    for (const subject of subjects) {
        if (subject.name == subjectName) {
            found = subject;
            break;
        }
    }

    if (found !== null) {
        // task.subjectPercs.push({
        //     subject: found,
        //     percentage: 100,
        // });
    }
}

export function updateSubject(task: Task, subjectName: string, newPercentage: number) {
    for (let i = 0; i < task.subjectPercs.length; i++) {
        if (task.subjectPercs[i].subject.name == subjectName) {
            task.subjectPercs[i].percentage = newPercentage;
            break;
        }
    }
}

export function deleteSubject(task: Task, subjectName: string) {
    for (let i = 0; i < task.subjectPercs.length; i++) {
        if (task.subjectPercs[i].subject.name == subjectName) {
            task.subjectPercs.splice(i, 1);
            break;
        }
    }
}

export function updateProperty(task: Task, propertyName: string, value: string) {
    let found: PropertyValue | null = null;
    for (const pv of propertyValues) {
        if (pv.property.name == propertyName && pv.value == value) {
            found = pv;
        }
    }

    if (found === null) return;

    for (let i = 0; i < task.propertyValues.length; i++) {
        if (propertyName == task.propertyValues[i].property.name) {
            task.propertyValues[i] = found;
            break;
        }
    }
}

export let projects: Project[];
export let properties: Property[];
export let propertyValues: PropertyValue[];
export let taskPropertyValues: PropertyValue[];
export let sampleTask: Task;

export function initTestingData() {
    // const categoryWork: Category = { name: "Work", colorClass: computeColorClass("amber") };
    //
    // projects = [
    //     { name: "Project Alpha", category: categoryWork },
    //     { name: "Project Beta", category: categoryWork },
    //     { name: "Project Gamma", category: categoryWork },
    //     { name: "Carsforce V2", category: categoryWork },
    // ];
    //
    // properties = [
    //     { name: "status", category: categoryWork },
    //     { name: "priority", category: categoryWork },
    //     { name: "urgency", category: categoryWork },
    //     { name: "expectedDuration", category: categoryWork },
    // ];
    //
    // propertyValues = [
    //     {
    //         value: "In Progress",
    //         property: properties[0],
    //         color: computeColorClass("blue"),
    //         xpModifier: 1,
    //     },
    //     {
    //         value: "To Do",
    //         property: properties[0],
    //         color: computeColorClass("zinc"),
    //         xpModifier: 1,
    //     },
    //     {
    //         value: "Crucial",
    //         property: properties[1],
    //         color: computeColorClass("red"),
    //         xpModifier: 2,
    //     },
    //     {
    //         value: "This Week",
    //         property: properties[2],
    //         color: computeColorClass("yellow"),
    //         xpModifier: 1,
    //     },
    //     {
    //         value: "3 Hrs",
    //         property: properties[3],
    //         color: computeColorClass("purple"),
    //         xpModifier: 1,
    //     },
    // ];
    //
    // taskPropertyValues = [propertyValues[0], propertyValues[2], propertyValues[3], propertyValues[4]];
    //
    // subjects = [
    //     { name: "Engineering", parentSubject: null as any },
    //     { name: "Cooking", parentSubject: null as any },
    // ];
    //
    // const subjectPerc = { subject: subjects[0], percentage: 100 };
    //
    // sampleTask = {
    //     title: "This Is My First Task",
    //     description: "The goal of this task is to do a bunch of stuff indeed",
    //     project: projects[0],
    //     propertyValues: taskPropertyValues,
    //     subjectPercs: [subjectPerc],
    //     activeEffort: 60,
    // };
    // Dummy subjects data - hierarchical structure
}

export interface Subject {
    id: string;
    name: string;
    parentSubjectId: string;
}

export const subjects_test_data: Subject[] = [
    { id: "1", name: "Mathematics", parentSubjectId: "0" },
    { id: "2", name: "Algebra", parentSubjectId: "1" },
    { id: "3", name: "Geometry", parentSubjectId: "1" },
    { id: "4", name: "Calculus", parentSubjectId: "1" },
    { id: "5", name: "Science", parentSubjectId: "0" },
    { id: "6", name: "Physics", parentSubjectId: "5" },
    { id: "7", name: "Chemistry", parentSubjectId: "5" },
    { id: "8", name: "Biology", parentSubjectId: "5" },
    { id: "9", name: "Arts", parentSubjectId: "0" },
    { id: "10", name: "Literature", parentSubjectId: "0" },
    { id: "11", name: "Linear Algebra", parentSubjectId: "2" },
    { id: "12", name: "Abstract Algebra", parentSubjectId: "2" },
    { id: "13", name: "Quantum Physics", parentSubjectId: "6" },
    { id: "14", name: "Organic Chemistry", parentSubjectId: "7" },
    { id: "15", name: "Genetics", parentSubjectId: "8" },
    { id: "16", name: "Music", parentSubjectId: "9" },
    { id: "17", name: "Painting", parentSubjectId: "9" },
    { id: "18", name: "English Literature", parentSubjectId: "10" },
    { id: "19", name: "World Literature", parentSubjectId: "10" },
    { id: "20", name: "Poetry", parentSubjectId: "10" },
];
