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
export const subjectsHeirarchy = [
    { subjectName: "Mathematics", parentNames: [] },
    { subjectName: "Algebra", parentNames: ["Mathematics"] },
    { subjectName: "Geometry", parentNames: ["Mathematics"] },
    { subjectName: "Calculus", parentNames: ["Mathematics"] },
    { subjectName: "Science", parentNames: [] },
    { subjectName: "Physics", parentNames: ["Science"] },
    { subjectName: "Chemistry", parentNames: ["Science"] },
    { subjectName: "Biology", parentNames: ["Science"] },
    { subjectName: "Arts", parentNames: [] },
    { subjectName: "Literature", parentNames: [] },
    { subjectName: "Linear Algebra", parentNames: ["Mathematics", "Algebra"] },
    { subjectName: "Abstract Algebra", parentNames: ["Mathematics", "Algebra"] },
    { subjectName: "Quantum Physics", parentNames: ["Science", "Physics"] },
    { subjectName: "Organic Chemistry", parentNames: ["Science", "Chemistry"] },
    { subjectName: "Genetics", parentNames: ["Science", "Biology"] },
    { subjectName: "Music", parentNames: ["Arts"] },
    { subjectName: "Painting", parentNames: ["Arts"] },
    { subjectName: "English Literature", parentNames: ["Literature"] },
    { subjectName: "World Literature", parentNames: ["Literature"] },
    { subjectName: "Poetry", parentNames: ["Literature"] },
];
