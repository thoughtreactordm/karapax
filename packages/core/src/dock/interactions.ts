import { getPanelData } from '../dnd/dataTransfer';
import { markDragging } from '../dnd/dragState';
import { PointerDragController } from '../dnd/pointer/pointerDragController';
import { disableIframePointEvents, onSashGestureEnd } from '../dom';
import type { Event } from '../events';
import { addDisposableListener, Emitter } from '../events';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable } from '../lifecycle';
import type { IDockPanel } from './dockPanel';

/**
 * What the user is doing:
 *
 * - `'panel-drag'`: dragging a tab, or a tab group by its chip.
 * - `'group-drag'`: dragging a whole group by its header.
 * - `'external-drag'`: a drag that did not start in this dock (a file, a
 *   custom MIME payload, a tab from another dock) is over the dock.
 * - `'sash'`: resizing with any sash, including the one next to a rail.
 */
export type DockInteractionKind =
    | 'panel-drag'
    | 'group-drag'
    | 'external-drag'
    | 'sash';

/** A rectangle in viewport CSS pixels. A plain object, so it can cross IPC. */
export interface DockRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface DockInteractionPanel {
    readonly panel: IDockPanel;
    /** The panel's content rectangle when the event fired. */
    readonly rect: DockRect;
}

export interface DockInteractionEvent {
    readonly kind: DockInteractionKind;
    /**
     * The visible panels the interaction can cover or move: every visible
     * panel for a drag, the visible panels inside the resized split for a
     * sash. The end event lists the same panels (those still in the dock)
     * with their rectangles at that moment.
     */
    readonly affected: readonly DockInteractionPanel[];
}

/** Present on the dock root while a sash is being dragged. */
export const RESIZING_ATTRIBUTE = 'data-resizing';
/** Class of the transparent cover the `iframeShield` option adds. */
export const IFRAME_SHIELD_CLASS = 'kx-iframe-shield';

export interface IInteractionHost {
    /** The dock id panel drags carry, to tell this dock's drags apart. */
    readonly id: string;
    /** The outermost dock element, rails included. */
    readonly rootElement: HTMLElement;
    iframeShield(): boolean;
    /** The panels shown right now, optionally only those inside `within`. */
    visiblePanels(within?: Element): IDockPanel[];
    hasPanel(panel: IDockPanel): boolean;
    contentRect(panel: IDockPanel): DockRect;
    /** Every element panel content renders in; the shield covers each. */
    contentHosts(): HTMLElement[];
    /** The pointer moved during a sash drag. */
    didMoveSash(): void;
}

interface ActiveInteraction {
    readonly kind: DockInteractionKind;
    readonly panels: readonly IDockPanel[];
    end(): void;
}

export function toDockRect(rect: {
    left: number;
    top: number;
    width: number;
    height: number;
}): DockRect {
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
}

/**
 * Tracks the dock's pointer interactions and reports each as a start/end
 * pair. The end always fires exactly once per start, whichever way the
 * gesture finishes: a drop, Escape, a drop outside the window,
 * `pointercancel`, the window losing focus, a `dragend` without a `drop`,
 * the drag leaving the dock (external drags), or the dock being disposed.
 *
 * Only one interaction is open at a time; starting another ends the first.
 */
export class DockInteractions extends CompositeDisposable {
    private readonly _onDidStart = new Emitter<DockInteractionEvent>();
    readonly onDidStart: Event<DockInteractionEvent> = this._onDidStart.event;

    private readonly _onDidEnd = new Emitter<DockInteractionEvent>();
    readonly onDidEnd: Event<DockInteractionEvent> = this._onDidEnd.event;

    private _active: ActiveInteraction | undefined;
    /** The target of the latest `dragenter` anywhere in the document. */
    private _lastDragEnter: EventTarget | null = null;

    get current(): DockInteractionKind | undefined {
        return this._active?.kind;
    }

