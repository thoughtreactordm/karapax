import type { Position} from '../dnd/droptarget';
import { positionToDirection } from '../dnd/droptarget';
import type { DockComponent } from '../dock/dockComponent';
import type { Box } from '../types';
import type { DockGroupPanel } from '../dock/dockGroupPanel';
import type {
    DockGroupActivePanelChangeEvent,
    DockGroupLocation,
} from '../dock/dockGroupPanelModel';
import type { GroupLock } from '../dock/zones';
import type { DockHeaderPosition } from '../dock/options';
import type { Event } from '../events';
import { Emitter } from '../events';
import type {
    GridviewPanelApi,
    SizeEvent} from './gridviewPanelApi';
import {
    GridviewPanelApiImpl
} from './gridviewPanelApi';
import type {
    EdgeGroupAutoHide,
    EdgeGroupAutoHideOptions,
} from '../dock/dockShell';

export interface DockGroupMoveParams {
    group?: DockGroupPanel;
    position?: Position;
    /**
     * The index to place the panel within a group, only applicable if the placement is within an existing group
     */
    index?: number;
    /**
     * Whether to skip setting the group as active after moving
     */
    skipSetActive?: boolean;
}

export interface DockGroupPanelCollapsedChangeEvent {
    readonly isCollapsed: boolean;
}

export interface DockGroupPanelApi extends GridviewPanelApi {
    readonly onDidLocationChange: Event<DockGroupPanelLocationChangeEvent>;
    /**
     * Fires when the active panel *within this group* changes. Scoped to the
     * group, in contrast to the component-level
     * `DockApi.onDidActivePanelChange` (which tracks the active panel across
     * the whole dock). Both carry an {@link DockOrigin} reporting
     * whether the change came from a user gesture or an API call.
     */
    readonly onDidActivePanelChange: Event<DockGroupActivePanelChangeEvent>;
    /**
     * Fired when an edge group's collapsed state changes.
     * Never fires for non-edge groups.
     */
    readonly onDidCollapsedChange: Event<DockGroupPanelCollapsedChangeEvent>;
    readonly location: DockGroupLocation;
    /**
     * The lock in effect: the group's own flags, then its zone's `lock`,
     * then `false`. Locks block user gestures and keyboard commands, not
     * API calls.
     */
    readonly lock: GroupLock;
    /**
     * Set some of the group's own lock flags; others are kept. Pass a flag
     * as `undefined` to inherit it from the zone again. Saved in `toJSON`.
     */
    setLock(lock: Partial<GroupLock>): void;
    /** The group's zone label, if any. */
    readonly zone: string | undefined;
    /**
     * Move the group into a zone (or out of any with `undefined`). Saved
     * in `toJSON`.
     */
    setZone(zone: string | undefined): void;
    /**
     * If you require the Window object
     */
    getWindow(): Window;
    moveTo(options: DockGroupMoveParams): void;
    setHeaderPosition(position: DockHeaderPosition): void;
    getHeaderPosition(): DockHeaderPosition;
    maximize(): void;
    isMaximized(): boolean;
    exitMaximized(): void;
    close(): void;
    /**
     * Collapse this group (edge groups only). No-op for non-edge groups.
     */
    collapse(): void;
    /**
     * Expand this group (edge groups only). No-op for non-edge groups.
     */
    expand(): void;
    /**
     * Returns true if this edge group is currently collapsed.
     * Always returns false for non-edge groups.
     */
    isCollapsed(): boolean;
    /**
     * The auto-hide settings in effect (edge groups only), or `undefined`
     * when the group does not auto-hide.
     */
    readonly autoHide: Required<EdgeGroupAutoHideOptions> | undefined;
    /**
     * Turn auto-hide on (`true` or settings) or off (`false`) for this edge
     * group. Saved in `toJSON`. No-op for non-edge groups.
     */
    setAutoHide(autoHide: EdgeGroupAutoHide): void;
}

export interface DockGroupPanelLocationChangeEvent {
    readonly location: DockGroupLocation;
}

const NOT_INITIALIZED_MESSAGE =
    'karapax: DockGroupPanelApiImpl not initialized';

export class DockGroupPanelApiImpl extends GridviewPanelApiImpl {
    private _group: DockGroupPanel | undefined;
    private _pendingSize: SizeEvent | undefined;

    readonly _onDidLocationChange =
        new Emitter<DockGroupPanelLocationChangeEvent>();
    readonly onDidLocationChange: Event<DockGroupPanelLocationChangeEvent> =
        this._onDidLocationChange.event;

