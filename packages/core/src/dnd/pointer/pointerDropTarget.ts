import type { Event } from '../../events';
import { Emitter } from '../../events';
import { CompositeDisposable } from '../../lifecycle';
import {
    createOverlayElements,
    renderAnchoredOverlay,
    renderInPlaceOverlay,
} from '../dropOverlay';
import type {
    CanDisplayOverlay,
    DropTargetTargetModel,
    DroptargetEvent,
    DroptargetOverlayModel,
    IDropTarget,
    MeasuredValue,
    Position} from '../droptarget';
import {
    calculateQuadrantAsPercentage,
    calculateQuadrantAsPixels,
    WillShowOverlayEvent,
} from '../droptarget';
import type { DropTargetCompassOptions } from '../compass';
import {
    CompassOverlay,
    compassDragOver,
    offeredCompassZones,
} from '../compass';
import { PointerDragController } from './pointerDragController';
import type { IPointerDropTargetHandle, PointerDragEvent } from './types';

const DEFAULT_ACTIVATION_SIZE: MeasuredValue = {
    value: 20,
    type: 'percentage',
};

export interface PointerDropTargetOptions {
    canDisplayOverlay: CanDisplayOverlay;
    acceptedTargetZones: Position[];
    overlayModel?: DroptargetOverlayModel;
    /** Render into an external anchor container (floating groups, layout root). */
    getOverrideTarget?: () => DropTargetTargetModel | undefined;
    /** Outline element for positioning; falls back to the drop element. */
    getOverlayOutline?: () => HTMLElement | null;
    className?: string;
    /** Drop compass (W1-22); while `enabled()`, it replaces edge hit-testing. */
    compass?: DropTargetCompassOptions;
}