    constructor(private readonly host: IInteractionHost) {
        super();

        const root = host.rootElement;
        const doc = root.ownerDocument;
        const pointerDrags = PointerDragController.getInstance();

        this.addDisposables(
            // First, so the end event fires while the emitters still work.
            {
                dispose: () => {
                    const active = pointerDrags.active;
                    if (active && this._owns(active.source)) {
                        // Cancelling ends the interaction through onDragCancel.
                        pointerDrags.cancel();
                    }
                    this._active?.end();
                },
            },
            this._onDidStart,
            this._onDidEnd,

            // Sashes: bubble phase, so the splitview has already marked the
            // sash it started dragging.
            addDisposableListener(root, 'pointerdown', (event) => {
                const sash = (event.target as Element | null)?.closest?.(
                    '.kx-sash[data-dragging]'
                );
                if (sash && this._owns(sash)) {
                    this._beginSash(sash);
                }
            }),

            // HTML5 drags of this dock's tabs and groups. Bubble phase: the
            // drag source has set the transfer data by now.
            addDisposableListener(root, 'dragstart', (event) => {
                this._onHtml5DragStart(event);
            }),

            // External drags. Capture phase on the document: drop targets
            // may stop these events, and leaving the dock is only visible
            // from outside it.
            addDisposableListener(
                doc,
                'dragenter',
                (event) => this._onDragEnter(event),
                true
            ),
            addDisposableListener(
                doc,
                'dragleave',
                (event) => this._onDragLeave(event),
                true
            ),

            // Pointer-backend drags (touch and pen, or every input with
            // `dndStrategy: 'pointer'`) dispatch no drag events.
            pointerDrags.onDragStart(() => this._onPointerDragStart())
        );
    }

    /** End the open interaction, if any. */
    end(): void {
        this._active?.end();
    }

    private _owns(element: Element): boolean {
        // A dock nested in a panel has its own root; its gestures are its own.
        return element.closest('.kx-shell') === this.host.rootElement;
    }

    private _beginSash(sash: Element): void {
        const doc = this.host.rootElement.ownerDocument;
        const within =
            sash.closest('.kx-split-view-container') ?? this.host.rootElement;
        this._begin('sash', within, (end) => [
            onSashGestureEnd(doc, end),
            addDisposableListener(doc, 'pointermove', () =>
                this.host.didMoveSash()
            ),
        ]);
    }

    private _onHtml5DragStart(event: DragEvent): void {
        if (event.defaultPrevented) {
            return;
        }
        const data = getPanelData();
        if (!data || data.viewId !== this.host.id) {
            // Not one of ours (a draggable inside panel content, say): it
            // reports as an external drag once it enters the dock.
            return;
        }
        const source = event.target as HTMLElement;
        const doc = this.host.rootElement.ownerDocument;
        const win = doc.defaultView;
        const kind: DockInteractionKind =
            data.panelId === null && data.tabGroupId === undefined
                ? 'group-drag'
                : 'panel-drag';

        this._begin(kind, undefined, (end) => [
            // `dragend` always reaches the source, even one a drop moved out
            // of the document, so listen on it directly as well.
            addDisposableListener(source, 'dragend', end),
            addDisposableListener(doc, 'dragend', end, true),
            ...this._dropEnds(doc, end),
            ...(win ? [addDisposableListener(win, 'blur', end)] : []),
        ]);
    }

    private _onDragEnter(event: DragEvent): void {
        this._lastDragEnter = event.target;
        const root = this.host.rootElement;
        const inside = root.contains(event.target as Node | null);

        if (this._active) {
            if (this._active.kind === 'external-drag' && !inside) {
                this._active.end();
            }
            return;
        }
        if (!inside) {
            return;
        }

        const doc = root.ownerDocument;
        const win = doc.defaultView;
        this._begin('external-drag', undefined, (end) => {
            // An iframe would swallow the drag events, so the dock would never
            // see the drag leave or drop.
            const iframes = disableIframePointEvents(root);
            return [
                { dispose: () => iframes.release() },
                ...this._dropEnds(doc, end),
                addDisposableListener(doc, 'dragend', end, true),
                ...(win ? [addDisposableListener(win, 'blur', end)] : []),
                // The page sees no pointer events while a native drag is in
                // progress, so a pointerdown, or a move with no button held,
                // means it is over (a drop into a cross-origin frame, say).
                addDisposableListener(doc, 'pointerdown', end, true),
                addDisposableListener(
                    doc,
                    'pointermove',
                    (move) => {
                        if (move.buttons === 0) {
                            end();
                        }
                    },
                    true
                ),
            ];
        });
    }

