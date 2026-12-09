import { addDisposableListener } from '../events';
import { CompositeDisposable } from '../lifecycle';
import { PointerDragController } from '../dnd/pointer/pointerDragController';
import type {
    EdgeGroupAutoHideOptions,
    EdgeGroupPosition,
} from './dockShell';
import { EDGE_POSITIONS } from './dockShell';

/** How long a drag must hover a collapsed auto-hide rail to reveal it. */
export const EDGE_DRAG_REVEAL_DELAY = 400;

/**
 * What the controller needs from the dock. Rails are addressed by position;
 * the dock owns their state and the controller only decides when to change it.
 */
export interface IEdgeAutoHideHost {
    /** Element that contains every rail and sash; listeners attach here. */
    readonly rootElement: HTMLElement;
    getElement(position: EdgeGroupPosition): HTMLElement | undefined;
    /** The sash between the rail and the rest of the layout. */
    getSash(position: EdgeGroupPosition): HTMLElement | undefined;
    /** The settings in effect, or `undefined` when the rail is not auto-hide. */
    getAutoHide(
        position: EdgeGroupPosition
    ): Required<EdgeGroupAutoHideOptions> | undefined;
    isCollapsed(position: EdgeGroupPosition): boolean;
    /**
     * Collapse or reveal the rail. The dock must call
     * {@link EdgeAutoHideController.didChangeCollapsed} when the state changes,
     * whoever asked for the change.
     */
    setCollapsed(position: EdgeGroupPosition, collapsed: boolean): void;
}

interface PointerLocation {
    readonly position: EdgeGroupPosition;
    /** On the rail itself, as opposed to the sash next to it. */
    readonly onRail: boolean;
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * Decides when auto-hide edge rails reveal and collapse.
 *
 * A collapsed rail is revealed by pointer hover (after `openDelay`), a click
 * on its strip, focus moving into it, or a drag hovering it for
 * {@link EDGE_DRAG_REVEAL_DELAY}. A revealed rail is held open while the
 * pointer is over it or the sash next to it, focus is inside it, or a drag is
 * over it; `closeDelay` after the last of those ends, it collapses. Revealing
 * one rail collapses the others at once.
 *
 * While any sash is being dragged nothing reveals and nothing collapses: the
 * pointer crossing a rail mid-resize is not a hover, and a rail being resized
 * must not close under the pointer.
 */
export class EdgeAutoHideController extends CompositeDisposable {
    private _hover: PointerLocation | undefined;
    private _focus: EdgeGroupPosition | undefined;
    private _dragOver: EdgeGroupPosition | undefined;
    private _dragging = false;
    private _sashDragging = false;

    private _openTimer: Timer | undefined;
    private _dragTimer: Timer | undefined;
    private readonly _closeTimers = new Map<EdgeGroupPosition, Timer>();
    private _endSashDrag: (() => void) | undefined;