/** Pointer-driven counterpart to `Droptarget` with identical visual output. */
export class PointerDropTarget
    extends CompositeDisposable
    implements IDropTarget
{
    private _targetElement: HTMLElement | undefined;
    private _overlayElement: HTMLElement | undefined;
    private _state: Position | undefined;
    private _acceptedTargetZonesSet: Set<Position>;
    private _compass: CompassOverlay | undefined;
    /** Whether this target is showing a preview (in place or anchored). */
    private _previewShown = false;
    /** Set by a drag over in the current pointer move (root compass only). */
    private _overThisMove = false;

    private readonly _onDrop = new Emitter<DroptargetEvent>();
    readonly onDrop: Event<DroptargetEvent> = this._onDrop.event;

    private readonly _onWillShowOverlay = new Emitter<WillShowOverlayEvent>();
    readonly onWillShowOverlay: Event<WillShowOverlayEvent> =
        this._onWillShowOverlay.event;

    private _disabled = false;

    get disabled(): boolean {
        return this._disabled;
    }

    set disabled(value: boolean) {
        this._disabled = value;
        if (value) {
            this._compass?.remove();
            this._removeOverlay();
        }
    }

    get state(): Position | undefined {
        return this._state;
    }

    constructor(
        private readonly element: HTMLElement,
        private readonly options: PointerDropTargetOptions
    ) {
        super();

        this._acceptedTargetZonesSet = new Set(options.acceptedTargetZones);

        const handle: IPointerDropTargetHandle = {
            element: this.element,
            handleDragOver: (e) => this._onDragOver(e),
            handleDragLeave: () => this._onDragLeave(),
            handleDrop: (e) => this._onDropEvent(e),
        };

        const controller = PointerDragController.getInstance();
        this.addDisposables(
            this._onDrop,
            this._onWillShowOverlay,
            controller.registerTarget(handle)
        );

        if (options.compass?.kind === 'root') {
            // The controller only drags over the topmost target, so the
            // root never hears about moves over a group. Its outer-edge
            // targets stay on screen for the whole drag over the layout.
            this.addDisposables(
                controller.onDragMove((e) => this._onAnyDragMove(e)),
                controller.onDragEnd(() => this._endCompass()),
                controller.onDragCancel(() => this._endCompass())
            );
        }
    }

    private _compassEnabled(): boolean {
        return this.options.compass?.enabled() === true;
    }

    private _compassOverlay(): CompassOverlay {
        this._compass ??= new CompassOverlay(this.options.compass!.kind);
        return this._compass;
    }

    private _endCompass(): void {
        this._compass?.remove();
        this._clearCompassPreview();
    }

    private _onAnyDragMove(event: PointerDragEvent): void {
        if (this._overThisMove) {
            this._overThisMove = false;
            return;
        }
        if (!this._compassEnabled() || this._disabled) {
            this._compass?.remove();
            return;
        }
        const rect = this.element.getBoundingClientRect();
        const inside =
            event.clientX >= rect.left &&
            event.clientX <= rect.right &&
            event.clientY >= rect.top &&
            event.clientY <= rect.bottom;
        if (!inside) {
            this._endCompass();
            return;
        }
        // Over a group: show the outer-edge targets, none hovered.
        compassDragOver({
            overlay: this._compassOverlay(),
            host: this.element,
            zones: offeredCompassZones(
                this._acceptedTargetZonesSet,
                this.options.compass!
            ),
            clientX: event.clientX,
            clientY: event.clientY,
            claimed: true,
            canDisplay: () => false,
            willShow: (position) =>
                new WillShowOverlayEvent({
                    nativeEvent: event.pointerEvent,
                    position,
                }),
        });
    }

    private _compassDragOver(event: PointerDragEvent): void {
        this._overThisMove = true;
        const compass = this.options.compass!;
        const position = compassDragOver({
            overlay: this._compassOverlay(),
            host: this.element,
            zones: this._disabled
                ? []
                : offeredCompassZones(this._acceptedTargetZonesSet, compass),
            clientX: event.clientX,
            clientY: event.clientY,
            claimed: false,
            canDisplay: (position) =>
                this.options.canDisplayOverlay(event.pointerEvent, position),
            willShow: (position) => {
                const willShow = new WillShowOverlayEvent({
                    nativeEvent: event.pointerEvent,
                    position,
                });
                this._onWillShowOverlay.fire(willShow);
                return willShow;
            },
        });

        if (position === null) {
            this._clearCompassPreview();
            return;
        }
        if (this._state !== position || !this._previewShown) {
            this._renderPreview(position);
        }
        this._state = position;
    }

    /** Clear the preview this target showed, not a shared anchor in use elsewhere. */
    private _clearCompassPreview(): void {
        if (this._previewShown) {
            this._previewShown = false;
            this._removeOverlay();
            this.options.getOverrideTarget?.()?.clear();
        }
        this._state = undefined;
    }

    private _renderPreview(position: Position): void {
        const overrideTarget = this.options.getOverrideTarget?.();
        const outlineEl = this.options.getOverlayOutline?.() ?? this.element;
        const width = outlineEl.offsetWidth;
        const height = outlineEl.offsetHeight;
        this._previewShown = true;
        if (width === 0 || height === 0) {
            return;
        }
        if (overrideTarget) {
            renderAnchoredOverlay({
                outlineElement: outlineEl,
                targetModel: overrideTarget,
                quadrant: position,
                width,
                height,
                overlayModel: this.options.overlayModel,
                className: this.options.className,
            });
            return;
        }
        if (!this._targetElement) {
            const els = createOverlayElements();
            this._targetElement = els.dropzone;
            this._overlayElement = els.selection;
            this.element.classList.add('kx-drop-target');
            this.element.append(this._targetElement);
        }
        if (this._overlayElement) {
            renderInPlaceOverlay(
                this._overlayElement,
                position,
                width,
                height,
                this.options.overlayModel
            );
        }
    }

    /** The compass elements while shown, for tests and hosts that measure them. */
    get compass(): CompassOverlay | undefined {
        return this._compass?.mounted ? this._compass : undefined;
    }

    setTargetZones(zones: Position[]): void {
        this._acceptedTargetZonesSet = new Set(zones);
    }

    setOverlayModel(model: DroptargetOverlayModel): void {
        this.options.overlayModel = model;
    }

    override dispose(): void {
        this._compass?.remove();
        this._removeOverlay();
        super.dispose();
    }

    private _onDragOver(event: PointerDragEvent): void {
        if (this._disabled) {
            this._compass?.remove();
            this._removeOverlay();
            return;
        }

        if (this._compassEnabled()) {
            this._compassDragOver(event);
            return;
        }
        // Switched back to regions mid-drag.
        this._compass?.remove();

        const overrideTarget = this.options.getOverrideTarget?.();

        if (this._acceptedTargetZonesSet.size === 0) {
            if (overrideTarget) {
                return;
            }
            this._removeOverlay();
            return;
        }

        const outlineEl = this.options.getOverlayOutline?.() ?? this.element;
        const width = outlineEl.offsetWidth;
        const height = outlineEl.offsetHeight;

        if (width === 0 || height === 0) {
            return;
        }

        const rect = outlineEl.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        const quadrant = this._calculateQuadrant(x, y, width, height);

        if (quadrant === null) {
            this._removeOverlay();
            return;
        }

        if (!this.options.canDisplayOverlay(event.pointerEvent, quadrant)) {
            if (overrideTarget) {
                return;
            }
            this._removeOverlay();
            return;
        }

        const willShow = new WillShowOverlayEvent({
            nativeEvent: event.pointerEvent,
            position: quadrant,
        });
        this._onWillShowOverlay.fire(willShow);
        if (willShow.defaultPrevented) {
            this._removeOverlay();
            return;
        }

        if (overrideTarget) {
            renderAnchoredOverlay({
                outlineElement: outlineEl,
                targetModel: overrideTarget,
                quadrant,
                width,
                height,
                overlayModel: this.options.overlayModel,
                className: this.options.className,
            });
            this._state = quadrant;
            return;
        }

        if (!this._targetElement) {
            const els = createOverlayElements();
            this._targetElement = els.dropzone;
            this._overlayElement = els.selection;
            this._state = 'center';
            this.element.classList.add('kx-drop-target');
            this.element.append(this._targetElement);
        }

        if (this._overlayElement) {
            renderInPlaceOverlay(
                this._overlayElement,
                quadrant,
                width,
                height,
                this.options.overlayModel
            );
        }
        this._state = quadrant;
    }

    private _onDragLeave(): void {
        if (this._compassEnabled() || this._compass?.mounted) {
            // The root's outer-edge targets stay up while the drag is over
            // the layout; the next move re-renders them un-hovered.
            this._endCompass();
            return;
        }
        const overrideTarget = this.options.getOverrideTarget?.();
        // Anchor target owns its own lifecycle; just clear our latched
        // state so a subsequent pointerup doesn't fire a stale drop.
        if (overrideTarget) {
            this._state = undefined;
            overrideTarget.clear();
            return;
        }
        this._removeOverlay();
    }

    private _onDropEvent(event: PointerDragEvent): void {
        const state = this._state;
        const overrideTarget = this.options.getOverrideTarget?.();
        this._compass?.remove();
        this._previewShown = false;
        this._removeOverlay();
        overrideTarget?.clear();
        if (state) {
            this._onDrop.fire({
                position: state,
                nativeEvent: event.pointerEvent,
            });
        }
    }

    private _calculateQuadrant(
        x: number,
        y: number,
        width: number,
        height: number
    ): Position | null {
        const activation =
            this.options.overlayModel?.activationSize ??
            DEFAULT_ACTIVATION_SIZE;

        if (activation.type === 'percentage') {
            return calculateQuadrantAsPercentage(
                this._acceptedTargetZonesSet,
                x,
                y,
                width,
                height,
                activation.value
            );
        }

        return calculateQuadrantAsPixels(
            this._acceptedTargetZonesSet,
            x,
            y,
            width,
            height,
            activation.value
        );
    }

    private _removeOverlay(): void {
        if (this._targetElement) {
            this._previewShown = false;
            this._state = undefined;
            this._targetElement.parentElement?.classList.remove(
                'kx-drop-target'
            );
            this._targetElement.remove();
            this._targetElement = undefined;
            this._overlayElement = undefined;
        } else {
            this._state = undefined;
        }
    }
}
