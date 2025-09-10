import { API_URL, PROPERTY_VALUE_RESOURCE, handleFetchFailError, joinURLPath } from "./Globals.svelte";
import { PropertyValue } from "./Objects";

export interface PropertyValueInput {
    value: string;
    priority: number;
    propertyId: string; // <-- for input, usually only ID is submitted
    color: string;
    xpModifier: number;
    isComplete: boolean;
}

export async function getPropertyValues(): Promise<PropertyValue[]> {
    const response = await fetch(joinURLPath(API_URL, PROPERTY_VALUE_RESOURCE));
    handleFetchFailError(PROPERTY_VALUE_RESOURCE, response);

    return await response.json();
}

export async function postPropertyValue(propertyValue: PropertyValueInput): Promise<PropertyValue> {
    const body = {
        value: String(propertyValue.value),
        priority: Number(propertyValue.priority),
        propertyId: Number(propertyValue.propertyId),
        color: String(propertyValue.color),
        xpModifier: Number(propertyValue.xpModifier),
        isComplete: Boolean(propertyValue.isComplete),
    };

    const response = await fetch(joinURLPath(API_URL, PROPERTY_VALUE_RESOURCE), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    handleFetchFailError(PROPERTY_VALUE_RESOURCE, response);

    return (await response.json()) as PropertyValue;
}

export async function putPropertyValue(id: string, propertyValue: PropertyValueInput): Promise<PropertyValue> {
    const body = {
        value: String(propertyValue.value),
        priority: Number(propertyValue.priority),
        propertyId: Number(propertyValue.propertyId),
        color: String(propertyValue.color),
        xpModifier: Number(propertyValue.xpModifier),
        isComplete: Boolean(propertyValue.isComplete),
    };

    const response = await fetch(joinURLPath(API_URL, PROPERTY_VALUE_RESOURCE, id), {
        method: "PUT",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
    handleFetchFailError(PROPERTY_VALUE_RESOURCE, response);

    return (await response.json()) as PropertyValue;
}