    constructor(private readonly host: IEdgeAutoHideHost) {
        super();

        const root = host.rootElement;
        const doc = root.ownerDocument;
        const pointerDrags = PointerDragController.getInstance();

        const endDrag = () => this._endDrag();
        doc.addEventListener('drop', endDrag, true);
        doc.addEventListener('dragend', endDrag, true);

        this.addDisposables(
            addDisposableListener(root, 'pointerover', (event) => {
                this._setHover(this._locate(event.target));
            }),
            addDisposableListener(root, 'pointerleave', () => {
                this._setHover(undefined);
            }),
            addDisposableListener(root, 'pointerdown', (event) => {
                const target = event.target as Element | null;
                if (target?.closest?.('.kx-sash')) {
                    this._beginSashDrag();
                }
            }),
            addDisposableListener(root, 'click', (event) => {
                const location = this._locate(event.target);
                if (location?.onRail) {
                    this._reveal(location.position);
                }
            }),
            addDisposableListener(root, 'focusin', (event) => {
                this._setFocus(this._locate(event.target));
            }),
            addDisposableListener(root, 'focusout', (event) => {
                this._setFocus(this._locate(event.relatedTarget));
            }),

            // HTML5 drags, including ones that start outside the dock. Capture
            // phase: drop targets may stop these from bubbling.
            addDisposableListener(
                root,
                'dragover',
                (event) => {
                    this._dragging = true;
                    const location = this._locate(event.target);
                    this._setDragOver(
                        location?.onRail ? location.position : undefined
                    );
                },
                true
            ),
            addDisposableListener(
                root,
                'dragleave',
                (event) => {
                    const to = event.relatedTarget as Node | null;
                    if (!to || !root.contains(to)) {
                        // Left the dock; it may never come back.
                        this._endDrag();
                    }
                },
                true
            ),
            {
                dispose: () => {
                    doc.removeEventListener('drop', endDrag, true);
                    doc.removeEventListener('dragend', endDrag, true);
                },
            },

            // Pointer-backend drags (touch) dispatch no drag events.
            pointerDrags.onDragStart(() => {
                this._dragging = true;
                this._clearOpenTimer();
            }),
            pointerDrags.onDragMove((event) => {
                if (this._dragging) {
                    this._setDragOver(
                        this._railAt(event.clientX, event.clientY)
                    );
                }
            }),
            pointerDrags.onDragEnd(() => this._endDrag()),

            {
                dispose: () => {
                    this._endSashDrag?.();
                    this._clearOpenTimer();
                    this._clearDragTimer();
                    for (const timer of this._closeTimers.values()) {
                        clearTimeout(timer);
                    }
                    this._closeTimers.clear();
                },
            }
        );
    }

    /**
     * The dock reports every collapsed-state change here, including ones made
     * through the API.
     */
    didChangeCollapsed(position: EdgeGroupPosition): void {
        if (!this.host.getAutoHide(position)) {
            this._clearCloseTimer(position);
            return;
        }
        if (this.host.isCollapsed(position)) {
            this._clearCloseTimer(position);
            return;
        }

        // Only one auto-hide rail is open at a time.
        for (const other of EDGE_POSITIONS) {
            if (
                other !== position &&
                this.host.getAutoHide(other) &&
                !this.host.isCollapsed(other)
            ) {
                this.host.setCollapsed(other, true);
            }
        }

        this._evaluate(position);
    }

    /** Call after rails are added or removed or an `autoHide` setting changes. */
    refresh(): void {
        for (const position of EDGE_POSITIONS) {
            this._evaluate(position);
        }
    }

    private _locate(target: EventTarget | null): PointerLocation | undefined {
        if (!(target instanceof Node)) {
            return undefined;
        }
        for (const position of EDGE_POSITIONS) {
            if (this.host.getElement(position)?.contains(target)) {
                return { position, onRail: true };
            }
            if (this.host.getSash(position)?.contains(target)) {
                return { position, onRail: false };
            }
        }
        return undefined;
    }

    private _railAt(x: number, y: number): EdgeGroupPosition | undefined {
        for (const position of EDGE_POSITIONS) {
            const rect = this.host.getElement(position)?.getBoundingClientRect();
            if (
                rect &&
                rect.width > 0 &&
                rect.height > 0 &&
                x >= rect.left &&
                x < rect.right &&
                y >= rect.top &&
                y < rect.bottom
            ) {
                return position;
            }
        }
        return undefined;
    }

    private _isHidden(position: EdgeGroupPosition): boolean {
        return (
            !!this.host.getAutoHide(position) && this.host.isCollapsed(position)
        );
    }

    private _reveal(position: EdgeGroupPosition): void {
        if (this._isHidden(position)) {
            this.host.setCollapsed(position, false);
        }
    }

    private _setHover(next: PointerLocation | undefined): void {
        const previous = this._hover;
        if (
            previous?.position === next?.position &&
            previous?.onRail === next?.onRail
        ) {
            return;
        }
        this._hover = next;
        this._clearOpenTimer();

        // Entering the rail is what reveals it; resting on it after it
        // collapsed, or touching only its sash, does not.
        if (
            next?.onRail &&
            !this._sashDragging &&
            !this._dragging &&
            this._isHidden(next.position)
        ) {
            const position = next.position;
            const delay = this.host.getAutoHide(position)!.openDelay;
            if (delay > 0) {
                this._openTimer = setTimeout(() => {
                    this._openTimer = undefined;
                    this._reveal(position);
                }, delay);
            } else {
                this._reveal(position);
            }
        }

        if (previous && previous.position !== next?.position) {
            this._evaluate(previous.position);
        }
        if (next) {
            this._evaluate(next.position);
        }
    }

