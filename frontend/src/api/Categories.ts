import { API_URL, CATEGORY_RESOURCE, handleFetchFailError, joinURLPath } from "./Globals.svelte";
import { Category } from "./Objects";

export interface CategoryInput {
    name: string;
    color: string;
}

export async function getCategories(): Promise<Category[]> {
    const response = await fetch(joinURLPath(API_URL, CATEGORY_RESOURCE));
    handleFetchFailError(CATEGORY_RESOURCE, response);

    return await response.json();
}

export async function postCategory(category: CategoryInput): Promise<Category> {
    const response = await fetch(joinURLPath(API_URL, CATEGORY_RESOURCE), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(category),
    });
    handleFetchFailError(CATEGORY_RESOURCE, response);

    return await response.json();
}

export async function putCategory(id: string, category: CategoryInput): Promise<Category> {
    const response = await fetch(joinURLPath(API_URL, CATEGORY_RESOURCE, id), {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(category),
    });
    handleFetchFailError(CATEGORY_RESOURCE, response);

    return await response.json();
}
