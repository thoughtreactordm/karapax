import type { IDisposable } from '../lifecycle';
import { Event } from '../events';
import type {
    DroptargetEvent,
    DroptargetOverlayModel,
    DropTargetTargetModel,
    IDropTarget,
    Position,
    WillShowOverlayEvent,
} from '../dnd/droptarget';
import { html5Backend, pointerBackend } from '../dnd/backend';
import { Droptarget } from '../dnd/droptarget';
import { getPanelData } from '../dnd/dataTransfer';
import type { DockComponentOptions } from './options';
import { defineModule } from './modules';

const DEFAULT_ROOT_OVERLAY_MODEL: DroptargetOverlayModel = {
    activationSize: { type: 'pixels', value: 10 },
    size: { type: 'pixels', value: 20 },
};

export interface IRootDropTargetHost {
    readonly id: string;
    readonly element: HTMLElement;
    readonly options: DockComponentOptions;
    isGridEmpty(): boolean;
    /** Zone rules for the current drag landing on the outer edge. */
    canDropAtRoot?(): boolean;
    rootDropTargetOverrideTarget(): DropTargetTargetModel | undefined;
    /**
     * Build, fire, and return the verdict for an unhandled-drag-over event.
     * Implemented on the component side so the service stays free of
     * circular imports with the event class declared in dockComponent.
     */
    dispatchUnhandledDragOver(
        nativeEvent: DragEvent | PointerEvent,
        position: Position
    ): boolean;
}

export interface IRootDropTargetService extends IDisposable {
    /** Merged stream from both DnD backends. */
    readonly onWillShowOverlay: Event<WillShowOverlayEvent>;
    /** Merged stream from both DnD backends. */
    readonly onDrop: Event<DroptargetEvent>;
    /** Apply changed options (dndEdges). */
    setOptions(options: Partial<DockComponentOptions>): void;
    /**
     * Keyboard move mode: show the root preview at `hover` (if any) and, in
     * compass mode, the root compass offering `zones`, without a drag.
     */
    showMoveTarget(zones: readonly Position[], hover: Position | null): void;
    /** Clear what {@link showMoveTarget} showed. */
    clearMoveTarget(): void;
}

export class RootDropTargetService implements IRootDropTargetService {
    private readonly _html5Target: IDropTarget;
    private readonly _pointerTarget: IDropTarget;
    private readonly _compassEnabled: () => boolean;

    readonly onWillShowOverlay: Event<WillShowOverlayEvent>;
    readonly onDrop: Event<DroptargetEvent>;

    constructor(host: IRootDropTargetHost) {
        const canDisplayOverlay = (
            event: DragEvent | PointerEvent,
            position: Position
        ): boolean => {
            const data = getPanelData();

            if (data) {
                if (data.viewId !== host.id) {
                    return false;
                }
                if (host.canDropAtRoot?.() === false) {
                    return false;
                }
                if (position === 'center') {
                    // center drop target only allowed if no panels in primary
                    // grid; floating panels are allowed
                    return host.isGridEmpty();
                }
                return true;
            }

            if (position === 'center' && !host.isGridEmpty()) {
                // for external events only show the four-corner drag overlays,
                // disable center so external drag events can fall through to
                // the group and panel drop target handlers
                return false;
            }

            return host.dispatchUnhandledDragOver(event, position);
        };

        // Drop compass (W1-22): one target per outer edge, and a center
        // target only while the grid is empty. Zone rules hide them all.
        const compass = {
            kind: 'root' as const,
            enabled: () => host.options.dropOverlay === 'compass',
            allows: (position: Position) => {
                const data = getPanelData();
                if (data && data.viewId !== host.id) {
                    return false;
                }
                if (data && host.canDropAtRoot?.() === false) {
                    return false;
                }
                return position !== 'center' || host.isGridEmpty();
            },
        };

        this._compassEnabled = compass.enabled;

        const overlayModel =
            typeof host.options.dndEdges === 'object' &&
            host.options.dndEdges !== null
                ? host.options.dndEdges
                : DEFAULT_ROOT_OVERLAY_MODEL;

        this._html5Target = html5Backend.createDropTarget(host.element, {
            className: 'kx-drop-target-edge',
            canDisplayOverlay,
            acceptedTargetZones: ['top', 'bottom', 'left', 'right', 'center'],
            overlayModel,
            getOverrideTarget: () => host.rootDropTargetOverrideTarget(),
            compass,
        });

        this._pointerTarget = pointerBackend.createDropTarget(host.element, {
            className: 'kx-drop-target-edge',
            canDisplayOverlay,
            acceptedTargetZones: ['top', 'bottom', 'left', 'right', 'center'],
            overlayModel,
            getOverrideTarget: () => host.rootDropTargetOverrideTarget(),
            compass,
        });

        this.onWillShowOverlay = Event.any(
            this._html5Target.onWillShowOverlay,
            this._pointerTarget.onWillShowOverlay
        );
        this.onDrop = Event.any(
            this._html5Target.onDrop,
            this._pointerTarget.onDrop
        );

        // Apply initial-state options now that the targets exist; setOptions
        // handles dndEdges (disable + overlay model) and late changes.
        this.setOptions(host.options);
    }

    setOptions(options: Partial<DockComponentOptions>): void {
        if ('dndEdges' in options) {
            const disabled =
                typeof options.dndEdges === 'boolean' &&
                options.dndEdges === false;
            this._html5Target.disabled = disabled;
            this._pointerTarget.disabled = disabled;

            if (
                typeof options.dndEdges === 'object' &&
                options.dndEdges !== null
            ) {
                this._html5Target.setOverlayModel(options.dndEdges);
                this._pointerTarget.setOverlayModel(options.dndEdges);
            } else {
                this._html5Target.setOverlayModel(DEFAULT_ROOT_OVERLAY_MODEL);
                this._pointerTarget.setOverlayModel(DEFAULT_ROOT_OVERLAY_MODEL);
            }
        }
    }

    showMoveTarget(zones: readonly Position[], hover: Position | null): void {
        const target = this._html5Target;
        if (!(target instanceof Droptarget)) {
            return;
        }
        target.clearOverlay();
        if (this._compassEnabled()) {
            target.showCompass(zones, hover);
        }
        if (hover) {
            target.showOverlay(hover);
        }
    }

    clearMoveTarget(): void {
        if (this._html5Target instanceof Droptarget) {
            this._html5Target.clearOverlay();
        }
    }

    dispose(): void {
        this._html5Target.dispose();
        this._pointerTarget.dispose();
    }
}

export const RootDropTargetModule = defineModule<
    'rootDropTargetService',
    IRootDropTargetHost
>({
    name: 'RootDropTarget',
    serviceKey: 'rootDropTargetService',
    create: (host) => new RootDropTargetService(host),
});
