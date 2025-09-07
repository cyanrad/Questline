// TODO: I should really figure out a way to make this switch between dev and main

const currentPort = window.location.port || (window.location.protocol === "https:" ? "443" : "80");
export const API_URL = currentPort == "5173" ? "http://localhost:8080/" : "/";

export const COLOR_CLASS_RESOURCE: string = "color-classes";

export function handleFetchFailError(resource: string, response: Response) {
    if (!response.ok) {
        throw new Error(`fetching ${resource} failed: ${response.status}`);
    }
}
