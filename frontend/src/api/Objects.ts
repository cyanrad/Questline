export interface ColorClass {
    backgroundClass?: string;
    textClass?: string;
    borderClass?: string;
}

export interface Category {
    name: string;
    colorClass: ColorClass;
}

export interface Project {
    name: string;
    category: Category;
}

export interface Property {
    name: string;
    category: Category;
}

export interface PropertyValue {
    value: string;
    property: Property;
    color: ColorClass;
    xpModifier: number;
}

export interface Subject {
    name: string;
    parentSubject: Subject;
}

export interface SubjectPerc {
    subject: Subject;
    percentage: number;
}

export interface Task {
    title: string;
    description: string;
    project: Project;
    propertyValues: PropertyValue[];
    subjectPercs: SubjectPerc[];
    activeEffort: number;
}

export interface XP {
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
        task.subjectPercs.push({
            subject: found,
            percentage: 100,
        });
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

const colorRed: ColorClass = {
    backgroundClass: 'bg-red-200',
    textClass: 'text-zinc-900',
};

const colorEmerald: ColorClass = {
    backgroundClass: 'bg-emerald-200',
    textClass: 'text-zinc-900',
};

const colorWork: ColorClass = {
    borderClass: 'border-amber-200',
    textClass: 'text-amber-200',
    backgroundClass: 'text-amber-200',
};

const categoryWork: Category = { name: 'Work', colorClass: colorWork };

export const projects: Project[] = [
    { name: 'Project Alpha', category: categoryWork },
    { name: 'Project Beta', category: categoryWork },
    { name: 'Project Gamma', category: categoryWork },
    { name: 'Carsforce V2', category: categoryWork },
];

export const properties: Property[] = [
    { name: 'status', category: categoryWork },
    { name: 'priority', category: categoryWork },
    { name: 'urgency', category: categoryWork },
    { name: 'expectedDuration', category: categoryWork },
];

export const propertyValues: PropertyValue[] = [
    {
        value: 'In Progress',
        property: properties[0],
        color: colorRed,
        xpModifier: 1,
    },
    {
        value: 'To Do',
        property: properties[0],
        color: colorEmerald,
        xpModifier: 1,
    },
    {
        value: 'Crucial',
        property: properties[1],
        color: colorRed,
        xpModifier: 2,
    },
    {
        value: 'This Week',
        property: properties[2],
        color: colorEmerald,
        xpModifier: 1,
    },
    {
        value: '3 Hrs',
        property: properties[3],
        color: colorEmerald,
        xpModifier: 1,
    },
];

export const taskPropertyValues: PropertyValue[] = [
    {
        value: 'In Progress',
        property: properties[0],
        color: colorRed,
        xpModifier: 1,
    },
    {
        value: 'Crucial',
        property: properties[1],
        color: colorRed,
        xpModifier: 2,
    },
    {
        value: 'This Week',
        property: properties[2],
        color: colorEmerald,
        xpModifier: 1,
    },
    {
        value: '3 Hrs',
        property: properties[3],
        color: colorEmerald,
        xpModifier: 1,
    },
];

export const subjects: Subject[] = [
    { name: 'Engineering', parentSubject: null as any },
    { name: 'Cooking', parentSubject: null as any },
];

const subjectPerc: SubjectPerc = { subject: subjects[0], percentage: 100 };

export const sampleTask: Task = {
    title: 'This Is My First Task',
    description: 'The goal of this task is to do a bunch of stuff indeed',
    project: projects[0],
    propertyValues: taskPropertyValues,
    subjectPercs: [subjectPerc],
    activeEffort: 60,
};