    private _onDragLeave(event: DragEvent): void {
        const active = this._active;
        if (active?.kind !== 'external-drag') {
            return;
        }
        const root = this.host.rootElement;
        const to = event.relatedTarget as Node | null;
        if (to) {
            if (!root.contains(to)) {
                active.end();
            }
            return;
        }
        // Without a related target: the browser fires `dragenter` on the new
        // element before `dragleave` on the old one, so a newer `dragenter`
        // inside the dock means the drag is still over it. None means it left
        // the window, or was cancelled with Escape.
        const latest = this._lastDragEnter;
        if (
            latest !== event.target &&
            latest instanceof Node &&
            root.contains(latest)
        ) {
            return;
        }
        active.end();
    }

    private _onPointerDragStart(): void {
        const pointerDrags = PointerDragController.getInstance();
        const drag = pointerDrags.active;
        if (!drag || !this._owns(drag.source)) {
            return;
        }
        const data = getPanelData();
        const kind: DockInteractionKind =
            data && data.panelId === null && data.tabGroupId === undefined
                ? 'group-drag'
                : 'panel-drag';
        const doc = this.host.rootElement.ownerDocument;
        const win = doc.defaultView;

        this._begin(kind, undefined, (end) => [
            pointerDrags.onDragEnd(end),
            pointerDrags.onDragCancel(end),
            // Cancelling ends the interaction through onDragCancel.
            addDisposableListener(
                doc,
                'keydown',
                (event) => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopPropagation();
                        pointerDrags.cancel();
                    }
                },
                true
            ),
            ...(win
                ? [addDisposableListener(win, 'blur', () => pointerDrags.cancel())]
                : []),
        ]);
    }

    /**
     * A drop ends the drag once the drop handlers have run, so the end event
     * sees the new layout.
     */
    private _dropEnds(doc: Document, end: () => void): IDisposable[] {
        let timer: ReturnType<typeof setTimeout> | undefined;
        return [
            addDisposableListener(
                doc,
                'drop',
                () => {
                    timer ??= setTimeout(end, 0);
                },
                true
            ),
            {
                dispose: () => {
                    if (timer !== undefined) {
                        clearTimeout(timer);
                    }
                },
            },
        ];
    }

    private _begin(
        kind: DockInteractionKind,
        within: Element | undefined,
        wire: (end: () => void) => IDisposable[]
    ): void {
        this._active?.end();

        const host = this.host;
        const root = host.rootElement;
        const panels = host.visiblePanels(within);
        const teardown = new CompositeDisposable();

        const interaction: ActiveInteraction = {
            kind,
            panels,
            end: () => {
                if (this._active !== interaction) {
                    return;
                }
                this._active = undefined;
                teardown.dispose();
                this._onDidEnd.fire({
                    kind,
                    affected: this._measure(
                        panels.filter((panel) => host.hasPanel(panel))
                    ),
                });
            },
        };
        this._active = interaction;

        if (kind === 'sash') {
            root.setAttribute(RESIZING_ATTRIBUTE, '');
            teardown.addDisposables({
                dispose: () => root.removeAttribute(RESIZING_ATTRIBUTE),
            });
        } else {
            teardown.addDisposables(markDragging(root));
        }

        if (host.iframeShield()) {
            teardown.addDisposables(this._shield());
        }

        teardown.addDisposables(...wire(interaction.end));

        this._onDidStart.fire({ kind, affected: this._measure(panels) });
    }

    private _measure(panels: readonly IDockPanel[]): DockInteractionPanel[] {
        return panels.map((panel) => ({
            panel,
            rect: this.host.contentRect(panel),
        }));
    }

    /** A transparent cover over every panel content area. */
    private _shield(): IDisposable {
        const shields: HTMLElement[] = [];
        for (const host of this.host.contentHosts()) {
            const shield = host.ownerDocument.createElement('div');
            shield.className = IFRAME_SHIELD_CLASS;
            shield.setAttribute('aria-hidden', 'true');
            // Inline, so it covers even without structure.css; below the
            // drop overlays (z-index 1000) so they stay visible. It takes the
            // pointer even where an ancestor turned pointer events off (the
            // splitview does during a sash drag).
            shield.style.cssText =
                'position:absolute;inset:0;z-index:999;background:transparent;pointer-events:auto;';
            host.appendChild(shield);
            shields.push(shield);
        }
        return {
            dispose: () => {
                for (const shield of shields) {
                    shield.remove();
                }
            },
        };
    }
}
