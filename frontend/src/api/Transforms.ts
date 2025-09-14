import { Subject } from "./Objects";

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
