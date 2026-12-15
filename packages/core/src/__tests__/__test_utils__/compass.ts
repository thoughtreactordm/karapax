import type { Position } from '../../dnd/droptarget';

/** Mirrors the structure.css defaults. */
export const ZONE = 32;
export const GAP = 4;
export const INSET = 8;

export interface Box {
    left: number;
    top: number;
    width: number;
    height: number;
}

function toRect(box: Box): DOMRect {
    return {
        left: box.left,
        top: box.top,
        right: box.left + box.width,
        bottom: box.top + box.height,
        width: box.width,
        height: box.height,
        x: box.left,
        y: box.top,
        toJSON: () => ({}),
    } as DOMRect;
}

/** Where structure.css puts a zone of a compass mounted in `host`. */
export function zoneBox(
    kind: 'group' | 'root',
    position: Position,
    host: Box
): Box {
    const cx = host.left + host.width / 2;
    const cy = host.top + host.height / 2;
    const centred = (x: number, y: number): Box => ({
        left: x - ZONE / 2,
        top: y - ZONE / 2,
        width: ZONE,
        height: ZONE,
    });
    const offset = ZONE + GAP;
    if (kind === 'group') {
        switch (position) {
            case 'center':
                return centred(cx, cy);
            case 'left':
                return centred(cx - offset, cy);
            case 'right':
                return centred(cx + offset, cy);
            case 'top':
                return centred(cx, cy - offset);
            case 'bottom':
                return centred(cx, cy + offset);
        }
    }
    switch (position) {
        case 'center':
            return centred(cx, cy);
        case 'left':
            return centred(host.left + INSET + ZONE / 2, cy);
        case 'right':
            return centred(host.left + host.width - INSET - ZONE / 2, cy);
        case 'top':
            return centred(cx, host.top + INSET + ZONE / 2);
        case 'bottom':
            return centred(cx, host.top + host.height - INSET - ZONE / 2);
    }
}

/** The client point at the middle of a zone. */
export function zoneCentre(
    kind: 'group' | 'root',
    position: Position,
    host: Box
): { clientX: number; clientY: number } {
    const box = zoneBox(kind, position, host);
    return {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
    };
}

/**
 * Give elements layout jsdom lacks: `boxes` for chosen elements, and the
 * structure.css geometry for compass zones inside them. Everything else
 * measures 0. Restored by `vi.restoreAllMocks()`.
 */
export function stubLayout(boxes: Map<Element, Box>): void {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: HTMLElement) {
            const zone = this.dataset.compassZone as Position | undefined;
            const compass = this.parentElement;
            const host = compass?.parentElement;
            if (zone && compass && host) {
                const hostBox = boxes.get(host);
                if (!hostBox) {
                    return toRect({ left: 0, top: 0, width: 0, height: 0 });
                }
                const kind = compass.dataset.compass as 'group' | 'root';
                return toRect(zoneBox(kind, zone, hostBox));
            }
            const box = boxes.get(this);
            return box ? toRect(box) : original.call(this);
        }
    );
    for (const [element, box] of boxes) {
        vi.spyOn(element as HTMLElement, 'offsetWidth', 'get').mockReturnValue(
            box.width
        );
        vi.spyOn(element as HTMLElement, 'offsetHeight', 'get').mockReturnValue(
            box.height
        );
    }
}

export function zonesOf(host: Element): string[] {
    return Array.from(
        host.querySelectorAll<HTMLElement>(
            ':scope > .kx-compass > [data-compass-zone]'
        )
    ).map(
        (el) => el.dataset.compassZone!
    );
}
