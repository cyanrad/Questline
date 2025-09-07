import { API_URL, COLOR_CLASS_RESOURCE, handleFetchFailError } from "./Consts";
import { ColorClass } from "./Objects";

export let colorClasses: ColorClass[];

export async function setGlobalColorClasses() {
    const response = await fetch(API_URL + COLOR_CLASS_RESOURCE);
    handleFetchFailError(COLOR_CLASS_RESOURCE, response);

    try {
        colorClasses = await response.json();
    } catch (err) {
        console.log("I fucked up");
        console.log(err);
    }
}
