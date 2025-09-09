import { API_URL, SUBJECT_RESOURCE, handleFetchFailError, joinURLPath } from "./Globals.svelte";
import { Subject } from "./Objects";

// Input for creating/updating a subject
export interface SubjectInput {
    name: string;
    parentSubjectId?: number | null;
}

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

export async function getSubjects(): Promise<Subject[]> {
    const response = await fetch(joinURLPath(API_URL, SUBJECT_RESOURCE));
    handleFetchFailError(SUBJECT_RESOURCE, response);

    return await response.json();
}

export async function postSubject(subject: SubjectInput): Promise<Subject> {
    const response = await fetch(joinURLPath(API_URL, SUBJECT_RESOURCE), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(subject),
    });
    handleFetchFailError(SUBJECT_RESOURCE, response);

    return await response.json();
}

export async function putSubject(id: string, subject: SubjectInput): Promise<Subject> {
    const response = await fetch(joinURLPath(API_URL, SUBJECT_RESOURCE, id), {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(subject),
    });
    handleFetchFailError(SUBJECT_RESOURCE, response);

    return await response.json();
}