    private _setFocus(location: PointerLocation | undefined): void {
        const next = location?.onRail ? location.position : undefined;
        const previous = this._focus;
        if (previous === next) {
            return;
        }
        this._focus = next;
        if (next) {
            this._reveal(next);
            this._evaluate(next);
        }
        if (previous) {
            this._evaluate(previous);
        }
    }

    private _setDragOver(next: EdgeGroupPosition | undefined): void {
        const previous = this._dragOver;
        if (previous === next) {
            return;
        }
        this._dragOver = next;
        this._clearDragTimer();

        if (next && this._isHidden(next)) {
            this._dragTimer = setTimeout(() => {
                this._dragTimer = undefined;
                this._reveal(next);
            }, EDGE_DRAG_REVEAL_DELAY);
        }

        if (previous) {
            this._evaluate(previous);
        }
        if (next) {
            this._evaluate(next);
        }
    }

    private _endDrag(): void {
        this._dragging = false;
        this._setDragOver(undefined);
    }

    private _beginSashDrag(): void {
        if (this._sashDragging) {
            return;
        }
        this._sashDragging = true;
        this._clearOpenTimer();
        this._clearDragTimer();
        // Freeze: nothing collapses mid-resize.
        for (const position of [...this._closeTimers.keys()]) {
            this._clearCloseTimer(position);
        }

        // The same endings the splitview uses for its sash gesture.
        const doc = this.host.rootElement.ownerDocument;
        const end = () => {
            doc.removeEventListener('pointerup', end);
            doc.removeEventListener('pointercancel', end);
            doc.removeEventListener('contextmenu', end);
            this._endSashDrag = undefined;
            this._sashDragging = false;
            this.refresh();
        };
        doc.addEventListener('pointerup', end);
        doc.addEventListener('pointercancel', end);
        doc.addEventListener('contextmenu', end);
        this._endSashDrag = end;
    }

    private _isHeld(position: EdgeGroupPosition): boolean {
        return (
            this._hover?.position === position ||
            this._hasFocus(position) ||
            this._dragOver === position
        );
    }

    /**
     * Checked against the document, not only the focus events: an element
     * hidden while focused (a collapsing rail's content) does not reliably
     * fire `focusout`.
     */
    private _hasFocus(position: EdgeGroupPosition): boolean {
        if (this._focus !== position) {
            return false;
        }
        const element = this.host.getElement(position);
        const active = element?.ownerDocument.activeElement;
        if (element && active && element.contains(active)) {
            return true;
        }
        this._focus = undefined;
        return false;
    }

    /** Start or stop the rail's collapse countdown to match what holds it. */
    private _evaluate(position: EdgeGroupPosition): void {
        const autoHide = this.host.getAutoHide(position);
        if (
            !autoHide ||
            this.host.isCollapsed(position) ||
            this._sashDragging ||
            this._isHeld(position)
        ) {
            this._clearCloseTimer(position);
            return;
        }
        if (this._closeTimers.has(position)) {
            return;
        }
        this._closeTimers.set(
            position,
            setTimeout(() => {
                this._closeTimers.delete(position);
                if (this.host.getAutoHide(position)) {
                    this.host.setCollapsed(position, true);
                }
            }, autoHide.closeDelay)
        );
    }

    private _clearCloseTimer(position: EdgeGroupPosition): void {
        const timer = this._closeTimers.get(position);
        if (timer !== undefined) {
            clearTimeout(timer);
            this._closeTimers.delete(position);
        }
    }

    private _clearOpenTimer(): void {
        if (this._openTimer !== undefined) {
            clearTimeout(this._openTimer);
            this._openTimer = undefined;
        }
    }

    private _clearDragTimer(): void {
        if (this._dragTimer !== undefined) {
            clearTimeout(this._dragTimer);
            this._dragTimer = undefined;
        }
    }
}
