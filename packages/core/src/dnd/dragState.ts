import type { IDisposable } from '../lifecycle';

/**
 * `data-dragging` is the headless state hook for "a drag is in progress
 * here". It is present on the dragged tab, group or sash and on the dock
 * root for as long as the gesture lasts.
 */
export const DRAGGING_ATTRIBUTE = 'data-dragging';

const counts = new WeakMap<Element, number>();

/**
 * Marks every given element with `data-dragging` until the returned
 * disposable is disposed. Marks are counted per element, so overlapping
 * drags (for example a tab drag and a sash drag sharing the root) only clear
 * the attribute when the last one ends.
 */
export function markDragging(
    ...elements: (Element | null | undefined)[]
): IDisposable {
    const marked: Element[] = [];

    for (const element of elements) {
        if (!element) {
            continue;
        }
        counts.set(element, (counts.get(element) ?? 0) + 1);
        element.setAttribute(DRAGGING_ATTRIBUTE, '');
        marked.push(element);
    }

    let disposed = false;

    return {
        dispose: () => {
            if (disposed) {
                return;
            }
            disposed = true;

            for (const element of marked) {
                const count = (counts.get(element) ?? 1) - 1;
                if (count > 0) {
                    counts.set(element, count);
                } else {
                    counts.delete(element);
                    element.removeAttribute(DRAGGING_ATTRIBUTE);
                }
            }
        },
    };
}
