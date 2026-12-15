/**
 * Drop compass (W1-22, spec section 16). Clean-room.
 *
 * The opt-in alternative to the region overlay (`dropOverlay: 'compass'`).
 * Instead of reading the drop position from how close the pointer is to an
 * edge, the target shows small headless zone elements and the drop position
 * is the zone under the pointer:
 *
 * - `'group'`: a five-way indicator (center, left, right, top, bottom)
 *   centred over the hovered group.
 * - `'root'`: one target on each outer edge of the layout (docking beside the
 *   whole layout, or into a removed edge rail), plus a center target that is
 *   only offered while the grid is empty.
 *
 * The compass mounts inside the drop target's own element (never the wider
 * overlay outline), so pointer events on its zones still reach the target.
 *
 * Karapax renders structure only: a container with `data-compass` and one
 * element per offered zone with `data-compass-zone` and, while hovered,
 * `data-hover`. `structure.css` positions them; the host styles them.
 * Hit-testing reads the zones' rendered rectangles, so whatever size the host
 * gives them is the size that hits.
 */

import type { WillShowOverlayEvent, Position } from './droptarget';

export type DropOverlayStyle = 'regions' | 'compass';

export type CompassKind = 'group' | 'root';

export const COMPASS_CLASS = 'kx-compass';
export const COMPASS_ZONE_CLASS = 'kx-compass-zone';
/** On the element a compass is mounted in, so it can be positioned. */
export const COMPASS_HOST_CLASS = 'kx-compass-host';

/** Render order; also the order hit-testing checks overlapping zones in. */
export const COMPASS_ZONES: readonly Position[] = [
    'center',
    'left',
    'right',
    'top',
    'bottom',
];

export interface CompassRect {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

/**
 * The zone whose rectangle contains the point (edges included), or `null`.
 * Zones are checked in the order given, so the first match wins an overlap.
 */
export function hitTestCompass(
    zones: Iterable<readonly [Position, CompassRect]>,
    x: number,
    y: number
): Position | null {
    for (const [position, rect] of zones) {
        if (
            rect.right > rect.left &&
            rect.bottom > rect.top &&
            x >= rect.left &&
            x <= rect.right &&
            y >= rect.top &&
            y <= rect.bottom
        ) {
            return position;
        }
    }
    return null;
}

/** Drop target options that turn on the compass. */
export interface DropTargetCompassOptions {
    readonly kind: CompassKind;
    /** Read on every drag over, so a live `dropOverlay` change applies at once. */
    enabled(): boolean;
    /**
     * Zone and lock rules for the current drag. A position refused here is
     * not rendered at all.
     */
    allows(position: Position): boolean;
}

/** Every mounted compass, so a finished drag can take them all down. */
const mountedCompasses = new Set<CompassOverlay>();
const watchedDocuments = new WeakSet<Document>();

/**
 * A drop or drag end anywhere ends every compass in that document. Targets
 * normally remove their own on dragleave, but a drop handled elsewhere (a
 * nested target stopping propagation, a root target over a group) leaves no
 * dragleave behind. Drop state lives on the targets, so removing the
 * elements early in the capture phase doesn't lose the drop.
 */
function watchDocument(doc: Document): void {
    if (watchedDocuments.has(doc)) {
        return;
    }
    watchedDocuments.add(doc);
    const removeAll = () => {
        for (const compass of [...mountedCompasses]) {
            if (compass.element.ownerDocument === doc) {
                compass.remove();
            }
        }
    };
    doc.addEventListener('drop', removeAll, true);
    doc.addEventListener('dragend', removeAll, true);
}

/** The headless compass elements for one drop target. */
export class CompassOverlay {
    readonly element: HTMLElement;
    private readonly _zones = new Map<Position, HTMLElement>();
    private _hover: Position | null = null;

    constructor(readonly kind: CompassKind) {
        this.element = document.createElement('div');
        this.element.className = COMPASS_CLASS;
        this.element.dataset.compass = kind;
    }

    get mounted(): boolean {
        return this.element.parentElement !== null;
    }

    /** Offered zones, in render order. */
    get zones(): Position[] {
        return [...this._zones.keys()];
    }

