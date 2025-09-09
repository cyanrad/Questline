export interface ElementDimensions {
    x: number;
    y: number;
    w: number;
}

export function getElementDimensions(element: HTMLElement) {
    const rect = element.getBoundingClientRect();

    const style = getComputedStyle(element);
    const paddingBottom = parseFloat(style.paddingBottom) || 0;

    return {
        x: Math.round(rect.left),
        y: Math.round(rect.bottom - paddingBottom),
        w: Math.max(Math.round(rect.width), 192),
    };
}

export function focusOnCreate(node: HTMLElement | Event) {
    if (node instanceof Event) {
        node = node.currentTarget as HTMLElement;
    }

    node.focus();

    // Place cursor at the end
    if (node.innerText.trim() === "") {
        const range = document.createRange();
        const sel = window.getSelection();
        range.setStart(node, 0);
        range.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(range);
    }
}
