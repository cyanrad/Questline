import { API_URL, SUBJECT_RESOURCE, handleFetchFailError, joinURLPath } from "./Globals.svelte";
import { Subject } from "./Objects";

// Input for creating/updating a subject
export interface SubjectInput {
    name: string;
    parent_subject_id?: number | null;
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