    get hover(): Position | null {
        return this._hover;
    }

    zoneElement(position: Position): HTMLElement | undefined {
        return this._zones.get(position);
    }

    /**
     * Mount into `host` (once) and render exactly `zones`. Zone elements that
     * stay offered are kept, so the one under the pointer isn't replaced
     * mid-drag (which would upset the browser's dragenter/dragleave pairing).
     */
    show(host: HTMLElement, zones: readonly Position[]): void {
        if (this.element.parentElement !== host) {
            this.element.parentElement?.classList.remove(COMPASS_HOST_CLASS);
            host.classList.add(COMPASS_HOST_CLASS);
            host.append(this.element);
            mountedCompasses.add(this);
            watchDocument(host.ownerDocument);
        }
        const wanted = new Set(zones);
        for (const [position, el] of this._zones) {
            if (!wanted.has(position)) {
                el.remove();
                this._zones.delete(position);
                if (this._hover === position) {
                    this._hover = null;
                }
            }
        }
        let previous: HTMLElement | null = null;
        for (const position of COMPASS_ZONES) {
            if (!wanted.has(position)) {
                continue;
            }
            let el = this._zones.get(position);
            if (!el) {
                el = document.createElement('div');
                el.className = COMPASS_ZONE_CLASS;
                el.dataset.compassZone = position;
                this._zones.set(position, el);
                if (previous) {
                    previous.after(el);
                } else {
                    this.element.prepend(el);
                }
            }
            previous = el;
        }
        this.element.dataset.zones = [...this._zones.keys()].join(' ');
    }

    /** The offered zone under the client point, or `null`. */
    hitTest(clientX: number, clientY: number): Position | null {
        const rects: [Position, CompassRect][] = [];
        for (const [position, el] of this._zones) {
            rects.push([position, el.getBoundingClientRect()]);
        }
        return hitTestCompass(rects, clientX, clientY);
    }

    setHover(position: Position | null): void {
        if (position !== null && !this._zones.has(position)) {
            position = null;
        }
        if (this._hover === position) {
            return;
        }
        if (this._hover) {
            this._zones.get(this._hover)?.removeAttribute('data-hover');
        }
        this._hover = position;
        if (position) {
            this._zones.get(position)?.setAttribute('data-hover', '');
            this.element.dataset.hover = position;
        } else {
            delete this.element.dataset.hover;
        }
    }

    remove(): void {
        mountedCompasses.delete(this);
        this.setHover(null);
        this.element.parentElement?.classList.remove(COMPASS_HOST_CLASS);
        this.element.remove();
    }
}

/**
 * The positions to offer: those the target accepts at all and the compass's
 * zone and lock rules allow. The root never offers a compass center unless
 * its own rules say so (an empty grid).
 */
export function offeredCompassZones(
    accepted: ReadonlySet<Position>,
    compass: DropTargetCompassOptions
): Position[] {
    return COMPASS_ZONES.filter(
        (position) => accepted.has(position) && compass.allows(position)
    );
}

/**
 * One compass drag-over step, shared by both DnD backends: render the
 * offered zones, hit-test the pointer, and vet the hovered zone with
 * `canDisplay` and the (vetoable) will-show event. Returns the drop position,
 * or `null` when the pointer is on no usable zone. `claimed` means another
 * target already took this event, so nothing here may be hovered.
 */
export function compassDragOver(args: {
    overlay: CompassOverlay;
    host: HTMLElement;
    zones: readonly Position[];
    clientX: number;
    clientY: number;
    claimed: boolean;
    canDisplay(position: Position): boolean;
    willShow(position: Position): WillShowOverlayEvent;
}): Position | null {
    if (args.zones.length === 0) {
        args.overlay.remove();
        return null;
    }
    args.overlay.show(args.host, args.zones);

    let hovered = args.claimed
        ? null
        : args.overlay.hitTest(args.clientX, args.clientY);
    if (hovered && !args.canDisplay(hovered)) {
        hovered = null;
    }
    if (hovered && args.willShow(hovered).defaultPrevented) {
        hovered = null;
    }
    args.overlay.setHover(hovered);
    return hovered;
}
