import type { Event } from '../events';
import { Emitter } from '../events';
import { CompositeDisposable } from '../lifecycle';
import type { IDockPanel } from './dockPanel';
import type { EdgeGroupPosition } from './dockShell';
import type { DockRect } from './interactions';

/** Something drawn by the engine above a panel's content. */
export interface DockPanelCover {
    /** Today only rails revealed as overlays (`autoHide` with `reveal: 'overlay'`). */
    readonly kind: 'edge-rail';
    readonly position: EdgeGroupPosition;
    /** The cover's rectangle, in viewport CSS pixels. */
    readonly rect: DockRect;
}

export interface DockPanelGeometryChangeEvent {
    readonly panel: IDockPanel;
    /**
     * The panel's content rectangle in viewport CSS pixels. For a hidden
     * panel (a background tab, say) this is where its content would be.
     */
    readonly rect: DockRect;
    /** Whether the panel's content is on screen. */
    readonly visible: boolean;
    /** Engine-drawn layers overlapping the content; empty when none. */
    readonly coveredBy: readonly DockPanelCover[];
}

export interface IPanelGeometryHost {
    isSuspended(): boolean;
    panels(): IDockPanel[];
    measure(panel: IDockPanel): { rect: DockRect; visible: boolean };
    /** Every cover, and the panels drawn inside it (which it can't cover). */
    covers(): { cover: DockPanelCover; contains: (panel: IDockPanel) => boolean }[];
}

function sameRect(a: DockRect, b: DockRect): boolean {
    return (
        a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
    );
}

function overlaps(a: DockRect, b: DockRect): boolean {
    return (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
    );
}

function sameCovers(
    a: readonly DockPanelCover[],
    b: readonly DockPanelCover[]
): boolean {
    return (
        a.length === b.length &&
        a.every(
            (cover, i) =>
                cover.kind === b[i].kind &&
                cover.position === b[i].position &&
                sameRect(cover.rect, b[i].rect)
        )
    );
}

/**
 * Reports `onDidPanelGeometryChange`. A layout pass calls {@link schedule};
 * at the next animation frame every panel is measured and the ones whose
 * visibility, rectangle (while visible) or covers changed since the last
 * report get one event each. So a panel gets at most one event per frame,
 * and a pass that changes nothing reports nothing.
 *
 * Nothing is measured while nobody listens; the first listener gets the
 * current geometry of every panel. A suspended dock is not measured; on
 * resume one event fires for every panel that changed in the meantime.
 */
export class PanelGeometryTracker extends CompositeDisposable {
    private readonly _onDidChange = new Emitter<DockPanelGeometryChangeEvent>();
    private readonly _last = new Map<IDockPanel, DockPanelGeometryChangeEvent>();
    private _listeners = 0;
    private _frame: number | undefined;

    readonly onDidChange: Event<DockPanelGeometryChangeEvent> = (listener) => {
        const subscription = this._onDidChange.event(listener);
        this._listeners++;
        if (this._listeners === 1) {
            this.schedule();
        }
        let disposed = false;
        return {
            dispose: () => {
                if (disposed) {
                    return;
                }
                disposed = true;
                subscription.dispose();
                this._listeners--;
                if (this._listeners === 0) {
                    this._last.clear();
                }
            },
        };
    };

    constructor(private readonly host: IPanelGeometryHost) {
        super();
        this.addDisposables(this._onDidChange, {
            dispose: () => {
                if (this._frame !== undefined) {
                    cancelAnimationFrame(this._frame);
                    this._frame = undefined;
                }
                this._last.clear();
            },
        });
    }

    /** Measure at the next animation frame. Cheap to call repeatedly. */
    schedule(): void {
        if (
            this.isDisposed ||
            this._listeners === 0 ||
            this.host.isSuspended() ||
            this._frame !== undefined
        ) {
            return;
        }
        this._frame = requestAnimationFrame(() => {
            this._frame = undefined;
            this.flush();
        });
    }

    /** Measure now and report what changed. */
    flush(): void {
        if (this.isDisposed || this._listeners === 0 || this.host.isSuspended()) {
            return;
        }

        const panels = this.host.panels();
        const present = new Set(panels);
        for (const panel of [...this._last.keys()]) {
            if (!present.has(panel)) {
                this._last.delete(panel);
            }
        }

        const covers = this.host.covers();
        const changed: DockPanelGeometryChangeEvent[] = [];

        for (const panel of panels) {
            const { rect, visible } = this.host.measure(panel);
            const coveredBy = visible
                ? covers
                      .filter(
                          (entry) =>
                              !entry.contains(panel) &&
                              overlaps(entry.cover.rect, rect)
                      )
                      .map((entry) => entry.cover)
                : [];
            const next: DockPanelGeometryChangeEvent = {
                panel,
                rect,
                visible,
                coveredBy,
            };
            const last = this._last.get(panel);
            const isChange =
                !last ||
                last.visible !== visible ||
                (visible &&
                    (!sameRect(last.rect, rect) ||
                        !sameCovers(last.coveredBy, coveredBy)));
            if (isChange) {
                this._last.set(panel, next);
                changed.push(next);
            }
        }

        for (const event of changed) {
            this._onDidChange.fire(event);
        }
    }
}
