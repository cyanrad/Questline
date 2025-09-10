import { API_URL, PROPERTY_RESOURCE, handleFetchFailError, joinURLPath } from "./Globals.svelte";
import { Property } from "./Objects";

export interface PropertyInput {
    name: string;
}

export async function getProperties(): Promise<Property[]> {
    const response = await fetch(joinURLPath(API_URL, PROPERTY_RESOURCE));
    handleFetchFailError(PROPERTY_RESOURCE, response);

    return await response.json();
}

export async function postProperty(property: PropertyInput): Promise<Property> {
    const response = await fetch(joinURLPath(API_URL, PROPERTY_RESOURCE), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(property),
    });
    handleFetchFailError(PROPERTY_RESOURCE, response);

    return await response.json();
}

export async function putProperty(id: string, property: PropertyInput): Promise<Property> {
    const response = await fetch(joinURLPath(API_URL, PROPERTY_RESOURCE, id), {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(property),
    });
    handleFetchFailError(PROPERTY_RESOURCE, response);

    return await response.json();
}
