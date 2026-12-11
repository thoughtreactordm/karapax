import { DockApi } from '../api/component.api';
import type { PanelTransfer } from '../dnd/dataTransfer';
import { getPanelData } from '../dnd/dataTransfer';
import type { Droptarget, Position } from '../dnd/droptarget';
import type { DockComponent, DockOrigin } from './dockComponent';
import { isAncestor, toggleClass } from '../dom';
import type {
    Event} from '../events';
import {
    DockEvent,
    Emitter
} from '../events';
import type {
    DockGroupDropLocation} from './events';
import {
    DockWillShowOverlayLocationEvent,
} from './events';
import type { IViewSize } from '../gridview/gridview';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable } from '../lifecycle';
import type {
    IPanel,
    PanelInitParameters,
    PanelUpdateEvent,
    Parameters,
} from '../panel/types';
import type {
    IContentContainer} from './components/panel/content';
import {
    ContentContainer
} from './components/panel/content';
import type {
    GroupDragEvent,
    ITabsContainer,
    TabDragEvent,
    TabDropIndexEvent} from './components/titlebar/tabsContainer';
import {
    TabsContainer,
} from './components/titlebar/tabsContainer';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import type {
    DockDndOverlayEvent,
    DockHeaderDirection,
    DockHeaderPosition} from './options';
import {
    DockUnhandledDragOverEvent
} from './options';
import type { OverlayRenderContainer } from '../overlay/overlayRenderContainer';
import type { TitleEvent } from '../api/dockPanelApi';
import type { Constraints } from '../gridview/gridviewPanel';
import type { DropTargetAnchorContainer } from '../dnd/dropTargetAnchorContainer';
import type {
    ITabGroup,
    SerializedTabGroup,
    TabGroupOptions} from './tabGroup';
import {
    TabGroup
} from './tabGroup';
import type { EdgeGroupPosition } from './dockShell';
import type { GroupLock } from './zones';
import { GROUP_LOCK_KEYS, normalizeLock } from './zones';

interface GroupMoveEvent {
    groupId: string;
    itemId?: string;
    target: Position;
    index?: number;
    tabGroupId?: string;
}

interface CoreGroupOptions {
    /** The group's own lock flags; unset flags come from its zone. */
    lock?: Partial<GroupLock>;
    /** Zone label (see the dock's `zones` option). */
    zone?: string;
    hideHeader?: boolean;
    headerPosition?: 'top' | 'bottom' | 'left' | 'right';
    skipSetActive?: boolean;
    constraints?: Partial<Constraints>;
    initialWidth?: number;
    initialHeight?: number;
}

export interface GroupOptions extends CoreGroupOptions {
    readonly panels?: IDockPanel[];
    readonly activePanel?: IDockPanel;
    readonly id?: string;
}

export interface GroupPanelViewState extends CoreGroupOptions {
    /** Upstream's lock, read from old layouts only (`lockFromLegacy`). */
    locked?: boolean | 'no-drop-target';
    views: string[];
    activeView?: string;
    id: string;
    tabGroups?: SerializedTabGroup[];
}

export interface DockGroupChangeEvent {
    readonly panel: IDockPanel;
}

/**
 * Payload for the group-level `onDidActivePanelChange`. Extends
 * {@link DockGroupChangeEvent} with the {@link DockOrigin} so it mirrors
 * the component-level `DockActivePanelChangeEvent` — both report whether the
 * change came from a user gesture or an API call.
 */
export interface DockGroupActivePanelChangeEvent extends DockGroupChangeEvent {
    readonly origin: DockOrigin;
}

export interface CreateTabGroupOptions extends TabGroupOptions {
    id?: string;
}

export class DockDidDropEvent extends DockEvent {
    /**
     * `PointerEvent` for touch drags has no `dataTransfer`; use
     * `getData()` for the dock payload regardless of input method.
     */
    get nativeEvent(): DragEvent | PointerEvent {
        return this.options.nativeEvent;
    }

    get position(): Position {
        return this.options.position;
    }

    get panel(): IDockPanel | undefined {
        return this.options.panel;
    }

    get group(): DockGroupPanel | undefined {
        return this.options.group;
    }

    get api(): DockApi {
        return this.options.api;
    }

    constructor(
        private readonly options: {
            readonly nativeEvent: DragEvent | PointerEvent;
            readonly position: Position;
            readonly panel?: IDockPanel;
            getData(): PanelTransfer | undefined;
            group?: DockGroupPanel;
            api: DockApi;
        }
    ) {
        super();
    }

    getData(): PanelTransfer | undefined {
        return this.options.getData();
    }
}

export class DockWillDropEvent extends DockDidDropEvent {
    private readonly _kind: DockGroupDropLocation;

    get kind(): DockGroupDropLocation {
        return this._kind;
    }

    constructor(options: {
        readonly nativeEvent: DragEvent | PointerEvent;
        readonly position: Position;
        readonly panel?: IDockPanel;
        getData(): PanelTransfer | undefined;
        kind: DockGroupDropLocation;
        group?: DockGroupPanel;
        api: DockApi;
    }) {
        super(options);

        this._kind = options.kind;
    }
}

export interface IHeader {
    hidden: boolean;
    direction: DockHeaderDirection;
}

export interface IDockGroupPanelModel extends IPanel {
    readonly isActive: boolean;
    readonly size: number;
    readonly panels: IDockPanel[];
    readonly activePanel: IDockPanel | undefined;
    readonly header: IHeader;
    readonly isContentFocused: boolean;
    readonly onDidDrop: Event<DockDidDropEvent>;
    readonly onWillDrop: Event<DockWillDropEvent>;
    readonly onDidAddPanel: Event<DockGroupChangeEvent>;
    readonly onDidRemovePanel: Event<DockGroupChangeEvent>;
    readonly onDidActivePanelChange: Event<DockGroupActivePanelChangeEvent>;
    readonly onMove: Event<GroupMoveEvent>;
    /** The group's own lock flags (no zone defaults). */
    readonly ownLock: Partial<GroupLock>;
    zone: string | undefined;
    headerPosition: DockHeaderPosition;
    setActive(isActive: boolean): void;
    initialize(): void;
    // state
    isPanelActive: (panel: IDockPanel) => boolean;
    indexOf(panel: IDockPanel): number;
    // panel lifecycle
    openPanel(
        panel: IDockPanel,
        options?: {
            index?: number;
            skipFocus?: boolean;
            skipSetPanelActive?: boolean;
            skipSetGroupActive?: boolean;
        }
    ): void;
    closePanel(panel: IDockPanel): void;
    closeAllPanels(): void;
    containsPanel(panel: IDockPanel): boolean;
    removePanel: (panelOrId: IDockPanel | string) => IDockPanel;
    moveToNext(options?: {
        panel?: IDockPanel;
        suppressRoll?: boolean;
    }): void;
    moveToPrevious(options?: {
        panel?: IDockPanel;
        suppressRoll?: boolean;
    }): void;
    canDisplayOverlay(
        event: DragEvent | PointerEvent,
        position: Position,
        target: DockGroupDropLocation
    ): boolean;
    updateHeaderActions(): void;
    attachHeaderAction(
        slot: 'left' | 'right' | 'prefix',
        element: HTMLElement | undefined
    ): void;
}

export type DockGroupLocation =
    | { type: 'grid' }
    | { type: 'edge'; position: EdgeGroupPosition };