    readonly _onDidActivePanelChange =
        new Emitter<DockGroupActivePanelChangeEvent>();
    readonly onDidActivePanelChange = this._onDidActivePanelChange.event;

    readonly _onDidCollapsedChange =
        new Emitter<DockGroupPanelCollapsedChangeEvent>();
    readonly onDidCollapsedChange: Event<DockGroupPanelCollapsedChangeEvent> =
        this._onDidCollapsedChange.event;

    get location(): DockGroupLocation {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        return this._group.model.location;
    }

    /**
     * The group's bounding box relative to the top-left of the dock root,
     * in pixels. Reflects the live rendered geometry, so it is only meaningful
     * once the layout has been sized.
     */
    get boundingBox(): Box | undefined {
        if (!this._group) {
            return undefined;
        }
        const root = this.accessor.element.getBoundingClientRect();
        const rect = this._group.element.getBoundingClientRect();
        return {
            left: rect.left - root.left,
            top: rect.top - root.top,
            width: rect.width,
            height: rect.height,
        };
    }

    get lock(): GroupLock {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        return this.accessor.getGroupLock(this._group);
    }

    setLock(lock: Partial<GroupLock>): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        this.accessor.setGroupLock(this._group, lock);
    }

    get zone(): string | undefined {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        return this._group.model.zone;
    }

    setZone(zone: string | undefined): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        this.accessor.setGroupZone(this._group, zone);
    }

    constructor(
        id: string,
        private readonly accessor: DockComponent
    ) {
        super(id, '__dockgroup__');

        this.addDisposables(
            this._onDidLocationChange,
            this._onDidActivePanelChange,
            this._onDidCollapsedChange,
            this._onDidVisibilityChange.event((event) => {
                // When becoming visible, apply any pending size change
                if (event.isVisible && this._pendingSize) {
                    super.setSize(this._pendingSize);
                    this._pendingSize = undefined;
                }
            })
        );
    }

    public override setSize(event: SizeEvent): void {
        // Always store the requested size
        this._pendingSize = { ...event };

        // Apply the size change immediately
        super.setSize(event);
    }

    close(): void {
        if (!this._group) {
            return;
        }
        const group = this._group;
        this.accessor.withOrigin('api', () => this.accessor.removeGroup(group));
    }

    getWindow(): Window {
        return globalThis.window;
    }

    setHeaderPosition(position: DockHeaderPosition): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        this._group.model.headerPosition = position;
    }

    getHeaderPosition(): DockHeaderPosition {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }
        return this._group.model.headerPosition;
    }

    moveTo(options: DockGroupMoveParams): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }

        const source = this._group;
        // One transaction, tagged `api`, even when a target group is created.
        this.accessor.withOrigin('api', () =>
            this.accessor.batch(() => {
                const group =
                    options.group ??
                    this.accessor.addGroup({
                        direction: positionToDirection(
                            options.position ?? 'right'
                        ),
                        skipSetActive: options.skipSetActive ?? false,
                    });

                this.accessor.moveGroupOrPanel({
                    from: { groupId: source.id },
                    to: {
                        group,
                        position: options.group
                            ? (options.position ?? 'center')
                            : 'center',
                        index: options.index,
                    },
                    skipSetActive: options.skipSetActive,
                });
            })
        );
    }

    maximize(): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }

        if (this.location.type !== 'grid') {
            // only grid groups can be maximized
            return;
        }

        this.accessor.maximizeGroup(this._group);
    }

    isMaximized(): boolean {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }

        return this.accessor.isMaximizedGroup(this._group);
    }

    exitMaximized(): void {
        if (!this._group) {
            throw new Error(NOT_INITIALIZED_MESSAGE);
        }

        if (this.isMaximized()) {
            this.accessor.exitMaximizedGroup();
        }
    }

    collapse(): void {
        if (!this._group) {
            return;
        }
        this.accessor.setEdgeGroupCollapsed(this._group, true);
    }

    expand(): void {
        if (!this._group) {
            return;
        }
        this.accessor.setEdgeGroupCollapsed(this._group, false);
    }

    isCollapsed(): boolean {
        if (!this._group) {
            return false;
        }
        return this.accessor.isEdgeGroupCollapsed(this._group);
    }

    get autoHide(): Required<EdgeGroupAutoHideOptions> | undefined {
        if (!this._group) {
            return undefined;
        }
        return this.accessor.getEdgeGroupAutoHide(this._group);
    }

    setAutoHide(autoHide: EdgeGroupAutoHide): void {
        if (!this._group) {
            return;
        }
        this.accessor.setEdgeGroupAutoHide(this._group, autoHide);
    }

    override initialize(group: DockGroupPanel): void {
        this._group = group;
    }
}
