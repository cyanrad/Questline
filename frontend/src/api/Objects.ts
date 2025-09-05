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
  let xpModifier = task.propertyValues.reduce(
    (product, property) => product * property.xpModifier,
    1,
  );

  return task.subjectPercs.reduce((xps, subject) => {
    xps[subject.subject.name] = Math.round(
      task.activeEffort * (subject.percentage / 100) * xpModifier,
    );
    return xps;
  }, {});
}

export function getGold(task: Task) {
  let xpModifier = task.propertyValues.reduce(
    (product, property) => product * property.xpModifier,
    1,
  );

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

const colorRed: ColorClass = {
  backgroundClass: "bg-red-200",
  textClass: "text-zinc-900",
};

const colorEmerald: ColorClass = {
  backgroundClass: "bg-emerald-200",
  textClass: "text-zinc-900",
};

const colorWork: ColorClass = {
  borderClass: "border-indigo-300",
  textClass: "text-indigo-300",
  backgroundClass: "text-indigo-300",
};

const categoryWork: Category = { name: "Work", colorClass: colorWork };

export const projects: Project[] = [
  { name: "Project Alpha", category: categoryWork },
  { name: "Project Beta", category: categoryWork },
  { name: "Project Gamma", category: categoryWork },
  { name: "Carsforce V2", category: categoryWork },
];

const propStatus: Property = { name: "status", category: categoryWork };
const propPriority: Property = { name: "priority", category: categoryWork };
const propUrgency: Property = { name: "urgency", category: categoryWork };
const propDuration: Property = {
  name: "expectedDuration",
  category: categoryWork,
};

const valueStatus: PropertyValue = {
  value: "In Progress",
  property: propStatus,
  color: colorRed,
  xpModifier: 1,
};
const valuePriority: PropertyValue = {
  value: "Crucial",
  property: propPriority,
  color: colorRed,
  xpModifier: 2,
};
const valueUrgency: PropertyValue = {
  value: "This Week",
  property: propUrgency,
  color: colorEmerald,
  xpModifier: 1,
};
const valueDuration: PropertyValue = {
  value: "3 Hrs",
  property: propDuration,
  color: colorEmerald,
  xpModifier: 1,
};

const rootSubject: Subject = {
  name: "Engineering",
  parentSubject: null as any,
};
rootSubject.parentSubject = rootSubject; // break the cycle

const subjectPerc: SubjectPerc = { subject: rootSubject, percentage: 100 };

const now = new Date();

export const sampleTask: Task = {
  title: "This Is My First Task",
  description: "The goal of this task is to do a bunch of stuff indeed",
  project: projects[0],
  propertyValues: [valueStatus, valuePriority, valueUrgency, valueDuration],
  subjectPercs: [subjectPerc],
  activeEffort: 60,
};