export class DockGroupPanelModel
    extends CompositeDisposable
    implements IDockGroupPanelModel
{
    private readonly tabsContainer: ITabsContainer;
    private readonly contentContainer: IContentContainer;
    private _activePanel: IDockPanel | undefined;
    private _isGroupActive = false;
    private _ownLock: Partial<GroupLock> = {};
    private _zone: string | undefined;
    private _headerPosition: DockHeaderPosition | undefined;
    private _location: DockGroupLocation = { type: 'grid' };

    private mostRecentlyUsed: IDockPanel[] = [];
    private _overwriteRenderContainer: OverlayRenderContainer | null = null;
    private _overwriteDropTargetContainer: DropTargetAnchorContainer | null =
        null;

    private readonly _onDidChange = new Emitter<IViewSize | undefined>();
    readonly onDidChange: Event<IViewSize | undefined> =
        this._onDidChange.event;

    private _width = 0;
    private _height = 0;

    private readonly _panels: IDockPanel[] = [];
    /**
     * A pinned panel being dropped into a tab group: placed where it was
     * dropped, as if unpinned, because it is about to be unpinned.
     */
    private _joiningTabGroup: string | undefined;
    private readonly _panelDisposables = new Map<string, IDisposable>();
    private readonly _tabGroupDisposables = new Map<string, IDisposable>();
    private readonly _pendingMicrotaskDisposables = new Set<IDisposable>();

    private readonly _onMove = new Emitter<GroupMoveEvent>();
    readonly onMove: Event<GroupMoveEvent> = this._onMove.event;

    private readonly _onDidDrop = new Emitter<DockDidDropEvent>();
    readonly onDidDrop: Event<DockDidDropEvent> = this._onDidDrop.event;

    private readonly _onWillDrop = new Emitter<DockWillDropEvent>();
    readonly onWillDrop: Event<DockWillDropEvent> = this._onWillDrop.event;

    private readonly _onWillShowOverlay =
        new Emitter<DockWillShowOverlayLocationEvent>();
    readonly onWillShowOverlay: Event<DockWillShowOverlayLocationEvent> =
        this._onWillShowOverlay.event;

    private readonly _onTabDragStart = new Emitter<TabDragEvent>();
    readonly onTabDragStart: Event<TabDragEvent> = this._onTabDragStart.event;

    private readonly _onGroupDragStart = new Emitter<GroupDragEvent>();
    readonly onGroupDragStart: Event<GroupDragEvent> =
        this._onGroupDragStart.event;

    private readonly _onDidAddPanel = new Emitter<DockGroupChangeEvent>();
    readonly onDidAddPanel: Event<DockGroupChangeEvent> =
        this._onDidAddPanel.event;

    private readonly _onDidPanelTitleChange = new Emitter<TitleEvent>();
    readonly onDidPanelTitleChange: Event<TitleEvent> =
        this._onDidPanelTitleChange.event;

    private readonly _onDidPanelParametersChange = new Emitter<Parameters>();
    readonly onDidPanelParametersChange: Event<Parameters> =
        this._onDidPanelParametersChange.event;

    private readonly _onDidRemovePanel =
        new Emitter<DockGroupChangeEvent>();
    readonly onDidRemovePanel: Event<DockGroupChangeEvent> =
        this._onDidRemovePanel.event;

    private readonly _onDidActivePanelChange =
        new Emitter<DockGroupActivePanelChangeEvent>();
    readonly onDidActivePanelChange: Event<DockGroupActivePanelChangeEvent> =
        this._onDidActivePanelChange.event;

    private readonly _onUnhandledDragOver =
        new Emitter<DockDndOverlayEvent>();
    readonly onUnhandledDragOver: Event<DockDndOverlayEvent> =
        this._onUnhandledDragOver.event;

    private readonly _tabGroups: TabGroup[] = [];
    private readonly _tabGroupMap = new Map<string, TabGroup>();
    private readonly _panelToTabGroup = new Map<string, TabGroup>();
    private _tabGroupIdCounter = 0;
    private _pendingTabGroupUpdate = false;

    private readonly _onDidCreateTabGroup = new Emitter<{
        tabGroup: ITabGroup;
    }>();
    readonly onDidCreateTabGroup = this._onDidCreateTabGroup.event;

    private readonly _onDidDestroyTabGroup = new Emitter<{
        tabGroup: ITabGroup;
    }>();
    readonly onDidDestroyTabGroup = this._onDidDestroyTabGroup.event;

    private readonly _onDidAddPanelToTabGroup = new Emitter<{
        tabGroup: ITabGroup;
        panelId: string;
    }>();
    readonly onDidAddPanelToTabGroup = this._onDidAddPanelToTabGroup.event;

    private readonly _onDidRemovePanelFromTabGroup = new Emitter<{
        tabGroup: ITabGroup;
        panelId: string;
    }>();
    readonly onDidRemovePanelFromTabGroup =
        this._onDidRemovePanelFromTabGroup.event;

    private readonly _onDidTabGroupChange = new Emitter<{
        tabGroup: ITabGroup;
    }>();
    readonly onDidTabGroupChange = this._onDidTabGroupChange.event;

    private readonly _onDidTabGroupCollapsedChange = new Emitter<{
        tabGroup: ITabGroup;
    }>();
    readonly onDidTabGroupCollapsedChange =
        this._onDidTabGroupCollapsedChange.event;

    private readonly _api: DockApi;

    get tabGroups(): readonly ITabGroup[] {
        return this._tabGroups;
    }

    get element(): HTMLElement {
        throw new Error('karapax: not supported');
    }

    get activePanel(): IDockPanel | undefined {
        return this._activePanel;
    }

    /** DOM id of the content container (the group's tabpanel), referenced by each tab's `aria-controls`. */
    /** The element the active panel's content is laid out in. */
    get contentElement(): HTMLElement {
        return this.contentContainer.element;
    }

    get contentContainerId(): string {
        return this.contentContainer.element.id;
    }

    /** The group's content drop target — lets keyboard docking preview a drop here. */
    get contentDropTarget(): Droptarget {
        return this.contentContainer.dropTarget;
    }

    /** The group panel this model belongs to. */
    get owner(): DockGroupPanel {
        return this.groupPanel;
    }

    get ownLock(): Partial<GroupLock> {
        return { ...this._ownLock };
    }

    /** Merge flags into the own lock; an `undefined` flag inherits again. */
    setOwnLock(partial: Partial<GroupLock>): void {
        const next: Partial<GroupLock> = { ...this._ownLock };
        for (const key of GROUP_LOCK_KEYS) {
            if (!(key in partial)) {
                continue;
            }
            const value = partial[key];
            if (typeof value === 'boolean') {
                next[key] = value;
            } else {
                delete next[key];
            }
        }
        this._ownLock = next;
        this.refreshZoneState();
    }

    get zone(): string | undefined {
        return this._zone;
    }

    set zone(value: string | undefined) {
        this._zone = value || undefined;
        this.refreshZoneState();
    }

    /**
     * Mirror the zone and the effective lock onto `data-zone` and
     * `data-lock` (space-separated flags).
     */
    refreshZoneState(): void {
        if (this._zone === undefined) {
            delete this.container.dataset.zone;
        } else {
            this.container.dataset.zone = this._zone;
        }
        const lock = (this.groupPanel &&
            this.accessor.getGroupLock?.(this.groupPanel)) || {
            ...this._ownLock,
        };
        const flags = GROUP_LOCK_KEYS.filter((key) => lock[key]);
        if (flags.length === 0) {
            delete this.container.dataset.lock;
        } else {
            this.container.dataset.lock = flags.join(' ');
        }
    }

    get isActive(): boolean {
        return this._isGroupActive;
    }

    get panels(): IDockPanel[] {
        return this._panels;
    }

    get size(): number {
        return this._panels.length;
    }

    get isEmpty(): boolean {
        return this._panels.length === 0;
    }

    /**
     * Mirror `isEmpty` onto `data-empty`. Core renders nothing in an empty
     * group; the attribute is the host's hook for its own placeholder.
     */
    private syncEmptyState(): void {
        this.container.toggleAttribute('data-empty', this.isEmpty);
    }

    get header(): IHeader {
        return this.tabsContainer;
    }

    get isContentFocused(): boolean {
        if (!document.activeElement) {
            return false;
        }
        return isAncestor(
            document.activeElement,
            this.contentContainer.element
        );
    }

    get headerPosition(): DockHeaderPosition {
        return this._headerPosition ?? 'top';
    }

    set headerPosition(value: DockHeaderPosition) {
        this._headerPosition = value;
        // `data-strip-side` is the only strip-position hook: it sits on the
        // group, the tab strip, the content container and (for
        // `renderer: 'always'` panels) the render overlay.
        this.container.dataset.stripSide = value;
        this.tabsContainer.element.dataset.stripSide = value;
        this.contentContainer.element.dataset.stripSide = value;
        this.renderContainer?.updateStripSide(this.contentContainer);

        const direction =
            value === 'top' || value === 'bottom' ? 'horizontal' : 'vertical';
        this.tabsContainer.direction = direction;
        this.header.direction = direction;

        // resize the active panel to fit the new header direction
        // if not, the panel will overflow the tabs container
        if (this._activePanel?.layout) {
            this._activePanel.layout(this._width, this._height);
        }

        this.updateHeaderActions();
    }

    get location(): DockGroupLocation {
        return this._location;
    }

    set location(value: DockGroupLocation) {
        this._location = value;

        toggleClass(this.container, 'kx-groupview-edge', false);

        // Mouse and touch drop targets must agree on accepted zones.
        const applyZones = (zones: Position[]): void => {
            this.contentContainer.dropTarget.setTargetZones(zones);
            this.contentContainer.pointerDropTarget.setTargetZones(zones);
        };

        switch (value.type) {
            case 'grid':
                applyZones(['top', 'bottom', 'left', 'right', 'center']);
                break;
            case 'edge':
                applyZones(['center']);

                toggleClass(this.container, 'kx-groupview-edge', true);

                break;
        }

        this.groupPanel.api._onDidLocationChange.fire({
            location: this.location,
        });
    }

    constructor(
        private readonly container: HTMLElement,
        private readonly accessor: DockComponent,
        public id: string,
        private readonly options: GroupOptions,
        private readonly groupPanel: DockGroupPanel
    ) {
        super();

        toggleClass(this.container, 'kx-groupview', true);
        // Each group is a navigable region, labelled by its active panel
        // (see `updateAccessibleLabel`, driven on activation / title change).
        this.container.setAttribute('role', 'region');
        this.syncEmptyState();

        this._api = new DockApi(this.accessor);

        this.tabsContainer = new TabsContainer(this.accessor, this.groupPanel);

        this.contentContainer = new ContentContainer(this.accessor, this);

        container.append(
            this.tabsContainer.element,
            this.contentContainer.element
        );

        this.header.hidden = !!options.hideHeader;
        this._ownLock = normalizeLock(options.lock);
        this._zone = options.zone || undefined;
        this.headerPosition =
            options.headerPosition ?? accessor.defaultHeaderPosition;

        this.addDisposables(
            // Keep the region's accessible name in sync when the active
            // panel's title changes (no-op when a non-active title changes).
            this._onDidPanelTitleChange.event(() =>
                this.updateAccessibleLabel()
            ),
            this._onTabDragStart,
            this._onGroupDragStart,
            this._onWillShowOverlay,
            this.tabsContainer.onTabDragStart((event) => {
                this._onTabDragStart.fire(event);
            }),
            this.tabsContainer.onGroupDragStart((event) => {
                this._onGroupDragStart.fire(event);
            }),
            this.tabsContainer.onDrop((event) => {
                // Capture panel data before handleDropEvent (which may trigger moves)
                const dragData = getPanelData();
                const draggedPanelId = dragData?.panelId ?? null;

                // A pinned tab dropped into a tab group is unpinned. It
                // lands where it was dropped (not in the pinned section), so
                // the move and the unpin are one transaction.
                const pinnedIntoTabGroup =
                    !!draggedPanelId &&
                    !!event.targetTabGroupId &&
                    this._tabGroupMap.has(event.targetTabGroupId) &&
                    !!this.accessor.getGroupPanel?.(draggedPanelId)?.pinned;

                if (pinnedIntoTabGroup) {
                    this.accessor.mutation('move', () =>
                        this._handleTabDrop(event, draggedPanelId, true)
                    );
                } else {
                    this._handleTabDrop(event, draggedPanelId, false);
                }
            }),

            this.contentContainer.onDidFocus(() => {
                this.accessor.doSetGroupActive(this.groupPanel);
            }),
            this.contentContainer.onDidBlur(() => {
                // noop
            }),
            this.contentContainer.dropTarget.onDrop((event) => {
                this.handleDropEvent(
                    'content',
                    event.nativeEvent,
                    event.position
                );
            }),
            this.contentContainer.pointerDropTarget.onDrop((event) => {
                this.handleDropEvent(
                    'content',
                    event.nativeEvent,
                    event.position
                );
            }),
            this.tabsContainer.onWillShowOverlay((event) => {
                this._onWillShowOverlay.fire(event);
            }),
            this.contentContainer.dropTarget.onWillShowOverlay((event) => {
                this._onWillShowOverlay.fire(
                    new DockWillShowOverlayLocationEvent(event, {
                        kind: 'content',
                        panel: this.activePanel,
                        api: this._api,
                        group: this.groupPanel,
                        getData: getPanelData,
                    })
                );
            }),
            this.contentContainer.pointerDropTarget.onWillShowOverlay(
                (event) => {
                    this._onWillShowOverlay.fire(
                        new DockWillShowOverlayLocationEvent(event, {
                            kind: 'content',
                            panel: this.activePanel,
                            api: this._api,
                            group: this.groupPanel,
                            getData: getPanelData,
                        })
                    );
                }
            ),
            this._onMove,
            this._onDidChange,
            this._onDidDrop,
            this._onWillDrop,
            this._onDidAddPanel,
            this._onDidRemovePanel,
            this._onDidActivePanelChange,
            this._onUnhandledDragOver,
            this._onDidPanelTitleChange,
            this._onDidPanelParametersChange,
            this._onDidCreateTabGroup,
            this._onDidDestroyTabGroup,
            this._onDidAddPanelToTabGroup,
            this._onDidRemovePanelFromTabGroup,
            this._onDidTabGroupChange,
            this._onDidTabGroupCollapsedChange,
            this._onDidCreateTabGroup.event(() => {
                this._scheduleTabGroupUpdate();
            }),
            this._onDidDestroyTabGroup.event(() => {
                this._scheduleTabGroupUpdate();
            }),
            this._onDidAddPanelToTabGroup.event(() => {
                this._scheduleTabGroupUpdate();
            }),
            this._onDidRemovePanelFromTabGroup.event(() => {
                this._scheduleTabGroupUpdate();
            }),
            this._onDidTabGroupChange.event(() => {
                this._scheduleTabGroupUpdate();
            }),
            this._onDidTabGroupCollapsedChange.event(() => {
                this._scheduleTabGroupUpdate();
            })
        );
    }

    /** Apply a drop on the tab strip (see the `tabsContainer.onDrop` wiring). */
    private _handleTabDrop(
        event: TabDropIndexEvent,
        draggedPanelId: string | null,
        pinnedIntoTabGroup: boolean
    ): void {
        this._joiningTabGroup = pinnedIntoTabGroup
            ? (draggedPanelId ?? undefined)
            : undefined;
        let accepted: boolean;
        try {
            accepted = this.handleDropEvent(
                'header',
                event.event,
                'center',
                event.index
            );
        } finally {
            this._joiningTabGroup = undefined;
        }
        if (!accepted) {
            return;
        }

        // Update tab group membership after the move completes
        if (draggedPanelId && event.targetTabGroupId) {
            // Compute the local index within the target tab group
            // from the global panel index so the panel is inserted
            // at the correct position, not just appended.
            const tabGroup = this._tabGroupMap.get(
                event.targetTabGroupId
            );
            let localIndex: number | undefined;
            if (tabGroup) {
                const globalIdx = this._panels.findIndex(
                    (p) => p.id === draggedPanelId
                );
                if (globalIdx !== -1) {
                    // Count how many of this group's panels
                    // appear before the dragged panel
                    localIndex = 0;
                    for (const pid of tabGroup.panelIds) {
                        const pidIdx = this._panels.findIndex(
                            (p) => p.id === pid
                        );
                        if (pidIdx < globalIdx) {
                            localIndex++;
                        }
                    }
                }
            }
            this.addPanelToTabGroup(
                event.targetTabGroupId,
                draggedPanelId,
                localIndex
            );
        } else if (draggedPanelId && event.targetTabGroupId === null) {
            // Dropped outside any group — remove from current group
            this.removePanelFromTabGroup(draggedPanelId);
        }
    }

    private _scheduleTabGroupUpdate(): void {
        if (this._pendingTabGroupUpdate) {
            return;
        }
        this._pendingTabGroupUpdate = true;
        queueMicrotask(() => {
            this._pendingTabGroupUpdate = false;
            if (!this.isDisposed) {
                this.tabsContainer.updateTabGroups();
            }
        });
    }

    /**
     * Bracket a tab-group mutation as a layout transaction. `accessor` is
     * always a full {@link DockComponent} in production; the optional-call
     * fallback keeps partial test doubles (which omit `mutation`) working.
     * When nested inside a larger operation (a drag-driven move, fromJSON
     * restore) the component's depth counter folds it into the outer one.
     */
    private _bracketTabGroupMutation<T>(func: () => T): T {
        return this.accessor.mutation
            ? this.accessor.mutation('tab-group', func)
            : func();
    }

    /** How many pinned tabs lead the strip. */
    get pinnedCount(): number {
        let count = 0;
        while (count < this._panels.length && this._panels[count].pinned) {
            count++;
        }
        return count;
    }

    private _leadsStrip(panel: IDockPanel): boolean {
        return !!panel.pinned && panel.id !== this._joiningTabGroup;
    }

    /**
     * Pin or unpin `panel`. Pinning takes it out of its tab group and puts it
     * at the end of the pinned section; unpinning puts it right after the
     * pinned section, as a loose tab.
     */
    setPanelPinned(panel: IDockPanel, pinned: boolean): void {
        if (!this._panels.includes(panel) || !!panel.pinned === pinned) {
            return;
        }
        const apply = () => {
            if (pinned) {
                this.removePanelFromTabGroup(panel.id);
            }
            panel.setPinnedFlag(pinned);
            this._keepPinnedLeading();
            this.accessor.fireLayoutChange?.();
        };
        if (this.accessor.mutation) {
            this.accessor.mutation('pin', apply);
        } else {
            apply();
        }
    }

    /** Unpin `panel` (about to join a tab group) without a transaction of its own. */
    private _unpinForTabGroup(panel: IDockPanel): void {
        if (!panel.pinned) {
            return;
        }
        panel.setPinnedFlag(false);
        this._keepPinnedLeading();
        this.accessor.fireLayoutChange?.();
    }

    /**
     * Restore the strip order invariant: pinned tabs first, each section in
     * its current relative order.
     */
    private _keepPinnedLeading(): void {
        const order = [
            ...this._panels.filter((p) => p.pinned),
            ...this._panels.filter((p) => !p.pinned),
        ];
        let moved = false;
        order.forEach((panel, index) => {
            moved = this._placePanel(panel, index) || moved;
        });
        if (moved) {
            this.tabsContainer.updateTabGroups();
        }
    }

    /** Move `panel` to `index` in both the flat list and the tab strip. */
    private _placePanel(panel: IDockPanel, index: number): boolean {
        const current = this._panels.indexOf(panel);
        if (current === -1 || current === index) {
            return false;
        }
        this._panels.splice(current, 1);
        this._panels.splice(index, 0, panel);
        this.tabsContainer.delete(panel.id);
        this.tabsContainer.openPanel(panel, index);
        if (this._activePanel === panel) {
            // The strip rebuilt the tab; give it back its active state.
            this.tabsContainer.setActivePanel(panel);
        }
        return true;
    }

    /**
     * Close every other panel of this group except pinned ones, as one
     * transaction.
     */
    closeOthers(panel: IDockPanel): void {
        if (!this._panels.includes(panel)) {
            return;
        }
        const others = this._panels.filter((p) => p !== panel && !p.pinned);
        if (others.length === 0) {
            return;
        }
        const close = () => {
            for (const other of others) {
                this.doClose(other);
            }
        };
        if (this.accessor.mutation) {
            this.accessor.mutation('remove', close);
        } else {
            close();
        }
    }

    createTabGroup(options?: CreateTabGroupOptions): ITabGroup {
        return this._bracketTabGroupMutation(() =>
            this._doCreateTabGroup(options)
        );
    }

    private _doCreateTabGroup(options?: CreateTabGroupOptions): ITabGroup {
        const id = options?.id ?? `tg-${this.id}-${this._tabGroupIdCounter++}`;
        const tabGroup = new TabGroup(id, {
            label: options?.label,
            color: options?.color,
            collapsed: options?.collapsed,
            componentParams: options?.componentParams,
        });
        this._tabGroups.push(tabGroup);
        this._tabGroupMap.set(id, tabGroup);

        this._tabGroupDisposables.set(
            id,
            new CompositeDisposable(
                tabGroup.onDidChange(() => {
                    this._onDidTabGroupChange.fire({ tabGroup });
                }),
                tabGroup.onDidCollapseChange((isCollapsed) => {
                    if (isCollapsed) {
                        this._handleGroupCollapse(tabGroup);
                    } else {
                        this._handleGroupExpand(tabGroup);
                    }
                    this._onDidTabGroupCollapsedChange.fire({
                        tabGroup,
                    });
                }),
                tabGroup.onDidDestroy(() => {
                    this._removeTabGroupInternal(tabGroup);
                })
            )
        );

        this._onDidCreateTabGroup.fire({ tabGroup });
        return tabGroup;
    }

    dissolveTabGroup(tabGroupId: string): void {
        const tabGroup = this._tabGroupMap.get(tabGroupId);
        if (!tabGroup) {
            return;
        }

        this._bracketTabGroupMutation(() => {
            // Remove all panels from the group (they stay in the flat panel list)
            const panelIds = [...tabGroup.panelIds];
            for (const panelId of panelIds) {
                tabGroup.removePanel(panelId);
                this._panelToTabGroup.delete(panelId);
                this._onDidRemovePanelFromTabGroup.fire({ tabGroup, panelId });
            }

            tabGroup.dispose();
        });
    }

    addPanelToTabGroup(
        tabGroupId: string,
        panelId: string,
        index?: number
    ): void {
        const tabGroup = this._tabGroupMap.get(tabGroupId);
        if (!tabGroup) {
            return;
        }

        // Ensure the panel actually exists in this group model
        const panel = this._panels.find((p) => p.id === panelId);
        if (!panel) {
            return;
        }

        // Remove from any existing group first
        const existingGroup = this.getTabGroupForPanel(panelId);
        if (existingGroup?.id === tabGroupId) {
            return; // already in this group — no mutation
        }

        this._bracketTabGroupMutation(() => {
            if (existingGroup) {
                this.removePanelFromTabGroup(panelId);
            }

            // Tab groups never hold pinned tabs: joining one unpins.
            this._unpinForTabGroup(panel);

            tabGroup.addPanel(panelId, index);
            this._panelToTabGroup.set(panelId, tabGroup);

            // Enforce contiguity: move the panel in the flat _panels array
            // to the correct global position matching its group-local index
            this._enforceContiguity(tabGroup, panelId);

            this._onDidAddPanelToTabGroup.fire({ tabGroup, panelId });
        });
    }

    /**
     * Move a panel to a new index within its tab group.
     * Updates both the group's panelIds order and the flat _panels array.
     */
    movePanelWithinGroup(
        tabGroupId: string,
        panelId: string,
        newIndex: number
    ): void {
        const tabGroup = this._tabGroupMap.get(tabGroupId);
        if (!tabGroup?.containsPanel(panelId)) {
            return;
        }

        // Remove and re-add at new index within the group
        tabGroup.removePanel(panelId);
        tabGroup.addPanel(panelId, newIndex);

        // Re-enforce contiguity in the flat array
        this._enforceContiguity(tabGroup, panelId);

        this.tabsContainer.updateTabGroups();
    }

    /**
     * Move a panel from one tab group to another.
     */
    movePanelBetweenGroups(
        sourcePanelId: string,
        targetTabGroupId: string,
        targetIndex?: number
    ): void {
        const sourceGroup = this._findTabGroupForPanel(sourcePanelId);
        const targetGroup = this._tabGroupMap.get(targetTabGroupId);

        if (!targetGroup) {
            return;
        }

        const panel = this._panels.find((p) => p.id === sourcePanelId);
        if (panel) {
            this._unpinForTabGroup(panel);
        }

        if (sourceGroup) {
            sourceGroup.removePanel(sourcePanelId);
            this._panelToTabGroup.delete(sourcePanelId);
            this._onDidRemovePanelFromTabGroup.fire({
                tabGroup: sourceGroup,
                panelId: sourcePanelId,
            });

            // Auto-destroy empty source group
            if (sourceGroup.isEmpty) {
                sourceGroup.dispose();
            }
        }

        targetGroup.addPanel(sourcePanelId, targetIndex);
        this._panelToTabGroup.set(sourcePanelId, targetGroup);
        this._enforceContiguity(targetGroup, sourcePanelId);
        this._onDidAddPanelToTabGroup.fire({
            tabGroup: targetGroup,
            panelId: sourcePanelId,
        });
    }

    /**
     * Move an entire tab group to a new position in the tab bar.
     * The group's internal panel order is preserved.
     */
    moveTabGroup(tabGroupId: string, targetIndex: number): void {
        const tabGroup = this._tabGroupMap.get(tabGroupId);
        if (!tabGroup || tabGroup.panelIds.length === 0) {
            return;
        }

        // Collect group panels in their current order
        const groupPanelIds = new Set(tabGroup.panelIds);
        const groupPanels = tabGroup.panelIds
            .map((pid) => this._panels.find((p) => p.id === pid))
            .filter((p): p is IDockPanel => p !== undefined);

        if (groupPanels.length === 0) {
            return;
        }

        // Count how many group panels sit before the target index so
        // we can compensate after removing them from the array.
        let groupPanelsBefore = 0;
        for (let i = 0; i < Math.min(targetIndex, this._panels.length); i++) {
            if (groupPanelIds.has(this._panels[i].id)) {
                groupPanelsBefore++;
            }
        }

        // Remove group panels from the flat array
        for (const panel of groupPanels) {
            const idx = this._panels.indexOf(panel);
            if (idx !== -1) {
                this._panels.splice(idx, 1);
            }
        }

        // Adjust target index to account for removed panels
        const adjustedIndex = targetIndex - groupPanelsBefore;

        // Clamp target index to valid range after removal; a tab group
        // never goes inside the pinned section.
        const insertAt = Math.max(
            this.pinnedCount,
            Math.min(adjustedIndex, this._panels.length)
        );

        // Insert group panels at the target position
        this._panels.splice(insertAt, 0, ...groupPanels);

        // Rebuild the tabs container to match new order
        for (const panel of this._panels) {
            this.tabsContainer.delete(panel.id);
        }
        for (let i = 0; i < this._panels.length; i++) {
            this.tabsContainer.openPanel(this._panels[i], i);
        }

        this.tabsContainer.updateTabGroups();
    }

    /**
     * Ensure a panel is at the correct global index in _panels
     * to maintain contiguity of its tab group members.
     */
    private _enforceContiguity(tabGroup: TabGroup, panelId: string): void {
        const panel = this._panels.find((p) => p.id === panelId);
        if (!panel) {
            return;
        }

        const localIndex = tabGroup.indexOfPanel(panelId);
        const globalIndex = this._computeGlobalIndex(tabGroup, localIndex);

        const currentIndex = this._panels.indexOf(panel);
        if (currentIndex === globalIndex) {
            return;
        }

        // Move panel in the flat array
        this._panels.splice(currentIndex, 1);
        const adjustedIndex =
            globalIndex > currentIndex ? globalIndex - 1 : globalIndex;
        this._panels.splice(adjustedIndex, 0, panel);

        // Reorder in the tabs container to match
        this.tabsContainer.delete(panelId);
        this.tabsContainer.openPanel(panel, adjustedIndex);
    }

    /**
     * Compute the global index in _panels for a group-local index.
     * Finds where the group's panels start in the flat array and offsets.
     */
    private _computeGlobalIndex(
        tabGroup: TabGroup,
        localIndex: number
    ): number {
        const groupPanelIds = tabGroup.panelIds;

        if (groupPanelIds.length <= 1) {
            // Only one panel (the one being added), keep current position
            const panel = this._panels.find((p) => p.id === groupPanelIds[0]);
            return panel ? this._panels.indexOf(panel) : this._panels.length;
        }

        // Find the first existing group member (other than the one at localIndex)
        // to anchor the group position
        for (let i = 0; i < groupPanelIds.length; i++) {
            if (i === localIndex) {
                continue;
            }
            const existingPanel = this._panels.find(
                (p) => p.id === groupPanelIds[i]
            );
            if (existingPanel) {
                const existingGlobalIndex = this._panels.indexOf(existingPanel);
                // Offset based on relative position within group
                return Math.max(0, existingGlobalIndex + (localIndex - i));
            }
        }

        return this._panels.length;
    }

    removePanelFromTabGroup(panelId: string): void {
        const tabGroup = this._findTabGroupForPanel(panelId);
        if (!tabGroup) {
            return;
        }

        this._bracketTabGroupMutation(() => {
            tabGroup.removePanel(panelId);
            this._panelToTabGroup.delete(panelId);
            this._onDidRemovePanelFromTabGroup.fire({ tabGroup, panelId });

            // Auto-destroy empty groups
            if (tabGroup.isEmpty) {
                tabGroup.dispose();
            }
        });
    }

    getTabGroups(): readonly ITabGroup[] {
        return this._tabGroups;
    }

    updateTabGroups(): void {
        this.tabsContainer.updateTabGroups();
    }

    refreshTabGroupAccent(): void {
        this.tabsContainer.refreshTabGroupAccent();
    }

    getTabGroupForPanel(panelId: string): ITabGroup | undefined {
        return this._findTabGroupForPanel(panelId);
    }

    private _findTabGroupForPanel(panelId: string): TabGroup | undefined {
        return this._panelToTabGroup.get(panelId);
    }

    private _removeTabGroupInternal(tabGroup: TabGroup): void {
        const index = this._tabGroups.indexOf(tabGroup);
        if (index !== -1) {
            this._tabGroups.splice(index, 1);
            this._tabGroupMap.delete(tabGroup.id);
            for (const panelId of tabGroup.panelIds) {
                this._panelToTabGroup.delete(panelId);
            }

            this._onDidDestroyTabGroup.fire({ tabGroup });

            // Dispose the external listeners (onDidChange, onDidCollapseChange)
            // we registered on this group. We cannot dispose synchronously
            // here because this method runs inside the onDidDestroy fire
            // loop — disposing the CompositeDisposable that holds the
            // onDidDestroy subscription would splice listeners mid-iteration.
            // Schedule cleanup on the next microtask instead.
            const tabGroupDisposable = this._tabGroupDisposables.get(
                tabGroup.id
            );
            this._tabGroupDisposables.delete(tabGroup.id);
            if (tabGroupDisposable) {
                this._pendingMicrotaskDisposables.add(tabGroupDisposable);
                queueMicrotask(() => {
                    this._pendingMicrotaskDisposables.delete(
                        tabGroupDisposable
                    );
                    tabGroupDisposable.dispose();
                });
            }
        }
    }

    private _handleGroupCollapse(tabGroup: TabGroup): void {
        if (!this._activePanel) {
            return;
        }

        // Only act if the active panel belongs to the collapsed group
        if (!tabGroup.containsPanel(this._activePanel.id)) {
            return;
        }

        const activePanelIndex = this._panels.indexOf(this._activePanel);

        // Search right first, then left, for a visible (non-collapsed-group) panel
        for (let i = activePanelIndex + 1; i < this._panels.length; i++) {
            const candidate = this._panels[i];
            const candidateGroup = this._findTabGroupForPanel(candidate.id);
            if (!candidateGroup?.collapsed) {
                this.doSetActivePanel(candidate);
                this.updateContainer();
                return;
            }
        }

        for (let i = activePanelIndex - 1; i >= 0; i--) {
            const candidate = this._panels[i];
            const candidateGroup = this._findTabGroupForPanel(candidate.id);
            if (!candidateGroup?.collapsed) {
                this.doSetActivePanel(candidate);
                this.updateContainer();
                return;
            }
        }

        // All tabs are in collapsed groups — nothing to show
        this.contentContainer.closePanel();
        this.doSetActivePanel(undefined);
        this.updateContainer();
    }

    private _handleGroupExpand(tabGroup: TabGroup): void {
        if (this._activePanel) {
            return;
        }

        // Nothing is showing because all groups were collapsed.
        // Activate the first panel in the newly expanded group.
        const firstPanelId = tabGroup.panelIds[0];
        if (firstPanelId) {
            const panel = this._panels.find((p) => p.id === firstPanelId);
            if (panel) {
                this.doSetActivePanel(panel);
                this.updateContainer();
            }
        }
    }

    /** Restore tab groups from serialized data (used by fromJSON) */
    restoreTabGroups(serializedGroups: SerializedTabGroup[]): void {
        // Bump counter past any restored numeric suffixes to avoid ID collisions
        for (const data of serializedGroups) {
            const match = /-(\d+)$/.exec(data.id);
            if (match) {
                const num = Number.parseInt(match[1], 10) + 1;
                if (num > this._tabGroupIdCounter) {
                    this._tabGroupIdCounter = num;
                }
            }
        }

        for (const data of serializedGroups) {
            const tabGroup = this.createTabGroup({
                id: data.id,
                label: data.label,
                color: data.color,
                componentParams: data.componentParams,
            });

            const concreteGroup = this._tabGroupMap.get(tabGroup.id)!;
            for (const panelId of data.panelIds) {
                // Only add panels that actually exist in this group model;
                // a pinned tab is never in a tab group.
                const member = this._panels.find((p) => p.id === panelId);
                if (member && !member.pinned) {
                    tabGroup.addPanel(panelId);
                    this._panelToTabGroup.set(panelId, concreteGroup);
                    this._enforceContiguity(concreteGroup, panelId);
                }
            }

            if (data.collapsed) {
                tabGroup.collapse();
            }

            // Auto-destroy if no valid panels were added
            if (tabGroup.isEmpty) {
                tabGroup.dispose();
            }
        }
    }

    focusContent(): void {
        this.contentContainer.element.focus();
    }

    focusActiveTab(): void {
        this.tabsContainer.focusActiveTab();
    }

    set renderContainer(value: OverlayRenderContainer | null) {
        this.panels.forEach((panel) => {
            this.renderContainer.detatch(panel);
        });

        this._overwriteRenderContainer = value;

        this.panels.forEach((panel) => {
            this.rerender(panel);
        });
    }

    get renderContainer(): OverlayRenderContainer {
        return (
            this._overwriteRenderContainer ??
            this.accessor.overlayRenderContainer
        );
    }

    set dropTargetContainer(value: DropTargetAnchorContainer | null) {
        this._overwriteDropTargetContainer = value;
    }

    get dropTargetContainer(): DropTargetAnchorContainer | null {
        return (
            this._overwriteDropTargetContainer ??
            this.accessor.rootDropTargetContainer
        );
    }

    initialize(): void {
        if (this.options.panels) {
            this.options.panels.forEach((panel) => {
                this.doAddPanel(panel);
            });
        }

        if (this.options.activePanel) {
            this.openPanel(this.options.activePanel);
        }

        // must be run after the constructor otherwise this.parent may not be
        // correctly initialized
        this.setActive(this.isActive, true);
        this.updateContainer();

        this.updateHeaderActions();
        this.refreshZoneState();
    }

    updateHeaderActions(): void {
        this.accessor.headerActionsService?.refresh(this.groupPanel);
    }

    attachHeaderAction(
        slot: 'left' | 'right' | 'prefix',
        element: HTMLElement | undefined
    ): void {
        switch (slot) {
            case 'left':
                this.tabsContainer.setLeftActionsElement(element);
                break;
            case 'right':
                this.tabsContainer.setRightActionsElement(element);
                break;
            case 'prefix':
                this.tabsContainer.setPrefixActionsElement(element);
                break;
        }
    }

    rerender(panel: IDockPanel): void {
        this.contentContainer.renderPanel(panel, { asActive: false });
    }

    public indexOf(panel: IDockPanel): number {
        return this.tabsContainer.indexOf(panel.id);
    }

    public toJSON(): GroupPanelViewState {
        const result: GroupPanelViewState = {
            views: this.tabsContainer.panels,
            activeView: this._activePanel?.id,
            id: this.id,
        };

        if (Object.keys(this._ownLock).length > 0) {
            result.lock = { ...this._ownLock };
        }

        // A rail's zone is saved with the rail (`SerializedEdgeGroup.zone`).
        if (this._zone !== undefined && this._location.type === 'grid') {
            result.zone = this._zone;
        }

        if (this.header.hidden) {
            result.hideHeader = true;
        }

        if (this.headerPosition !== 'top') {
            result.headerPosition = this.headerPosition;
        }

        if (this._tabGroups.length > 0) {
            result.tabGroups = this._tabGroups.map((tg) => tg.toJSON());
        }

        return result;
    }

    public moveToNext(options?: {
        panel?: IDockPanel;
        suppressRoll?: boolean;
    }): void {
        options ??= {};
        options.panel ??= this.activePanel;

        const index = options.panel ? this.panels.indexOf(options.panel) : -1;

        let normalizedIndex: number;

        if (index < this.panels.length - 1) {
            normalizedIndex = index + 1;
        } else if (options.suppressRoll) {
            return;
        } else {
            normalizedIndex = 0;
        }

        this.openPanel(this.panels[normalizedIndex]);
    }

    public moveToPrevious(options?: {
        panel?: IDockPanel;
        suppressRoll?: boolean;
    }): void {
        options ??= {};
        options.panel ??= this.activePanel;

        if (!options.panel) {
            return;
        }

        const index = this.panels.indexOf(options.panel);

        let normalizedIndex: number;

        if (index > 0) {
            normalizedIndex = index - 1;
        } else if (options.suppressRoll) {
            return;
        } else {
            normalizedIndex = this.panels.length - 1;
        }

        this.openPanel(this.panels[normalizedIndex]);
    }

    public containsPanel(panel: IDockPanel): boolean {
        return this.panels.includes(panel);
    }

    init(_params: PanelInitParameters): void {
        //noop
    }

    update(_params: PanelUpdateEvent): void {
        //noop
    }

    focus(): void {
        this._activePanel?.focus();
    }

    public openPanel(
        panel: IDockPanel,
        options: {
            index?: number;
            skipSetActive?: boolean;
            skipSetGroupActive?: boolean;
        } = {}
    ): void {
        /**
         * set the panel group
         * add the panel
         * check if group active
         * check if panel active
         */

        if (
            typeof options.index !== 'number' ||
            options.index > this.panels.length
        ) {
            options.index = this.panels.length;
        }

        if (!this._panels.includes(panel)) {
            // Pinned tabs lead the strip and only reorder among themselves.
            const pinnedCount = this.pinnedCount;
            options.index = this._leadsStrip(panel)
                ? Math.min(options.index, pinnedCount)
                : Math.max(options.index, pinnedCount);
        }

        const skipSetActive = !!options.skipSetActive;

        // ensure the group is updated before we fire any events
        panel.updateParentGroup(this.groupPanel, {
            skipSetActive: options.skipSetActive,
        });

        this.doAddPanel(panel, options.index, {
            skipSetActive: skipSetActive,
        });

        if (this._activePanel === panel) {
            this.contentContainer.renderPanel(panel, { asActive: true });
            return;
        }

        if (!skipSetActive) {
            this.doSetActivePanel(panel);
        }

        if (!options.skipSetGroupActive) {
            this.accessor.doSetGroupActive(this.groupPanel);
        }

        if (!options.skipSetActive) {
            this.updateContainer();
        }
    }

    public removePanel(
        groupItemOrId: IDockPanel | string,
        options: {
            skipSetActive?: boolean;
            skipSetActiveGroup?: boolean;
        } = {
            skipSetActive: false,
        }
    ): IDockPanel {
        const id =
            typeof groupItemOrId === 'string'
                ? groupItemOrId
                : groupItemOrId.id;

        const panelToRemove = this._panels.find((panel) => panel.id === id);

        if (!panelToRemove) {
            throw new Error('invalid operation');
        }

        return this._removePanel(panelToRemove, options);
    }

    public closeAllPanels(): void {
        if (this.panels.length > 0) {
            // take a copy since we will be edting the array as we iterate through
            const arrPanelCpy = [...this.panels];
            for (const panel of arrPanelCpy) {
                this.doClose(panel);
            }
        } else {
            this.accessor.removeGroup(this.groupPanel);
        }
    }

    public closePanel(panel: IDockPanel): void {
        this.doClose(panel);
    }

    private doClose(panel: IDockPanel): void {
        const isLast =
            this.panels.length === 1 && this.accessor.groups.length === 1;

        this.accessor.removePanel(
            panel,
            isLast && this.accessor.options.noPanelsOverlay === 'emptyGroup'
                ? { removeEmptyGroup: false }
                : undefined
        );
    }

    public isPanelActive(panel: IDockPanel): boolean {
        return this._activePanel === panel;
    }

    updateActions(element: HTMLElement | undefined): void {
        this.tabsContainer.setRightActionsElement(element);
    }

    public setActive(isGroupActive: boolean, force = false): void {
        if (!force && this.isActive === isGroupActive) {
            return;
        }

        this._isGroupActive = isGroupActive;

        this.container.toggleAttribute('data-active', isGroupActive);

        this.tabsContainer.setActive(this.isActive);

        if (!this._activePanel && this.panels.length > 0) {
            const candidate = this._panels.find((p) => {
                const tg = this._findTabGroupForPanel(p.id);
                return !tg?.collapsed;
            });
            if (candidate) {
                this.doSetActivePanel(candidate);
            }
        }

        this.updateContainer();
    }

    public layout(width: number, height: number): void {
        this._width = width;
        this._height = height;

        this.contentContainer.layout(this._width, this._height);

        if (this._activePanel?.layout) {
            this._activePanel.layout(this._width, this._height);
        }
    }

    private _removePanel(
        panel: IDockPanel,
        options: {
            skipSetActive?: boolean;
            skipSetActiveGroup?: boolean;
        }
    ): IDockPanel {
        const isActivePanel = this._activePanel === panel;

        this.doRemovePanel(panel);

        if (isActivePanel && this.panels.length > 0) {
            const nextPanel = this.mostRecentlyUsed[0];
            this.openPanel(nextPanel, {
                skipSetActive: options.skipSetActive,
                skipSetGroupActive: options.skipSetActiveGroup,
            });
        }

        if (this._activePanel && this.panels.length === 0) {
            this.doSetActivePanel(undefined);
        }

        if (!options.skipSetActive) {
            this.updateContainer();
        }

        return panel;
    }

    private doRemovePanel(panel: IDockPanel): void {
        const index = this.panels.indexOf(panel);

        if (this._activePanel === panel) {
            this.contentContainer.closePanel();
        }

        this.tabsContainer.delete(panel.id);
        this._panels.splice(index, 1);
        this.syncEmptyState();

        if (this.mostRecentlyUsed.includes(panel)) {
            const index = this.mostRecentlyUsed.indexOf(panel);
            this.mostRecentlyUsed.splice(index, 1);
        }

        const disposable = this._panelDisposables.get(panel.id);
        if (disposable) {
            disposable.dispose();
            this._panelDisposables.delete(panel.id);
        }

        // Remove panel from its tab group (auto-destroys empty groups)
        this.removePanelFromTabGroup(panel.id);

        this._onDidRemovePanel.fire({ panel });
    }

    private doAddPanel(
        panel: IDockPanel,
        index: number = this.panels.length,
        options: {
            skipSetActive: boolean;
        } = { skipSetActive: false }
    ): void {
        const existingPanel = this._panels.indexOf(panel);
        const hasExistingPanel = existingPanel > -1;

        this.tabsContainer.show();
        this.contentContainer.show();

        this.tabsContainer.openPanel(panel, index);

        if (!options.skipSetActive) {
            this.contentContainer.openPanel(panel);
        } else if (panel.api.renderer === 'always') {
            this.contentContainer.renderPanel(panel, { asActive: false });
        }

        if (hasExistingPanel) {
            // TODO - need to ensure ordering hasn't changed and if it has need to re-order this.panels
            return;
        }

        this.updateMru(panel);
        this.panels.splice(index, 0, panel);
        this.syncEmptyState();

        this._panelDisposables.set(
            panel.id,
            new CompositeDisposable(
                panel.api.onDidTitleChange((event) =>
                    this._onDidPanelTitleChange.fire(event)
                ),
                panel.api.onDidParametersChange((event) =>
                    this._onDidPanelParametersChange.fire(event)
                )
            )
        );

        this._onDidAddPanel.fire({ panel });
    }

    private doSetActivePanel(panel: IDockPanel | undefined): void {
        if (this._activePanel === panel) {
            return;
        }

        this._activePanel?.view.content.element.removeAttribute('data-active');
        this._activePanel = panel;
        panel?.view.content.element.setAttribute('data-active', '');

        if (panel) {
            this.tabsContainer.setActivePanel(panel);

            // Point the tabpanel's `aria-labelledby` at the now-active tab.
            this.contentContainer.setLabelledBy(
                this.tabsContainer.getTabId(panel.id)
            );

            this.contentContainer.openPanel(panel);

            panel.layout(this._width, this._height);

            this.updateMru(panel);

            // Refresh focus state to handle programmatic activation without DOM focus change
            this.contentContainer.refreshFocusState();

            this._onDidActivePanelChange.fire({
                panel,
                // `currentOrigin` is always present on the real component;
                // default to 'user' for minimal test accessors.
                origin: this.accessor.currentOrigin?.() ?? 'user',
            });
        }

        this.updateAccessibleLabel();
    }

    /** Label the group region with its active panel's title (the WAI-ARIA region name). */
    private updateAccessibleLabel(): void {
        const title = this._activePanel?.title;
        if (title) {
            this.container.setAttribute('aria-label', title);
        } else {
            this.container.removeAttribute('aria-label');
        }
    }

    private updateMru(panel: IDockPanel): void {
        if (this.mostRecentlyUsed.includes(panel)) {
            this.mostRecentlyUsed.splice(
                this.mostRecentlyUsed.indexOf(panel),
                1
            );
        }
        this.mostRecentlyUsed = [panel, ...this.mostRecentlyUsed];
    }

    private updateContainer(): void {
        this.panels.forEach((panel) => panel.runEvents());

    }

    canDisplayOverlay(
        event: DragEvent | PointerEvent,
        position: Position,
        target: DockGroupDropLocation
    ): boolean {
        const firedEvent = new DockUnhandledDragOverEvent(
            event,
            target,
            position,
            getPanelData,
            this.accessor.getPanel(this.id)
        );

        this._onUnhandledDragOver.fire(firedEvent);

        return firedEvent.isAccepted;
    }

    /** Returns `false` when zone or lock rules refused the drop. */
    private handleDropEvent(
        type: 'header' | 'content',
        event: DragEvent | PointerEvent,
        position: Position,
        index?: number
    ): boolean {
        function getKind(): DockGroupDropLocation {
            switch (type) {
                case 'header':
                    return typeof index === 'number' ? 'tab' : 'header_space';
                case 'content':
                    return 'content';
            }
        }

        if (
            this.accessor.canDropOnGroup?.(
                this.groupPanel,
                position,
                getKind()
            ) === false
        ) {
            return false;
        }

        const panel =
            typeof index === 'number' ? this.panels[index] : undefined;

        const willDropEvent = new DockWillDropEvent({
            nativeEvent: event,
            position,
            panel,
            getData: () => getPanelData(),
            kind: getKind(),
            group: this.groupPanel,
            api: this._api,
        });

        this._onWillDrop.fire(willDropEvent);

        if (willDropEvent.defaultPrevented) {
            // Not accepted: the tab-strip caller must not then change tab
            // group membership (or pin state) for a vetoed drop.
            return false;
        }

        const data = getPanelData();

        if (data && data.viewId === this.accessor.id) {
            if (type === 'content') {
                if (data.groupId === this.id) {
                    // don't allow to drop on self for center position

                    if (position === 'center') {
                        return true;
                    }

                    if (data.panelId === null && !data.tabGroupId) {
                        // Full-group drops on self are a no-op.
                        // Tab-group drags are partial moves: an edge drop
                        // splits the layout and creates a new group.
                        return true;
                    }
                }
            }

            if (type === 'header') {
                if (data.groupId === this.id) {
                    if (data.panelId === null && !data.tabGroupId) {
                        return true;
                    }
                }
            }

            if (data.panelId === null) {
                // this is a group move dnd event
                const { groupId } = data;

                this._onMove.fire({
                    target: position,
                    groupId: groupId,
                    index,
                    tabGroupId: data.tabGroupId,
                });
                return true;
            }

            const fromSameGroup =
                this.tabsContainer.indexOf(data.panelId) !== -1;

            if (fromSameGroup && this.tabsContainer.size === 1) {
                return true;
            }

            const { groupId, panelId } = data;
            const isSameGroup = this.id === groupId;
            if (isSameGroup && !position) {
                const oldIndex = this.tabsContainer.indexOf(panelId);
                if (oldIndex === index) {
                    return true;
                }
            }

            this._onMove.fire({
                target: position,
                groupId: data.groupId,
                itemId: data.panelId,
                index,
            });
        } else {
            this._onDidDrop.fire(
                new DockDidDropEvent({
                    nativeEvent: event,
                    position,
                    panel,
                    getData: () => getPanelData(),
                    group: this.groupPanel,
                    api: this._api,
                })
            );
        }
        return true;
    }

    updateDragAndDropState(): void {
        this.tabsContainer.updateDragAndDropState();
    }

    public override dispose(): void {
        super.dispose();


        // Dispose all tab groups
        for (const tabGroup of [...this._tabGroups]) {
            tabGroup.dispose();
        }
        for (const disposable of this._tabGroupDisposables.values()) {
            disposable.dispose();
        }
        this._tabGroupDisposables.clear();

        // Dispose any microtask-deferred disposables that haven't run yet
        for (const disposable of this._pendingMicrotaskDisposables) {
            disposable.dispose();
        }
        this._pendingMicrotaskDisposables.clear();

        for (const panel of this.panels) {
            panel.dispose();
        }

        this.tabsContainer.dispose();
        this.contentContainer.dispose();
    }
}
