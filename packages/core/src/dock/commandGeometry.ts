/**
 * Spatial neighbour search for keyboard commands (W1-20, spec section 15).
 * Clean-room. Pure geometry over rendered rectangles, so the main grid and
 * edge rails are treated alike.
 */

/** A spatial direction for keyboard commands. */
export type CommandDirection = 'left' | 'right' | 'up' | 'down';

export interface CommandRect {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

/** Rounding slack, in pixels, when comparing edges. */
const EPSILON = 0.5;

function overlap(a0: number, a1: number, b0: number, b1: number): number {
    return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/**
 * The candidate nearest to `from` in `direction`. A candidate counts when it
 * extends further in that direction than `from` and does not start behind
 * it. Candidates that overlap `from` along the other axis win over ones that
 * don't; then the smallest gap wins; then the most overlap; then the one
 * whose centre is nearest `from`'s centre along the other axis.
 */
export function findNeighbour<T>(
    from: CommandRect,
    candidates: readonly { item: T; rect: CommandRect }[],
    direction: CommandDirection
): T | undefined {
    const horizontal = direction === 'left' || direction === 'right';
    const fromCentre = horizontal
        ? (from.top + from.bottom) / 2
        : (from.left + from.right) / 2;

    let best:
        | { item: T; overlaps: boolean; gap: number; overlap: number; offset: number }
        | undefined;

    for (const { item, rect } of candidates) {
        let gap: number;
        switch (direction) {
            case 'right':
                if (
                    rect.right <= from.right + EPSILON ||
                    rect.left < from.left - EPSILON
                ) {
                    continue;
                }
                gap = rect.left - from.right;
                break;
            case 'left':
                if (
                    rect.left >= from.left - EPSILON ||
                    rect.right > from.right + EPSILON
                ) {
                    continue;
                }
                gap = from.left - rect.right;
                break;
            case 'down':
                if (
                    rect.bottom <= from.bottom + EPSILON ||
                    rect.top < from.top - EPSILON
                ) {
                    continue;
                }
                gap = rect.top - from.bottom;
                break;
            case 'up':
                if (
                    rect.top >= from.top - EPSILON ||
                    rect.bottom > from.bottom + EPSILON
                ) {
                    continue;
                }
                gap = from.top - rect.bottom;
                break;
        }
        gap = Math.max(0, gap);
        const shared = horizontal
            ? overlap(from.top, from.bottom, rect.top, rect.bottom)
            : overlap(from.left, from.right, rect.left, rect.right);
        const centre = horizontal
            ? (rect.top + rect.bottom) / 2
            : (rect.left + rect.right) / 2;
        const entry = {
            item,
            overlaps: shared > EPSILON,
            gap,
            overlap: shared,
            offset: Math.abs(centre - fromCentre),
        };
        if (!best || better(entry, best)) {
            best = entry;
        }
    }
    return best?.item;
}

function better(
    a: { overlaps: boolean; gap: number; overlap: number; offset: number },
    b: { overlaps: boolean; gap: number; overlap: number; offset: number }
): boolean {
    if (a.overlaps !== b.overlaps) {
        return a.overlaps;
    }
    if (Math.abs(a.gap - b.gap) > EPSILON) {
        return a.gap < b.gap;
    }
    if (Math.abs(a.overlap - b.overlap) > EPSILON) {
        return a.overlap > b.overlap;
    }
    return a.offset < b.offset;
}
