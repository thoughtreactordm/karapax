import type {
    SerializedGridObject,
    ISerializedLeafNode,
    Gridview
} from '../gridview/gridview';
import {
    getRelativeLocation,
    getGridLocation,
    orthogonal
} from '../gridview/gridview';
import type {
    DroptargetOverlayModel,
    Position} from '../dnd/droptarget';
import {
    directionToPosition
} from '../dnd/droptarget';
import { tail, sequenceEquals } from '../array';
import type { IDockPanel } from './dockPanel';
import { DockPanel } from './dockPanel';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable, Disposable } from '../lifecycle';
import { Event, Emitter, addDisposableListener } from '../events';
import type { GroupviewPanelState } from './types';
import { sequentialNumberGenerator } from '../math';
import { DefaultDockDeserialzier } from './deserializer';
import type {
    AddGroupOptions,
    AddPanelOptions,
    DockComponentOptions,
    DockDndOverlayEvent,
    DockOptions,
    MovementOptions,
    DockHeaderPosition,
    LiveRegionEvent,
} from './options';
import {
    DockUnhandledDragOverEvent,
    isGroupOptionsWithGroup,
    isGroupOptionsWithPanel,
    isPanelOptionsWithGroup,
    isPanelOptionsWithPanel,
    resolveGap,
    resolveSpacing,
} from './options';
import type {
    Direction,
    IBaseGrid} from '../gridview/baseComponentGridview';
import {
    BaseGrid,
    toTarget,
} from '../gridview/baseComponentGridview';
import { DockApi } from '../api/component.api';
import { Orientation } from '../splitview/splitview';
import type {
    GroupOptions,
    GroupPanelViewState} from './dockGroupPanelModel';
import {
    DockDidDropEvent,
    DockWillDropEvent,
} from './dockGroupPanelModel';
import type {
    DockTabGroupChangeEvent,
    DockTabGroupCollapsedChangeEvent,
    DockTabGroupPanelChangeEvent,
    DockGroupDropLocation} from './events';
import {
    DockWillShowOverlayLocationEvent
} from './events';
import { DockGroupPanel } from './dockGroupPanel';
import { DockPanelModel } from './dockPanelModel';
import { getPanelData } from '../dnd/dataTransfer';
import type { PanelTransfer } from '../dnd/dataTransfer';
import type {
    GroupLock,
    PlacementContext,
    PlacementTarget,
    ZonePanel,
    ZonePolicy,
} from './zones';
import {
    devWarn,
    lockFromLegacy,
    normalizeLock,
    resolveGroupLock,
} from './zones';
import type { Parameters } from '../panel/types';
import {
    Classnames,
    onSashGestureEnd,
    toggleClass,
} from '../dom';
import type {
    GroupDragEvent,
    TabDragEvent,
} from './components/titlebar/tabsContainer';
import type {
    DockModule} from './modules';
import {
    assertModule,
    getRegisteredModules,
    ModuleRegistry,
} from './modules';
import { AllModules } from './allModules';
import type { IEdgeGroupServiceHost } from './edgeGroupService';
import type {
    IAccessibilityHost,
    IAdvancedDnDHost,
    ITabGroupChipsHost,
} from './moduleContracts';
import type { IHeaderActionsHost } from './headerActionsService';
import type {
    DockPanelRenderer} from '../overlay/overlayRenderContainer';
import {
    OverlayRenderContainer,
} from '../overlay/overlayRenderContainer';
import { StrictEventsSequencing } from './strictEventsSequencing';
import { PopupService } from './components/popupService';
import type { IRootDropTargetHost } from './rootDropTargetService';
import type { ILiveRegionHost } from './liveRegionService';
import type { IDragGhostSpec } from '../dnd/backend';
import { DropTargetAnchorContainer } from '../dnd/dropTargetAnchorContainer';
import { defaultTheme } from './theme';
import { LayoutHistory } from './history';
import type { DockInteractionEvent, DockRect } from './interactions';
import { DockInteractions, toDockRect } from './interactions';
import type { DockPanelGeometryChangeEvent } from './panelGeometry';
import { PanelGeometryTracker } from './panelGeometry';
import { DockCommands } from './commands';
import type { DockCommandsApi } from './commands';
import {
    LayoutTransactions,
    type BatchOptions,
    type DockCommittedEvents,
    type LayoutChangeEvent,
    type LayoutChangeReason,
    type OpenTransaction,
    type WithReason,
} from './transaction';
import type {
    EdgeGroupAutoHide,
    EdgeGroupAutoHideOptions,
    EdgeGroupPosition,
    EdgeGroupOptions,
    SerializedEdgeGroups,
    IEdgeGroupHost} from './dockShell';
import {
    EDGE_POSITIONS,
    resolveEdgeGroupAutoHide,
    ShellManager
} from './dockShell';
import { EdgeAutoHideController } from './edgeAutoHide';
import type { DockGroupPanelApi } from '../api/dockGroupPanelApi';
import type {
    DockTabGroupColorEntry} from './tabGroupAccent';
import {
    DEFAULT_TAB_GROUP_COLORS,
    TabGroupColorPalette,
} from './tabGroupAccent';

function buildTabGroupColorPalette(options: {
    tabGroupColors?: DockTabGroupColorEntry[];
    tabGroupAccent?: 'palette' | 'off';
}): TabGroupColorPalette {
    const entries = options.tabGroupColors ?? DEFAULT_TAB_GROUP_COLORS;
    const enabled = options.tabGroupAccent !== 'off';
    return new TabGroupColorPalette(entries, enabled);
}

export interface PanelReference {
    update: (event: { params: { [key: string]: any } }) => void;
    remove: () => void;
}

export interface SerializedDock {
    grid: {
        root: SerializedGridObject<GroupPanelViewState>;
        height: number;
        width: number;
        orientation: Orientation;
    };
    panels: Record<string, GroupviewPanelState>;
    activeGroup?: string;
    edgeGroups?: SerializedEdgeGroups;
}

export interface MovePanelEvent {
    panel: IDockPanel;
    from: DockGroupPanel;
}

type MoveGroupOptions = {
    from: { group: DockGroupPanel };
    to: { group: DockGroupPanel; position: Position };
    skipSetActive?: boolean;
};

type MoveGroupOrPanelOptions = {
    from: {
        groupId: string;
        panelId?: string;
        tabGroupId?: string;
    };
    to: {
        group: DockGroupPanel;
        position: Position;
        index?: number;
    };
    skipSetActive?: boolean;
    keepEmptyGroups?: boolean;
};

export interface DockMaximizedGroupChangeEvent {
    group: DockGroupPanel;
    isMaximized: boolean;
}

/** The coarse kind of a structural layout mutation (see `onWillMutateLayout`). */
export type DockLayoutMutationKind =
    | 'add'
    | 'remove'
    | 'move'
    | 'maximize'
    | 'tab-group'
    | 'pin'
    | 'load'
    | 'clear'
    | 'batch';

/**
 * Who caused an operation: `'user'` for changes driven by direct interaction
 * (drag-and-drop, tab UI, keyboard docking) and `'api'` for those entered
 * through a {@link DockApi} method called by application code. Lets
 * consumers (e.g. an undo stack, or a context-sync listener) treat the app's
 * own programmatic changes differently from end-user gestures.
 */
export type DockOrigin = 'user' | 'api';

export interface DockLayoutMutationEvent {
    readonly kind: DockLayoutMutationKind;
    readonly origin: DockOrigin;
    /** The reason of the transaction this mutation belongs to. */
    readonly reason: LayoutChangeReason;
}

/**
 * Fired by `onDidActivePanelChange` when the active panel changes. Carries the
 * {@link DockOrigin} so consumers can distinguish a user clicking a tab
 * from a programmatic `setActive` call (e.g. to avoid feedback loops when
 * syncing context off the active panel).
 */
export interface DockActivePanelChangeEvent {
    readonly panel: IDockPanel | undefined;
    readonly origin: DockOrigin;
    readonly reason: LayoutChangeReason;
}

/** A protected zone's slot, held across a restore that doesn't mention it. */
interface ProtectedSlot {
    group: DockGroupPanel;
    entry: { value: DockGroupPanel; disposable: IDisposable };
    side: Position;
    size: number;
}

interface RollbackSnapshot {
    readonly layout: SerializedDock;
    readonly text: string;
    /** Group ids in registration order, which `toJSON()` follows. */
    readonly groupOrder: string[];
}

function isThenable(value: unknown): boolean {
    return (
        typeof value === 'object' &&
        value !== null &&
        typeof (value as { then?: unknown }).then === 'function'
    );
}

export interface DockClearOptions {
    /**
     * Keep pinned tabs (and the groups holding them) instead of clearing
     * them. Off by default: `clear()` removes everything.
     */
    readonly keepPinned?: boolean;
}

/** A spatial (visual) direction for group-to-group navigation. */
export type GroupNavigationDirection = 'left' | 'right' | 'up' | 'down';

export interface IDockComponent extends IBaseGrid<DockGroupPanel> {
    readonly activePanel: IDockPanel | undefined;
    readonly totalPanels: number;
    readonly panels: IDockPanel[];
    readonly orientation: Orientation;
    readonly onDidDrop: Event<DockDidDropEvent>;
    readonly onWillDrop: Event<DockWillDropEvent>;
    /** Transactional events (what {@link DockApi} exposes). */
    readonly committed: DockCommittedEvents;
    /** Undo/redo (W1-19). */
    readonly history: LayoutHistory;
    /** Keyboard-first commands (W1-20). */
    readonly commands: DockCommandsApi;
    batch<T>(fn: () => T, options?: BatchOptions): T;
    readonly onWillMutateLayout: Event<DockLayoutMutationEvent>;
    readonly onDidMutateLayout: Event<DockLayoutMutationEvent>;
    currentOrigin(): DockOrigin;
    withOrigin<T>(origin: DockOrigin, func: () => T): T;
    readonly onWillShowOverlay: Event<DockWillShowOverlayLocationEvent>;
    readonly onDidRemovePanel: Event<IDockPanel>;
    readonly onDidAddPanel: Event<IDockPanel>;
    readonly onDidLayoutFromJSON: Event<void>;
    readonly onDidActivePanelChange: Event<DockActivePanelChangeEvent>;
    readonly onWillDragPanel: Event<TabDragEvent>;
    readonly onWillDragGroup: Event<GroupDragEvent>;
    readonly onDidRemoveGroup: Event<DockGroupPanel>;
    readonly onDidAddGroup: Event<DockGroupPanel>;
    readonly onDidActiveGroupChange: Event<DockGroupPanel | undefined>;
    readonly onUnhandledDragOver: Event<DockDndOverlayEvent>;
    readonly onDidMovePanel: Event<MovePanelEvent>;
    readonly onDidMaximizedGroupChange: Event<DockMaximizedGroupChangeEvent>;
    readonly onDidSuspendedChange: Event<boolean>;
    readonly suspended: boolean;
    /** A drag or sash resize started (W1-21). Always paired with an end. */
    readonly onDidStartInteraction: Event<DockInteractionEvent>;
    readonly onDidEndInteraction: Event<DockInteractionEvent>;
    /** A panel's content rectangle, visibility or covers changed (W1-21). */
    readonly onDidPanelGeometryChange: Event<DockPanelGeometryChangeEvent>;
    readonly onDidCreateTabGroup: Event<DockTabGroupChangeEvent>;
    readonly onDidDestroyTabGroup: Event<DockTabGroupChangeEvent>;
    readonly onDidAddPanelToTabGroup: Event<DockTabGroupPanelChangeEvent>;
    readonly onDidRemovePanelFromTabGroup: Event<DockTabGroupPanelChangeEvent>;
    readonly onDidTabGroupChange: Event<DockTabGroupChangeEvent>;
    readonly onDidTabGroupCollapsedChange: Event<DockTabGroupCollapsedChangeEvent>;
    readonly options: DockComponentOptions;
    readonly tabGroupColorPalette: TabGroupColorPalette;
    updateOptions(options: DockOptions): void;
    moveGroupOrPanel(options: MoveGroupOrPanelOptions): void;
    moveGroup(options: MoveGroupOptions): void;
    doSetGroupActive: (group: DockGroupPanel, skipFocus?: boolean) => void;
    removeGroup: (group: DockGroupPanel) => void;
    addPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): IDockPanel;
    removePanel(panel: IDockPanel): void;
    getGroupPanel: (id: string) => IDockPanel | undefined;
    // lifecycle
    addGroup(options?: AddGroupOptions): DockGroupPanel;
    closeAllGroups(): void;
    clear(options?: DockClearOptions): void;
    adjacentGroupInDirection(
        group: DockGroupPanel,
        direction: GroupNavigationDirection
    ): DockGroupPanel | undefined;
    // events
    moveToNext(options?: MovementOptions): void;
    moveToPrevious(options?: MovementOptions): void;
    setActivePanel(panel: IDockPanel): void;
    focus(): void;
    toJSON(): SerializedDock;
    fromJSON(data: SerializedDock): void;
    fromJSON(data: any, options?: { reuseExistingPanels: boolean }): void;
    addEdgeGroup(
        position: EdgeGroupPosition,
        options: EdgeGroupOptions
    ): DockGroupPanelApi;
    getEdgeGroup(
        position: EdgeGroupPosition
    ): DockGroupPanelApi | undefined;
    setEdgeGroupVisible(position: EdgeGroupPosition, visible: boolean): void;
    isEdgeGroupVisible(position: EdgeGroupPosition): boolean;
    removeEdgeGroup(position: EdgeGroupPosition): void;
    setZonePolicy(id: string, policy: ZonePolicy | undefined): void;
    removeZone(id: string): void;
}

export class DockComponent
    extends BaseGrid<DockGroupPanel>
    implements
        IDockComponent,
        IEdgeGroupServiceHost,
        ITabGroupChipsHost,
        IRootDropTargetHost,
        IHeaderActionsHost,
        IAdvancedDnDHost,
        ILiveRegionHost,
        IAccessibilityHost
{
    private readonly nextGroupId = sequentialNumberGenerator();
    private readonly _deserializer = new DefaultDockDeserialzier(this);
    private readonly _api: DockApi;
    private readonly _moduleRegistry = new ModuleRegistry<DockComponent>();
    private _options: Exclude<DockComponentOptions, 'orientation'>;
    private readonly _tabGroupColorPalette: TabGroupColorPalette;
    private readonly _shellThemeClassnames: Classnames | undefined;

    readonly overlayRenderContainer: OverlayRenderContainer;
    readonly popupService: PopupService;
    readonly rootDropTargetContainer: DropTargetAnchorContainer;

    private readonly _onWillDragPanel = new Emitter<TabDragEvent>();
    readonly onWillDragPanel: Event<TabDragEvent> = this._onWillDragPanel.event;

    private readonly _onWillDragGroup = new Emitter<GroupDragEvent>();
    readonly onWillDragGroup: Event<GroupDragEvent> =
        this._onWillDragGroup.event;

    private readonly _onDidDrop = new Emitter<DockDidDropEvent>();
    readonly onDidDrop: Event<DockDidDropEvent> = this._onDidDrop.event;

    private readonly _onWillDrop = new Emitter<DockWillDropEvent>();
    readonly onWillDrop: Event<DockWillDropEvent> = this._onWillDrop.event;

    // Transaction boundary bracketing each top-level structural mutation.
    // Compound operations (e.g. a drag that relocates a panel) nest via the
    // depth counter and bracket as a single transaction. See `mutation()`.
    private _mutationDepth = 0;
    // Current operation origin. Defaults to `'user'`; the DockApi boundary
    // flips it to `'api'` for the duration of a programmatic call via
    // `withOrigin`. Nested operations inherit the outermost origin (tracked by
    // `_originDepth`, independent of mutation bracketing so it also covers
    // active-panel changes that are not structural mutations).
    private _origin: DockOrigin = 'user';
    private _originDepth = 0;

    /**
     * The transaction layer. The `onDid*` emitters on this class are the
     * dock's *internal* signals: they fire immediately, mid-operation, and
     * the modules build on them. {@link DockApi} exposes the events of
     * `transactions` instead, which fire only at commit, net of everything
     * that happened inside the transaction, each tagged with a reason.
     */
    readonly transactions = new LayoutTransactions(this);
    /** Undo/redo (W1-19). Exposed as `api.history`. */
    readonly history: LayoutHistory;
    /** Keyboard-first commands (W1-20). Exposed as `api.commands`. */
    readonly commands: DockCommands;
    /** A loose (unbracketed) change is waiting for `withOrigin` to finish. */
    private _looseCommitPending = false;
    /**
     * Set while a transaction that can roll back is open: panels removed
     * inside it are parked here, still alive, and are only disposed once the
     * transaction commits. A rollback puts them back as they were.
     */
    private _parkedPanels:
        | Map<
              string,
              { panel: IDockPanel; renderContainer: OverlayRenderContainer }
          >
        | undefined;
    private _rollingBack = false;
    /**
     * Set while a rollback, undo or redo restores a complete layout: empty
     * rails and protected slots are put back exactly as the layout says.
     */
    private _exactRestore = false;
    /** Set by `removeZone`: protected slots may go. */
    private _removingZone = false;
    /** Set while a restore clears the layout: protected slots are handled by the restore. */
    private _restoring = false;

    private readonly _onDidMutateLayoutCommitted = new Emitter<
        DockLayoutMutationEvent
    >();
    private readonly _onDidLayoutFromJSONCommitted =
        new Emitter<LayoutChangeEvent>();
    private readonly _tabGroupEventsCommitted = {
        create: new Emitter<WithReason<DockTabGroupChangeEvent>>(),
        destroy: new Emitter<WithReason<DockTabGroupChangeEvent>>(),
        addPanel: new Emitter<WithReason<DockTabGroupPanelChangeEvent>>(),
        removePanel: new Emitter<WithReason<DockTabGroupPanelChangeEvent>>(),
        change: new Emitter<WithReason<DockTabGroupChangeEvent>>(),
        collapsed: new Emitter<
            WithReason<DockTabGroupCollapsedChangeEvent>
        >(),
    };

    /**
     * The transactional events behind {@link DockApi}: delivered at commit,
     * net, in a fixed order, each carrying the transaction's reason.
     */
    readonly committed: DockCommittedEvents = {
        onDidAddPanel: this.transactions.onDidAddPanel,
        onDidRemovePanel: this.transactions.onDidRemovePanel,
        onDidAddGroup: this.transactions.onDidAddGroup,
        onDidRemoveGroup: this.transactions.onDidRemoveGroup,
        onDidMovePanel: this.transactions.onDidMovePanel,
        onDidActiveGroupChange: this.transactions.onDidActiveGroupChange,
        onDidActivePanelChange: this.transactions.onDidActivePanelChange,
        onDidMaximizedGroupChange: this.transactions.onDidMaximizedGroupChange,
        onDidLayoutChange: this.transactions.onDidLayoutChange,
        onDidMutateLayout: this._onDidMutateLayoutCommitted.event,
        onDidLayoutFromJSON: this._onDidLayoutFromJSONCommitted.event,
        onDidCreateTabGroup: this._tabGroupEventsCommitted.create.event,
        onDidDestroyTabGroup: this._tabGroupEventsCommitted.destroy.event,
        onDidAddPanelToTabGroup: this._tabGroupEventsCommitted.addPanel.event,
        onDidRemovePanelFromTabGroup:
            this._tabGroupEventsCommitted.removePanel.event,
        onDidTabGroupChange: this._tabGroupEventsCommitted.change.event,
        onDidTabGroupCollapsedChange:
            this._tabGroupEventsCommitted.collapsed.event,
    };
    private readonly _onWillMutateLayout =
        new Emitter<DockLayoutMutationEvent>();
    readonly onWillMutateLayout: Event<DockLayoutMutationEvent> =
        this._onWillMutateLayout.event;
    private readonly _onDidMutateLayout =
        new Emitter<DockLayoutMutationEvent>();
    readonly onDidMutateLayout: Event<DockLayoutMutationEvent> =
        this._onDidMutateLayout.event;

    private readonly _onWillShowOverlay =
        new Emitter<DockWillShowOverlayLocationEvent>();
    readonly onWillShowOverlay: Event<DockWillShowOverlayLocationEvent> =
        this._onWillShowOverlay.event;

    private readonly _onUnhandledDragOver =
        new Emitter<DockDndOverlayEvent>();
    readonly onUnhandledDragOver: Event<DockDndOverlayEvent> =
        this._onUnhandledDragOver.event;

    private readonly _onDidRemovePanel = new Emitter<IDockPanel>();
    readonly onDidRemovePanel: Event<IDockPanel> =
        this._onDidRemovePanel.event;

    private readonly _onDidAddPanel = new Emitter<IDockPanel>();
    readonly onDidAddPanel: Event<IDockPanel> = this._onDidAddPanel.event;

    private readonly _onDidLayoutFromJSON = new Emitter<void>();
    readonly onDidLayoutFromJSON: Event<void> = this._onDidLayoutFromJSON.event;

    private readonly _onDidActivePanelChange =
        new Emitter<DockActivePanelChangeEvent>({ replay: true });
    readonly onDidActivePanelChange: Event<DockActivePanelChangeEvent> =
        this._onDidActivePanelChange.event;

    private readonly _onDidMovePanel = new Emitter<MovePanelEvent>();
    readonly onDidMovePanel = this._onDidMovePanel.event;

    private readonly _onDidCreateTabGroup =
        new Emitter<DockTabGroupChangeEvent>();
    readonly onDidCreateTabGroup: Event<DockTabGroupChangeEvent> =
        this._onDidCreateTabGroup.event;

    private readonly _onDidDestroyTabGroup =
        new Emitter<DockTabGroupChangeEvent>();
    readonly onDidDestroyTabGroup: Event<DockTabGroupChangeEvent> =
        this._onDidDestroyTabGroup.event;

    private readonly _onDidAddPanelToTabGroup =
        new Emitter<DockTabGroupPanelChangeEvent>();
    readonly onDidAddPanelToTabGroup: Event<DockTabGroupPanelChangeEvent> =
        this._onDidAddPanelToTabGroup.event;

    private readonly _onDidRemovePanelFromTabGroup =
        new Emitter<DockTabGroupPanelChangeEvent>();
    readonly onDidRemovePanelFromTabGroup: Event<DockTabGroupPanelChangeEvent> =
        this._onDidRemovePanelFromTabGroup.event;

    private readonly _onDidTabGroupChange =
        new Emitter<DockTabGroupChangeEvent>();
    readonly onDidTabGroupChange: Event<DockTabGroupChangeEvent> =
        this._onDidTabGroupChange.event;

    private readonly _onDidTabGroupCollapsedChange =
        new Emitter<DockTabGroupCollapsedChangeEvent>();
    readonly onDidTabGroupCollapsedChange: Event<DockTabGroupCollapsedChangeEvent> =
        this._onDidTabGroupCollapsedChange.event;

    fireDidCreateTabGroup(event: DockTabGroupChangeEvent): void {
        this._onDidCreateTabGroup.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.create.fire({ ...event, reason })
        );
    }

    fireDidDestroyTabGroup(event: DockTabGroupChangeEvent): void {
        this._onDidDestroyTabGroup.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.destroy.fire({ ...event, reason })
        );
    }

    fireDidAddPanelToTabGroup(event: DockTabGroupPanelChangeEvent): void {
        this._onDidAddPanelToTabGroup.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.addPanel.fire({ ...event, reason })
        );
    }

    fireDidRemovePanelFromTabGroup(
        event: DockTabGroupPanelChangeEvent
    ): void {
        this._onDidRemovePanelFromTabGroup.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.removePanel.fire({ ...event, reason })
        );
    }

    fireDidTabGroupChange(event: DockTabGroupChangeEvent): void {
        this._onDidTabGroupChange.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.change.fire({ ...event, reason })
        );
    }

    fireDidTabGroupCollapsedChange(
        event: DockTabGroupCollapsedChangeEvent
    ): void {
        this._onDidTabGroupCollapsedChange.fire(event);
        this.passthrough((reason) =>
            this._tabGroupEventsCommitted.collapsed.fire({ ...event, reason })
        );
    }

    private readonly _onDidMaximizedGroupChange =
        new Emitter<DockMaximizedGroupChangeEvent>();
    readonly onDidMaximizedGroupChange = this._onDidMaximizedGroupChange.event;

    private readonly _shellManager: ShellManager | undefined;
    private readonly _edgeAutoHide: EdgeAutoHideController | undefined;
    /**
     * Rails whose last panel left during the open transaction. Checked when
     * the outermost mutation finishes; a rail that got a panel back in the
     * meantime stays.
     */
    private readonly _emptiedEdgeRails = new Set<EdgeGroupPosition>();
    /** A restore ran in this transaction: check every rail, not just emptied ones. */
    private _sweepAllEdgeRails = false;
    /**
     * Options of rails removed for being empty, by position, so a drop on
     * that edge brings the rail back as it was. Kept for the dock's lifetime.
     */
    private readonly _removedEdgeRails = new Map<
        EdgeGroupPosition,
        EdgeGroupOptions
    >();
    private _overlayEdgeKey = '';
    private readonly _onDidEdgeOverlayChange = new Emitter<void>();
    /**
     * Internal: the set of rails revealed as overlays changed. The panel
     * geometry event (W1-21) reports {@link overlayEdgeGroups} as `coveredBy`.
     */
    readonly onDidEdgeOverlayChange: Event<void> =
        this._onDidEdgeOverlayChange.event;
    private _inShellLayout = false;
    private _suspended = false;
    private _relayoutOnResume = false;
    private _pendingLayout: { width: number; height: number } | undefined;
    /**
     * Whether the host has laid the dock out at a real (non-zero) size.
     * Until then (and until the shell has measured itself) the grid sits at
     * its 100x100 minimum, and a split made at that size stays lopsided
     * when the grid grows.
     */
    private _hostSized = false;

    private readonly _onDidRemoveGroup = new Emitter<DockGroupPanel>();
    readonly onDidRemoveGroup: Event<DockGroupPanel> =
        this._onDidRemoveGroup.event;

    protected readonly _onDidAddGroup = new Emitter<DockGroupPanel>();
    readonly onDidAddGroup: Event<DockGroupPanel> =
        this._onDidAddGroup.event;

    private readonly _onDidSuspendedChange = new Emitter<boolean>();
    /**
     * Fires synchronously when the dock is suspended or resumed: before the
     * core freezes, and after it has caught up on resume. Hosts use it to
     * pause and resume the content they render into panels.
     */
    readonly onDidSuspendedChange: Event<boolean> =
        this._onDidSuspendedChange.event;

    private readonly _onDidOptionsChange = new Emitter<void>();
    readonly onDidOptionsChange: Event<void> = this._onDidOptionsChange.event;

    /** Drags and sash resizes, reported as start/end pairs (W1-21). */
    private readonly _interactions: DockInteractions;
    get onDidStartInteraction(): Event<DockInteractionEvent> {
        return this._interactions.onDidStart;
    }
    get onDidEndInteraction(): Event<DockInteractionEvent> {
        return this._interactions.onDidEnd;
    }

    /** Panel content rectangles, reported once per frame when they change (W1-21). */
    private readonly _geometry = new PanelGeometryTracker({
        isSuspended: () => this._suspended,
        panels: () => this.panels,
        measure: (panel) => {
            const rect = this.panelContentRect(panel);
            return {
                rect,
                visible:
                    panel.api.isVisible && rect.width > 0 && rect.height > 0,
            };
        },
        covers: () =>
            this.overlayEdgeGroups.map(({ position, group, rect }) => ({
                cover: {
                    kind: 'edge-rail' as const,
                    position,
                    rect: toDockRect(rect),
                },
                contains: (panel: IDockPanel) => panel.group === group,
            })),
    });
    readonly onDidPanelGeometryChange: Event<DockPanelGeometryChangeEvent> =
        this._geometry.onDidChange;

    private readonly _onDidActiveGroupChange = new Emitter<
        DockGroupPanel | undefined
    >();
    readonly onDidActiveGroupChange: Event<DockGroupPanel | undefined> =
        this._onDidActiveGroupChange.event;

    get orientation(): Orientation {
        return this.gridview.orientation;
    }

    get totalPanels(): number {
        return this.panels.length;
    }

    get panels(): IDockPanel[] {
        return this.groups.flatMap((group) => group.panels);
    }

    get options(): DockComponentOptions {
        return this._options;
    }

    get tabGroupColorPalette(): TabGroupColorPalette {
        return this._tabGroupColorPalette;
    }

    get activePanel(): IDockPanel | undefined {
        const activeGroup = this.activeGroup;

        if (!activeGroup) {
            return undefined;
        }

        return activeGroup.activePanel;
    }

    get renderer(): DockPanelRenderer {
        return this.options.defaultRenderer ?? 'onlyWhenVisible';
    }

    get defaultHeaderPosition(): DockHeaderPosition {
        return this.options.defaultHeaderPosition ?? 'top';
    }

    get api(): DockApi {
        return this._api;
    }

    private get _edgeGroupService() {
        return this._moduleRegistry.services.edgeGroupService;
    }

    private get _rootDropTargetService() {
        // Optional like every other module service — RootDropTargetModule can be
        // removed from the registered set without crashing the component.
        return this._moduleRegistry.services.rootDropTargetService;
    }

    private get _advancedDnDService() {
        // Optional — callers `?.`-guard so the module can be removed from
        // AllModules. Absent ⇒ the onWill* hooks simply don't fire (≡ no
        // subscriber), which is invisible to apps not customising DnD.
        return this._moduleRegistry.services.advancedDnDService;
    }

    get headerActionsService() {
        return this._moduleRegistry.services.headerActionsService;
    }

    isGridEmpty(): boolean {
        return this.gridview.length === 0;
    }

    rootDropTargetOverrideTarget() {
        return this.rootDropTargetContainer?.model;
    }

    dispatchUnhandledDragOver(
        nativeEvent: DragEvent | PointerEvent,
        position: Position
    ): boolean {
        const event = new DockUnhandledDragOverEvent(
            nativeEvent,
            'edge',
            position,
            getPanelData
        );
        this._onUnhandledDragOver.fire(event);
        return event.isAccepted;
    }

    // IAdvancedDnDHost — the emitters stay here so the public onWill* event
    // shape is unchanged; AdvancedDnDService routes the per-group fires
    // through these. Engine guards (e.g. disableDnd) run on the component
    // ahead of the dispatch.
    fireWillDragPanel(event: TabDragEvent): void {
        if (!this.isUserDriven()) {
            return;
        }
        this._onWillDragPanel.fire(event);
    }

    fireWillDragGroup(event: GroupDragEvent): void {
        if (!this.isUserDriven()) {
            return;
        }
        this._onWillDragGroup.fire(event);
    }

    fireWillDrop(event: DockWillDropEvent): void {
        if (!this.isUserDriven()) {
            return;
        }
        this._onWillDrop.fire(event);
    }

    fireWillShowOverlay(event: DockWillShowOverlayLocationEvent): void {
        if (!this.isUserDriven()) {
            return;
        }
        this._onWillShowOverlay.fire(event);
    }

    /**
     * Resolve the custom group drag ghost (via the AdvancedDnD module), or
     * `undefined` to fall back to the default chip. Returns `undefined` when
     * the module is absent — the default ghost then renders.
     */
    buildGroupDragGhost(group: DockGroupPanel): IDragGhostSpec | undefined {
        return this._advancedDnDService?.buildGroupDragGhost(group);
    }

    /**
     * Resolve the app-supplied drop overlay model (via the AdvancedDnD module)
     * for a group drop target, or `undefined` to keep the target's default.
     */
    resolveDropOverlayModel(
        location: DockGroupDropLocation,
        group?: DockGroupPanel
    ): DroptargetOverlayModel | undefined {
        return this._advancedDnDService?.resolveOverlayModel(location, group);
    }

    // IAccessibilityHost — keyboard docking reaches the AdvancedDnD preview +
    // LiveRegion announcer through these so the service stays decoupled.
    /** Outermost element — the shell (incl. edge groups) once built, else the gridview. */
    get rootElement(): HTMLElement {
        return this._shellManager?.element ?? this.element;
    }

    /**
     * The next / previous group in gridview (spatial) order, wrapping round.
     * The keyboard accessibility module's focus navigation is built on this
     * primitive — the only piece that needs the grid internals; the rest of
     * the navigation logic lives in the AccessibilityService.
     */
    adjacentGroup(
        group: DockGroupPanel,
        reverse: boolean
    ): DockGroupPanel | undefined {
        // gridview traversal only covers grid groups; an edge group isn't in
        // the grid, so there's no adjacent grid group to step to.
        if (group.api.location.type !== 'grid') {
            return undefined;
        }
        const location = getGridLocation(group.element);
        return <DockGroupPanel | undefined>(
            (reverse
                ? this.gridview.previous(location)
                : this.gridview.next(location)
            )?.view
        );
    }

    /**
     * The nearest grid group in a spatial direction from `group`, by
     * comparing group centre points. Floating and popout groups sit outside
     * the grid's geometry and are ignored. Returns `undefined` when there is
     * no group in that direction.
     */
    adjacentGroupInDirection(
        group: DockGroupPanel,
        direction: GroupNavigationDirection
    ): DockGroupPanel | undefined {
        if (group.api.location.type !== 'grid') {
            return undefined;
        }
        const from = group.element.getBoundingClientRect();
        const fromX = from.left + from.width / 2;
        const fromY = from.top + from.height / 2;

        let best: DockGroupPanel | undefined;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const candidate of this.groups) {
            if (candidate === group || candidate.api.location.type !== 'grid') {
                continue;
            }
            const rect = candidate.element.getBoundingClientRect();
            const dx = rect.left + rect.width / 2 - fromX;
            const dy = rect.top + rect.height / 2 - fromY;
            // Require the candidate to sit predominantly in the asked-for
            // direction (dominant axis), so 'left' ignores a group that's
            // mostly above/below.
            const inDirection =
                direction === 'left'
                    ? dx < 0 && Math.abs(dx) >= Math.abs(dy)
                    : direction === 'right'
                      ? dx > 0 && Math.abs(dx) >= Math.abs(dy)
                      : direction === 'up'
                        ? dy < 0 && Math.abs(dy) >= Math.abs(dx)
                        : dy > 0 && Math.abs(dy) >= Math.abs(dx);
            if (!inDirection) {
                continue;
            }
            const distance = dx * dx + dy * dy;
            if (distance < bestDistance) {
                bestDistance = distance;
                best = candidate;
            }
        }
        return best;
    }

    showDropPreview(
        group: DockGroupPanel,
        position: Position
    ): IDisposable {
        return (
            this._advancedDnDService?.showPreviewOverlay(group, position) ??
            Disposable.NONE
        );
    }

    announce(
        message: string,
        politeness?: 'polite' | 'assertive'
    ): void {
        this._moduleRegistry.services.liveRegionService?.announce(
            message,
            politeness
        );
    }

    /** Announce a panel event through the `getAnnouncement` / `messages` hooks. */
    announceEvent(panel: IDockPanel, kind: LiveRegionEvent['kind']): void {
        this._moduleRegistry.services.liveRegionService?.announceEvent(
            panel,
            kind
        );
    }

    dockPanel(
        panel: IDockPanel,
        group: DockGroupPanel,
        position: Position
    ): void {
        this.moveGroupOrPanel({
            from: { groupId: panel.group.id, panelId: panel.id },
            to: { group, position },
        });
    }

    get mountElement(): HTMLElement {
        return this.gridview.element;
    }

    hasVisibleGridGroup(): boolean {
        return this.groups.some(
            (group) => group.api.location.type === 'grid' && group.api.isVisible
        );
    }

    fireLayoutChange(): void {
        this._bufferOnDidLayoutChange.fire();
    }

    /** The maximized group, if any. */
    maximizedGroup(): DockGroupPanel | undefined {
        if (!this.hasMaximizedGroup()) {
            return undefined;
        }
        return this.groups.find((group) => this.isMaximizedGroup(group));
    }

    /**
     * `onWill*` events are a veto on user input. While code is driving the
     * layout (any transaction whose reason is not `'user'`) they are skipped,
     * so a code-driven change is never vetoed halfway through.
     */
    private isUserDriven(): boolean {
        const tx = this.transactions.current;
        return !tx || tx.reason === 'user';
    }

    /** The reason a change made right now would be tagged with. */
    currentReason(): LayoutChangeReason {
        return this.transactions.current?.reason ?? this._origin;
    }

    /**
     * Deliver an event that is not derived from the before/after comparison:
     * held until the open transaction commits (or fired at once when there is
     * none), with the transaction's reason.
     */
    private passthrough(fire: (reason: LayoutChangeReason) => void): void {
        const tx = this.transactions.current;
        if (tx) {
            tx.passthrough.push(fire);
        } else {
            fire(this._origin);
        }
    }

    /**
     * An internal signal fired. Inside a transaction the commit picks the
     * change up; outside one, commit it now (or when the enclosing
     * `withOrigin` call ends, so a multi-step operation is reported once).
     */
    private noteLooseChange(): void {
        if (this.transactions.current) {
            return;
        }
        if (this._originDepth > 0) {
            this._looseCommitPending = true;
            return;
        }
        this.transactions.commitLoose(this._origin);
    }

    constructor(container: HTMLElement, options: DockComponentOptions) {
        super(container, {
            proportionalLayout: true,
            orientation: Orientation.HORIZONTAL,
            styles: options.hideBorders
                ? { separatorBorder: 'transparent' }
                : undefined,
            disableAutoResizing: options.disableAutoResizing,
            locked: options.locked,
            margin: resolveGap(options),
            className: options.className,
        });

        this._options = options;
        this._tabGroupColorPalette = buildTabGroupColorPalette(options);
        const transactions = this.transactions;
        this.history = new LayoutHistory(
            {
                toJSON: () => this.toJSON(),
                get inTransaction() {
                    return transactions.current !== undefined;
                },
                applyHistoryLayout: (layout, reason) =>
                    this.applyHistoryLayout(layout, reason),
            },
            options.history
        );

        // Internal seam: defaults to the full set, but tests can supply a
        // subset to assert every module is independently removable (and the
        // opt-in module API will build on this later). Not part of the public
        // options surface.
        const explicitModules = (options as { modules?: DockModule<any>[] })
            .modules;
        const modules = explicitModules ?? [
            ...AllModules,
            ...getRegisteredModules(),
        ];
        for (const module of modules) {
            this._moduleRegistry.register(module);
        }
        this._moduleRegistry.initialize(this);


        this.popupService = new PopupService(this.element);
        this._api = new DockApi(this);

        // The shell always wraps the dock element so edge groups can be
        // added at any time via addEdgeGroup() without re-parenting the DOM.
        this.disableResizing = true;
        this.element.remove();

        this._shellManager = new ShellManager(
            container,
            this.element,
            (w, h) => this._layoutFromShell(w, h),
            resolveGap(options),
            options.theme?.edgeGroupCollapsedSize
        );
        // The shell wraps the dock element, so move the popup anchor
        // into the shell so overflow dropdowns in edge groups position correctly
        this.popupService.updateRoot(this._shellManager.element);
        this._shellThemeClassnames = new Classnames(this._shellManager.element);

        const shell = this._shellManager;
        this._edgeAutoHide = new EdgeAutoHideController({
            rootElement: shell.element,
            getElement: (position) => shell.getEdgeGroupElement(position),
            getSash: (position) => shell.getEdgeGroupSash(position),
            getAutoHide: (position) =>
                resolveEdgeGroupAutoHide(shell.getEdgeGroupAutoHide(position)),
            isCollapsed: (position) => shell.isEdgeGroupCollapsed(position),
            setCollapsed: (position, collapsed) => {
                const group = this._edgeGroupService?.get(position);
                if (group) {
                    this.setEdgeGroupCollapsed(group, collapsed);
                }
            },
        });
        this.addDisposables(this._edgeAutoHide, this._onDidEdgeOverlayChange);

        // Anchor the overlay container to the shell element so that edge groups
        // (which live outside this.element in the shell layout) are covered when
        // dndOverlayMounting is 'absolute'.
        this.rootDropTargetContainer = new DropTargetAnchorContainer(
            this._shellManager.element,
            { disabled: true }
        );
        this.overlayRenderContainer = new OverlayRenderContainer(
            this._shellManager.element,
            this
        );

        toggleClass(this.gridview.element, 'kx-dock', true);
        toggleClass(this.element, 'kx-debug', !!options.debug);

        this.updateTheme();
        this.setSuspended(!!options.suspended);

        // lock.resize pins locked groups and rails for the whole sash
        // gesture, and one sash drag, however many resize steps it takes, is
        // one undo step. Capture phase: this runs before the splitview reads
        // the constraints and moves anything on its own pointerdown.
        this.addDisposables(
            addDisposableListener(
                this.rootElement,
                'pointerdown',
                (event) => {
                    const target = event.target as Element | null;
                    if (!target?.closest?.('.kx-sash')) {
                        return;
                    }
                    const frozen = this.freezeResizeLocked();
                    this.history.beginGesture();
                    onSashGestureEnd(this.rootElement.ownerDocument, () => {
                        if (frozen) {
                            this.releaseResizeLocked();
                        }
                        this.history.endGesture();
                    });
                },
                true
            )
        );

        // Drags and sash resizes as start/end pairs; also sets
        // `data-dragging` / `data-resizing` on the root and the iframe
        // shield.
        this._interactions = new DockInteractions({
            id: this.id,
            rootElement: this.rootElement,
            iframeShield: () => !!this.options.iframeShield,
            visiblePanels: (within) => this.visiblePanels(within),
            hasPanel: (panel) => this.panels.includes(panel),
            contentRect: (panel) => this.panelContentRect(panel),
            contentHosts: () => [
                ...this.groups.map((group) => group.model.contentElement),
                ...this.overlayRenderContainer.elements,
            ],
            didMoveSash: () => this._geometry.schedule(),
        });
        this.addDisposables(
            this._interactions.onDidEnd(() => this._geometry.schedule())
        );

        if (options.debug) {
            this.addDisposables(new StrictEventsSequencing(this));
        }

        this.addDisposables(
            this.rootDropTargetContainer,
            this.overlayRenderContainer,
            this._onWillDragPanel,
            this._onWillDragGroup,
            this._onWillShowOverlay,
            this._onDidActivePanelChange,
            this._onDidAddPanel,
            this._onDidRemovePanel,
            this._onDidLayoutFromJSON,
            this._onDidDrop,
            this._onWillDrop,
            this._onWillMutateLayout,
            this._onDidMutateLayout,
            this._onDidMovePanel,
            this._onDidMovePanel.event(() => {
                /**
                 * Update overlay positions after DOM layout completes to prevent 0×0 dimensions.
                 * With defaultRenderer="always" this results in panel content not showing after move operations.
                 * Debounced to avoid multiple calls when moving groups with multiple panels.
                 */
                this.debouncedUpdateAllPositions();
            }),
            this._onDidAddGroup,
            this._onDidRemoveGroup,
            this._onDidActiveGroupChange,
            this._onUnhandledDragOver,
            this._onDidMaximizedGroupChange,
            this._onDidCreateTabGroup,
            this._onDidDestroyTabGroup,
            this._onDidAddPanelToTabGroup,
            this._onDidRemovePanelFromTabGroup,
            this._onDidTabGroupChange,
            this._onDidTabGroupCollapsedChange,
            Event.any<unknown>(
                this.onDidCreateTabGroup,
                this.onDidDestroyTabGroup,
                this.onDidAddPanelToTabGroup,
                this.onDidRemovePanelFromTabGroup,
                this.onDidTabGroupChange,
                this.onDidTabGroupCollapsedChange
            )(() => {
                // Tab-group mutations persist as layout changes.
                this.fireLayoutChange();
            }),
            this._onDidOptionsChange,
            this._onDidSuspendedChange,
            this.transactions,
            this._onDidMutateLayoutCommitted,
            this._onDidLayoutFromJSONCommitted,
            ...Object.values(this._tabGroupEventsCommitted),
            this._bufferOnDidLayoutChange.onDidRequest(() => {
                this.transactions.requestLayoutChange(this._origin);
            }),
            this._bufferOnDidLayoutChange.onEvent(() => {
                this.transactions.deliverLayoutChange();
            }),
            Event.any<unknown>(
                this.onDidAdd,
                this.onDidRemove,
                this.onDidActiveChange,
                this.onDidMaximizedChange,
                this._onDidAddPanel.event,
                this._onDidRemovePanel.event,
                this._onDidAddGroup.event,
                this._onDidRemoveGroup.event,
                this._onDidActivePanelChange.event,
                this._onDidMovePanel.event
            )(() => {
                this.noteLooseChange();
            }),
            this._onDidMovePanel.event((event) => {
                this.transactions.current?.moved.add(event.panel);
            }),
            this.onDidAdd((event) => {
                if (!this._moving) {
                    this._onDidAddGroup.fire(event);
                }
            }),
            this.onDidRemove((event) => {
                if (!this._moving) {
                    this._onDidRemoveGroup.fire(event);
                }
            }),
            this.onDidActiveChange((event) => {
                if (!this._moving) {
                    this._onDidActiveGroupChange.fire(event);
                }
            }),
            this.onDidMaximizedChange((event) => {
                this._onDidMaximizedGroupChange.fire({
                    group: event.panel,
                    isMaximized: event.isMaximized,
                });
            }),
            Event.any<unknown>(
                this.onDidAddPanel,
                this.onDidRemovePanel,
                this.onDidAddGroup,
                this.onDidRemove,
                this.onDidRemoveGroup,
                this.onDidMovePanel,
                this.onDidActivePanelChange
            )(() => {
                this._bufferOnDidLayoutChange.fire();
            }),
            Disposable.from(() => {
                // Registry disposes init() subscriptions then every module
                // service that implements IDisposable. The order matters so
                // init handlers stop firing into services about to be torn
                // down.
                this._moduleRegistry.dispose();
                this._shellManager?.dispose();
            }),
            this.history
        );
        // Layout passes that can move a panel without resizing it. Groups
        // report their own resizes and tab switches (see createGroup).
        const win = this.rootElement.ownerDocument.defaultView;
        // (The tracker itself is disposed in dispose(), with the interactions.)
        this.addDisposables(
            Event.any<unknown>(
                this.onDidAdd,
                this.onDidRemove,
                this.onDidMaximizedChange,
                this._onDidAddGroup.event,
                this._onDidRemoveGroup.event,
                this._onDidMovePanel.event
            )(() => this._geometry.schedule()),
            ...(win
                ? [
                      addDisposableListener(win, 'resize', () =>
                          this._geometry.schedule()
                      ),
                  ]
                : [])
        );

        this.commands = new DockCommands(this);
        this.addDisposables(this.commands);

        // Root edge-drop wiring lives with its (optional) module — guard it so
        // the module is independently removable.
        const rootDropTarget = this._rootDropTargetService;
        if (rootDropTarget) {
            this.addDisposables(
                rootDropTarget.onWillShowOverlay((event) => {
                    if (
                        this.gridview.length > 0 &&
                        event.position === 'center'
                    ) {
                        // option only available when no panels in primary grid
                        return;
                    }

                    if (!this.isUserDriven()) {
                        return;
                    }

                    this._onWillShowOverlay.fire(
                        new DockWillShowOverlayLocationEvent(event, {
                            kind: 'edge',
                            panel: undefined,
                            api: this._api,
                            group: undefined,
                            getData: getPanelData,
                        })
                    );
                }),
                rootDropTarget.onDrop((event) => {
                    const willDropEvent = new DockWillDropEvent({
                        nativeEvent: event.nativeEvent,
                        position: event.position,
                        panel: undefined,
                        api: this._api,
                        group: undefined,
                        getData: getPanelData,
                        kind: 'edge',
                    });

                    if (this.isUserDriven()) {
                        this._onWillDrop.fire(willDropEvent);
                    }

                    if (willDropEvent.defaultPrevented) {
                        return;
                    }

                    const data = getPanelData();

                    if (
                        data &&
                        data.viewId === this.id &&
                        !this.canDropAtRoot()
                    ) {
                        return;
                    }

                    if (
                        data &&
                        data.viewId === this.id &&
                        data.panelId &&
                        !data.tabGroupId &&
                        this.routeDroppedPanel(data.groupId, data.panelId, {
                            group: undefined,
                            position: event.position,
                        })
                    ) {
                        return;
                    }

                    if (data) {
                        this.moveToRoot(
                            {
                                groupId: data.groupId,
                                panelId: data.panelId ?? undefined,
                            },
                            event.position
                        );
                    } else {
                        this._onDidDrop.fire(
                            new DockDidDropEvent({
                                nativeEvent: event.nativeEvent,
                                position: event.position,
                                panel: undefined,
                                api: this._api,
                                group: undefined,
                                getData: getPanelData,
                            })
                        );
                    }
                })
            );
        }

        // Final module wiring: runs after the host is fully constructed.
        // Modules subscribe to host events here so the component doesn't
        // need to manually invoke them at scattered call sites.
        this._moduleRegistry.postConstruct(this);
    }

    override setVisible(panel: DockGroupPanel, visible: boolean): void {
        switch (panel.api.location.type) {
            case 'grid':
                super.setVisible(panel, visible);
                break;
            case 'edge':
                // Edge group visibility is managed via setEdgeGroupVisible
                break;
        }
    }

    /**
     * Move a panel (or a whole group) to the layout's outer edge at
     * `position`, as a drop on the root does: beside the whole grid, or into
     * the rail on that edge when one was removed for being empty.
     */
    moveToRoot(
        from: { groupId: string; panelId?: string },
        position: Position
    ): void {
        if (position !== 'center' && this._removedEdgeRails.has(position)) {
            // A rail was removed from this edge for being empty: the drop
            // brings it back instead of splitting the grid.
            this.mutation('move', () => {
                const rail = this.restoreRemovedEdgeRail(
                    position as EdgeGroupPosition
                );
                if (!rail) {
                    return;
                }
                this.moveGroupOrPanel({
                    from,
                    to: { group: rail, position: 'center' },
                });
            });
            return;
        }
        this.moveGroupOrPanel({
            from,
            to: { group: this.orthogonalize(position), position: 'center' },
        });
    }

    /** Keyboard move mode: preview a root target (see the root drop module). */
    showRootMoveTarget(
        zones: readonly Position[],
        hover: Position | null
    ): void {
        this._rootDropTargetService?.showMoveTarget(zones, hover);
    }

    clearRootMoveTarget(): void {
        this._rootDropTargetService?.clearMoveTarget();
    }

    private orthogonalize(
        position: Position,
        options?: GroupOptions
    ): DockGroupPanel {
        this.gridview.normalize();

        switch (position) {
            case 'top':
            case 'bottom':
                if (this.gridview.orientation === Orientation.HORIZONTAL) {
                    // we need to add to a vertical splitview but the current root is a horizontal splitview.
                    // insert a vertical splitview at the root level and add the existing view as a child
                    this.gridview.insertOrthogonalSplitviewAtRoot();
                }
                break;
            case 'left':
            case 'right':
                if (this.gridview.orientation === Orientation.VERTICAL) {
                    // we need to add to a horizontal splitview but the current root is a vertical splitview.
                    // insert a horiziontal splitview at the root level and add the existing view as a child
                    this.gridview.insertOrthogonalSplitviewAtRoot();
                }
                break;
            default:
                break;
        }

        switch (position) {
            case 'top':
            case 'left':
            case 'center':
                return this.createGroupAtLocation([0], undefined, options); // insert into first position
            case 'bottom':
            case 'right':
                return this.createGroupAtLocation(
                    [this.gridview.length],
                    undefined,
                    options
                ); // insert into last position
            default:
                throw new Error(`karapax: unsupported position ${position}`);
        }
    }

    override updateOptions(options: Partial<DockComponentOptions>): void {
        super.updateOptions(options);

        this._rootDropTargetService?.setOptions(options);

        const oldDisableDnd = this.options.disableDnd;
        const oldDndStrategy = this.options.dndStrategy;
        this._options = { ...this.options, ...options };
        const newDisableDnd = this.options.disableDnd;
        const newDndStrategy = this.options.dndStrategy;

        if (
            oldDisableDnd !== newDisableDnd ||
            oldDndStrategy !== newDndStrategy
        ) {
            this.updateDragAndDropState();
        }

        if ('suspended' in options) {
            this.setSuspended(!!options.suspended);
        }

        if ('history' in options) {
            this.history.configure(options.history);
        }

        if ('zones' in options) {
            for (const group of this.groups) {
                group.model.refreshZoneState();
            }
        }

        if ('theme' in options) {
            this.updateTheme();
        }

        if ('spacing' in options && !('theme' in options)) {
            this.updateSpacing();
        }

        if (
            'createRightHeaderActionComponent' in options ||
            'createLeftHeaderActionComponent' in options ||
            'createPrefixHeaderActionComponent' in options
        ) {
            this.headerActionsService?.refreshAll();
        }

        if ('tabGroupColors' in options || 'tabGroupAccent' in options) {
            this._tabGroupColorPalette.setEntries(
                this._options.tabGroupColors ?? DEFAULT_TAB_GROUP_COLORS
            );
            this._tabGroupColorPalette.enabled =
                this._options.tabGroupAccent !== 'off';
            for (const group of this.groups) {
                group.model.refreshTabGroupAccent();
            }
        }

        this._onDidOptionsChange.fire();

        // Options can change geometry, so the grid is laid out again at its
        // current size. Toggling `suspended` alone changes none, and a
        // suspended dock defers the pass until it resumes.
        const onlySuspended = Object.keys(options).every(
            (key) => key === 'suspended'
        );
        if (onlySuspended) {
            return;
        }
        if (this._suspended) {
            this._relayoutOnResume = true;
            return;
        }
        this._layoutFromShell(this.gridview.width, this.gridview.height);
    }

    /** Whether the dock is frozen. See {@link DockOptions.suspended}. */
    get suspended(): boolean {
        return this._suspended;
    }

    private setSuspended(suspended: boolean): void {
        if (this._suspended === suspended) {
            return;
        }
        this._suspended = suspended;

        if (suspended) {
            this._onDidSuspendedChange.fire(true);
            this._bufferOnDidLayoutChange.pause();
            this._shellManager?.setSuspended(
                true,
                !this._hostSized && !this._shellManager.hasMeasuredSize
            );
            return;
        }

        // Reconnect the observers. When the shell can be measured this lays
        // out once at its current size, which supersedes any layout() call
        // remembered while suspended. A shell that cannot be measured (hidden
        // or detached) gets the last remembered request instead.
        const widthBefore = this.gridview.width;
        const heightBefore = this.gridview.height;
        const measured = this._shellManager?.setSuspended(false) ?? false;
        const pending = this._pendingLayout;
        this._pendingLayout = undefined;
        if (!measured && pending) {
            this.layout(pending.width, pending.height);
        }
        if (this._relayoutOnResume) {
            this._relayoutOnResume = false;
            this._layoutFromShell(this.gridview.width, this.gridview.height);
        }

        // One coalesced onDidLayoutChange for everything held back, and for
        // a size that changed while nothing was watching it. (A plain
        // container resize does not fire the event on a live dock; a resume
        // does, so hosts can treat it as "geometry may have moved".)
        if (
            this.gridview.width !== widthBefore ||
            this.gridview.height !== heightBefore
        ) {
            this._bufferOnDidLayoutChange.fire();
        }
        this._bufferOnDidLayoutChange.resume();
        this._onDidSuspendedChange.fire(false);
        // One catch-up report for whatever moved while suspended.
        this._geometry.schedule();
    }

    override layout(
        width: number,
        height: number,
        forceResize?: boolean | undefined
    ): void {
        // A suspended dock defers layout() - except the first one at a real
        // size: there is no earlier layout to keep, and panels added before
        // it would split against the empty grid's 100x100 minimum.
        const sized = width > 0 && height > 0;
        const firstSize =
            sized &&
            !this._hostSized &&
            !this._shellManager?.hasMeasuredSize;
        if (this._suspended && !this._inShellLayout && !firstSize) {
            this._pendingLayout = { width, height };
            return;
        }

        if (this._shellManager && !this._inShellLayout) {
            this._shellManager.layout(width, height);
        } else {
            super.layout(width, height, forceResize);
        }
        if (sized && !this._inShellLayout) {
            this._hostSized = true;
        }
        // Undefined while the base constructor lays out the empty grid.
        this._geometry?.schedule();
    }

    private _layoutFromShell(width: number, height: number): void {
        this._inShellLayout = true;
        this.layout(width, height, true);
        this._inShellLayout = false;
    }

    protected override forceRelayout(): void {
        if (this._shellManager) {
            this._layoutFromShell(this.width, this.height);
        } else {
            super.forceRelayout();
        }
    }

    addEdgeGroup(
        position: EdgeGroupPosition,
        options: EdgeGroupOptions
    ): DockGroupPanelApi {
        const service = assertModule(
            this._edgeGroupService,
            'EdgeGroup',
            'api.addEdgeGroup'
        );
        if (!service) {
            throw new Error(`karapax: EdgeGroup module is not registered`);
        }
        if (service.has(position)) {
            throw new Error(
                `karapax: edge group already exists at position '${position}'`
            );
        }

        return this.mutation('add', () => {
            const group = this.createGroup({
                id: options.id,
                zone: options.zone,
            });
            group.model.location = { type: 'edge', position };
            group.model.headerPosition = position;

            // Collapse when the group becomes empty, and queue it for
            // removeWhenEmpty.
            const autoCollapseDisposable = group.model.onDidRemovePanel(() => {
                if (group.model.isEmpty) {
                    this.setEdgeGroupCollapsed(group, true);
                    this.didEmptyEdgeRail(position);
                }
            });

            service.add(position, group, autoCollapseDisposable);
            this._removedEdgeRails.delete(position);
            this._onDidAddGroup.fire(group);

            this._shellManager!.addEdgeView(
                position,
                options,
                group as IEdgeGroupHost
            );
            this._edgeAutoHide?.refresh();

            return group.api;
        });
    }

    getEdgeGroup(
        position: EdgeGroupPosition
    ): DockGroupPanelApi | undefined {
        return this._edgeGroupService?.get(position)?.api;
    }

    setEdgeGroupVisible(position: EdgeGroupPosition, visible: boolean): void {
        this._shellManager!.setEdgeGroupVisible(position, visible);
    }

    isEdgeGroupVisible(position: EdgeGroupPosition): boolean {
        return this._shellManager!.isEdgeGroupVisible(position);
    }

    removeEdgeGroup(position: EdgeGroupPosition): void {
        const service = assertModule(
            this._edgeGroupService,
            'EdgeGroup',
            'api.removeEdgeGroup'
        );
        if (!service) {
            return;
        }
        const group = service.get(position);
        if (!group) {
            throw new Error(
                `karapax: no edge group exists at position '${position}'`
            );
        }

        // One transaction — the per-panel removals below nest via the depth
        // counter, so consumers see a single edge-group removal.
        this.mutation('remove', () => {
            // Remove panels inside the group first
            for (const panel of [...group.panels]) {
                this.removePanel(panel, {
                    removeEmptyGroup: false,
                    skipDispose: false,
                });
            }
            this.detachEdgeRail(position, group);
        });
        // Removed on purpose: a drop on this edge should not bring it back.
        this._removedEdgeRails.delete(position);
    }

    private detachEdgeRail(
        position: EdgeGroupPosition,
        group: DockGroupPanel
    ): void {
        // Remove from the shell splitview
        this._shellManager!.removeEdgeView(position);

        // Clean up service-tracked state + group itself
        this._edgeGroupService!.remove(position);
        this._emptiedEdgeRails.delete(position);
        group.dispose();
        this._groups.delete(group.id);
        this._onDidRemoveGroup.fire(group);
        this._edgeAutoHide?.refresh();
        this._syncEdgeOverlays();
    }

    /** Whether the rail's zone policy guarantees it is never removed. */
    private isProtectedEdgeZone(zone: string | undefined): boolean {
        return this.isProtectedZone(zone);
    }

    // #region keyboard commands (W1-20)

    /**
     * Every group in command order, read from the model (no DOM walking):
     * the left rail, the top rail, the grid in tree order, the bottom rail,
     * the right rail. `shown` is false for a hidden rail or a grid view the
     * host hid; a view hidden only by maximizing counts as shown.
     */
    commandGroups(): { group: DockGroupPanel; shown: boolean }[] {
        const rail = (position: EdgeGroupPosition) => {
            const group = this._edgeGroupService?.get(position);
            return group
                ? [{ group, shown: this.isEdgeGroupVisible(position) }]
                : [];
        };
        const grid = this.gridview.leaves().map((leaf) => ({
            group: leaf.view as DockGroupPanel,
            shown: leaf.visible,
        }));
        return [
            ...rail('left'),
            ...rail('top'),
            ...grid,
            ...rail('bottom'),
            ...rail('right'),
        ];
    }

    /** The internal group of the rail on `position`. */
    edgeGroup(position: EdgeGroupPosition): DockGroupPanel | undefined {
        return this._edgeGroupService?.get(position);
    }

    edgePositionOf(group: DockGroupPanel): EdgeGroupPosition | undefined {
        return this._edgeGroupService?.findPositionOf(group);
    }

    /** The rail's slot element in the shell (kept on screen while collapsed). */
    edgeGroupElement(position: EdgeGroupPosition): HTMLElement | undefined {
        return this._shellManager?.getEdgeGroupElement(position);
    }

    /** Grow a docked rail by `delta` pixels against the grid. */
    resizeEdgeGroupBy(position: EdgeGroupPosition, delta: number): number {
        return this._shellManager?.resizeEdgeGroupBy(position, delta) ?? 0;
    }

    /**
     * The grid edge of `group` facing `side`: the groups on each side of it
     * and a way to move it. `undefined` when the group is on the grid's
     * outer edge on that side.
     */
    gridEdgeBeside(
        group: DockGroupPanel,
        side: Position
    ):
        | {
              grow: DockGroupPanel[];
              shrink: DockGroupPanel[];
              resize(delta: number): number;
          }
        | undefined {
        const location = this.gridview.locationOf(group);
        if (!location) {
            return undefined;
        }
        const edge = this.gridview.edgeBeside(location, side);
        if (!edge) {
            return undefined;
        }
        const { parent, index, neighbour } = edge;
        return {
            grow: this.gridview.viewsAt([...parent, index]) as DockGroupPanel[],
            shrink: this.gridview.viewsAt([
                ...parent,
                neighbour,
            ]) as DockGroupPanel[],
            resize: (delta) =>
                this.gridview.resizeChildPair(parent, index, neighbour, delta),
        };
    }

    // #endregion

    // #region zones and locks (W1-17)

    zonePolicy(zone: string | undefined): ZonePolicy | undefined {
        return zone === undefined ? undefined : this.options.zones?.[zone];
    }

    isProtectedZone(zone: string | undefined): boolean {
        return !!this.zonePolicy(zone)?.protected;
    }

    /** The lock in effect: own flags, then the zone's, then `false`. */
    getGroupLock(group: DockGroupPanel): GroupLock {
        return resolveGroupLock(
            group.model.ownLock,
            this.zonePolicy(group.model.zone)?.lock
        );
    }

    setGroupLock(group: DockGroupPanel, lock: Partial<GroupLock>): void {
        group.model.setOwnLock(lock);
        this._bufferOnDidLayoutChange.fire();
    }

    setGroupZone(group: DockGroupPanel, zone: string | undefined): void {
        zone = zone || undefined;
        if (group.model.zone === zone) {
            return;
        }
        group.model.zone = zone;
        const position = this._edgeGroupService?.findPositionOf(group);
        if (position) {
            this._shellManager!.setEdgeGroupZone(position, zone);
        }
        this._bufferOnDidLayoutChange.fire();
    }

    /** Add, replace or (with `undefined`) drop a zone's policy. */
    setZonePolicy(id: string, policy: ZonePolicy | undefined): void {
        const zones = { ...this.options.zones };
        if (policy) {
            zones[id] = policy;
        } else {
            delete zones[id];
        }
        this._options = { ...this._options, zones };
        this.refreshZoneState();
    }

    /**
     * Remove every group and rail in the zone, with their panels. The only
     * way a protected zone goes away.
     */
    removeZone(id: string): void {
        this.mutation('remove', () => {
            const removing = this._removingZone;
            this._removingZone = true;
            try {
                for (const group of [...this.groups]) {
                    if (group.model.zone !== id) {
                        continue;
                    }
                    const position =
                        this._edgeGroupService?.findPositionOf(group);
                    if (position) {
                        this.removeEdgeGroup(position);
                    } else if (this._groups.has(group.id)) {
                        this.doRemoveGroup(group);
                    }
                }
            } finally {
                this._removingZone = removing;
            }
        });
    }

    private refreshZoneState(): void {
        for (const group of this.groups) {
            group.model.refreshZoneState();
        }
    }

    /**
     * Pin every resize-locked group and rail at its current size. Returns
     * `false` (and pins nothing) when no group is resize-locked.
     */
    private freezeResizeLocked(): boolean {
        const locked = this.groups.filter((group) => this.isGroupSizeLocked(group));
        if (locked.length === 0) {
            return false;
        }
        const rails: EdgeGroupPosition[] = [];
        for (const group of locked) {
            const position = this._edgeGroupService?.findPositionOf(group);
            if (position) {
                rails.push(position);
            } else {
                group.setFrozenSize({ width: group.width, height: group.height });
            }
        }
        const gridFrozen = rails.length < locked.length;
        this._shellManager?.freezeSizes({
            rails,
            center: gridFrozen
                ? {
                      minimumWidth: this.gridview.minimumWidth,
                      maximumWidth: this.gridview.maximumWidth,
                      minimumHeight: this.gridview.minimumHeight,
                      maximumHeight: this.gridview.maximumHeight,
                  }
                : undefined,
        });
        return true;
    }

    private releaseResizeLocked(): void {
        for (const group of this.groups) {
            group.setFrozenSize(undefined);
        }
        this._shellManager?.freezeSizes(undefined);
    }

    /** Whether sashes must leave this group's size alone. */
    isGroupSizeLocked(group: DockGroupPanel): boolean {
        return this.getGroupLock(group).resize;
    }

    /**
     * The last group of a protected zone, which stays as an empty slot
     * instead of being disposed.
     */
    private isProtectedSlot(group: DockGroupPanel): boolean {
        const zone = group.model.zone;
        if (!this.isProtectedZone(zone)) {
            return false;
        }
        return !this.groups.some(
            (other) => other !== group && other.model.zone === zone
        );
    }

    toZonePanel(panel: IDockPanel): ZonePanel {
        return {
            id: panel.id,
            component: panel.view.contentComponent,
            title: panel.title,
            params: panel.params,
            panel,
        };
    }

    /** The panels a drag carries: one panel, a tab group or a whole group. */
    private draggedPanels(
        source: DockGroupPanel,
        data: PanelTransfer
    ): IDockPanel[] {
        if (data.panelId) {
            const panel = source.panels.find((p) => p.id === data.panelId);
            return panel ? [panel] : [];
        }
        if (data.tabGroupId) {
            const tabGroup = source.model
                .getTabGroups()
                .find((tg) => tg.id === data.tabGroupId);
            const ids = new Set(tabGroup?.panelIds ?? []);
            return source.panels.filter((p) => ids.has(p.id));
        }
        return [...source.panels];
    }

    /**
     * Zone rules for a drag from this dock landing in `targetZone`: a
     * protected zone's panels stay in it, `accepts` filters what comes in,
     * and a `move`-locked group can't be dragged.
     */
    private zoneRulesAllow(
        data: PanelTransfer,
        targetZone: string | undefined
    ): boolean {
        const source = this._groups.get(data.groupId)?.value;
        if (!source) {
            return true;
        }
        if (
            data.panelId === null &&
            !data.tabGroupId &&
            this.getGroupLock(source).move
        ) {
            return false;
        }
        const sourceZone = source.model.zone;
        if (sourceZone === targetZone) {
            return true;
        }
        if (this.isProtectedZone(sourceZone)) {
            return false;
        }
        const accepts = this.zonePolicy(targetZone)?.accepts;
        if (!accepts) {
            return true;
        }
        return this.draggedPanels(source, data).every((panel) =>
            accepts(this.toZonePanel(panel))
        );
    }

    /**
     * Whether the current drag may land on `group` at `position`. `kind`
     * `'content'` with a non-center position splits beside the group;
     * everything else stacks into it.
     */
    canDropOnGroup(
        group: DockGroupPanel,
        position: Position,
        kind: DockGroupDropLocation
    ): boolean {
        const data = getPanelData();
        const internal = !!data && data.viewId === this.id;
        const lock = this.getGroupLock(group);
        const stacking = kind !== 'content' || position === 'center';
        if (stacking) {
            const reorder = internal && data!.groupId === group.id;
            if (lock.stack && !reorder) {
                return false;
            }
        } else if (lock.split) {
            return false;
        }
        if (!internal) {
            // External drags are the host's call (onUnhandledDragOver).
            return true;
        }
        return this.zoneRulesAllow(data!, group.model.zone);
    }

    /** Whether the current drag may land on the dock's outer edge. */
    canDropAtRoot(): boolean {
        const data = getPanelData();
        if (!data || data.viewId !== this.id) {
            return true;
        }
        return this.zoneRulesAllow(data, undefined);
    }

    /**
     * Whether moving `panels` into (or beside) `group` keeps zone and lock
     * rules, as a user gesture would have to. Used to vet resolver results.
     */
    private placementAllowed(
        panels: ZonePanel[],
        sourceGroup: DockGroupPanel | undefined,
        target: DockGroupPanel,
        position: Position
    ): boolean {
        const lock = this.getGroupLock(target);
        if (position === 'center') {
            if (lock.stack && sourceGroup !== target) {
                return false;
            }
        } else if (lock.split) {
            return false;
        }
        const targetZone = target.model.zone;
        const sourceZone = sourceGroup?.model.zone;
        if (sourceGroup && sourceZone === targetZone) {
            return true;
        }
        if (sourceGroup && this.isProtectedZone(sourceZone)) {
            return false;
        }
        const accepts = this.zonePolicy(targetZone)?.accepts;
        return !accepts || panels.every((panel) => accepts(panel));
    }

    /**
     * Run the host's `placementResolver` and turn its answer into a
     * concrete target. Returns `'reject'`, a target, or `undefined` for
     * "use the proposed target".
     */
    private resolvePlacement(
        panel: ZonePanel,
        sourceGroup: DockGroupPanel | undefined,
        context: PlacementContext
    ):
        | 'reject'
        | { group: DockGroupPanel; position: Position; index?: number }
        | undefined {
        const resolver = this.options.placementResolver;
        if (!resolver) {
            return undefined;
        }
        const result = resolver(panel, context);
        if (result === undefined) {
            return undefined;
        }
        const fallback = (why: string) => {
            devWarn(
                `placementResolver result for panel '${panel.id}' ${why}; using the default target`
            );
            return undefined;
        };
        if (result === 'reject') {
            return context.source === 'drop'
                ? 'reject'
                : fallback("is 'reject', which only applies to drops");
        }
        let target:
            | { group: DockGroupPanel; position: Position; index?: number }
            | undefined;
        if ('zone' in result) {
            const groups = this.groups.filter(
                (g) => g.model.zone === result.zone
            );
            if (groups.length === 0) {
                return fallback(`names zone '${result.zone}', which has no groups`);
            }
            const active = this.activeGroup;
            const group =
                active && groups.includes(active) ? active : groups[0];
            const direction = result.direction ?? 'within';
            const position =
                direction === 'within'
                    ? 'center'
                    : (toTarget(direction) as Position);
            if (position !== 'center' && group.api.location.type === 'edge') {
                return fallback(
                    `splits beside rail '${group.id}', which can't be split`
                );
            }
            target = { group, position };
        } else if ('group' in result) {
            const group =
                typeof result.group === 'string'
                    ? this._groups.get(result.group)?.value
                    : result.group;
            if (!group || !this._groups.has(group.id)) {
                return fallback('names a group that is not in this dock');
            }
            target = { group, position: 'center', index: result.index };
        } else {
            return fallback('is not a recognised placement');
        }
        if (
            !this.placementAllowed(
                [panel],
                sourceGroup,
                target.group,
                target.position
            )
        ) {
            return fallback(
                `breaks the zone or lock rules of group '${target.group.id}'`
            );
        }
        return target;
    }

    /**
     * Before a restore: take out the slot of every protected zone the
     * snapshot doesn't mention, emptied, remembering its side and size.
     */
    private takeProtectedSlots(data: SerializedDock): ProtectedSlot[] {
        if (this._exactRestore || typeof data !== 'object' || data === null) {
            return [];
        }
        const mentioned = new Set<string>();
        const visit = (node: any): void => {
            if (!node || typeof node !== 'object') {
                return;
            }
            if (node.type === 'leaf') {
                if (typeof node.data?.zone === 'string') {
                    mentioned.add(node.data.zone);
                }
            } else if (Array.isArray(node.data)) {
                node.data.forEach(visit);
            }
        };
        visit(data.grid?.root);
        for (const entry of Object.values(data.edgeGroups ?? {})) {
            if (typeof entry?.zone === 'string') {
                mentioned.add(entry.zone);
            }
        }

        const slots: ProtectedSlot[] = [];
        const taken = new Set<string>();
        for (const group of this.groups) {
            const zone = group.model.zone;
            if (
                zone === undefined ||
                group.api.location.type !== 'grid' ||
                !this.isProtectedZone(zone) ||
                mentioned.has(zone) ||
                taken.has(zone) ||
                !this.gridview.element.contains(group.element)
            ) {
                continue;
            }
            taken.add(zone);

            const location = getGridLocation(group.element);
            const count = this.gridview.length;
            const first = count > 1 && location[0] <= (count - 1) / 2;
            const horizontal =
                this.gridview.orientation === Orientation.HORIZONTAL;
            const side: Position = horizontal
                ? first
                    ? 'left'
                    : 'right'
                : first
                  ? 'top'
                  : 'bottom';
            const size = horizontal ? group.width : group.height;

            for (const panel of [...group.panels]) {
                this.removePanel(panel, { removeEmptyGroup: false });
            }
            const entry = this._groups.get(group.id)!;
            this.movingLock(() =>
                super.doRemoveGroup(group, {
                    skipActive: true,
                    skipDispose: true,
                })
            );
            this._groups.delete(group.id);
            slots.push({ group, entry, side, size });
        }
        return slots;
    }

    /** After a restore: put the kept slots back on their side. */
    private putBackProtectedSlots(slots: ProtectedSlot[]): void {
        for (const slot of slots) {
            let group = slot.group;
            const reused = !this._groups.has(group.id);
            if (reused) {
                this._groups.set(group.id, slot.entry);
            } else {
                // The restored layout took the id: a fresh group with the
                // same zone and lock fills the slot.
                slot.entry.disposable.dispose();
                group.dispose();
                this._onDidRemoveGroup.fire(group);
                group = this.createGroup({
                    zone: slot.group.model.zone,
                    lock: slot.group.model.ownLock,
                });
            }

            this.gridview.normalize();
            const vertical = slot.side === 'top' || slot.side === 'bottom';
            const horizontalRoot =
                this.gridview.orientation === Orientation.HORIZONTAL;
            if (vertical === horizontalRoot) {
                this.gridview.insertOrthogonalSplitviewAtRoot();
            }
            const location =
                slot.side === 'top' || slot.side === 'left'
                    ? [0]
                    : [this.gridview.length];
            const add = () => this.doAddGroup(group, location, slot.size);
            if (reused) {
                this.movingLock(add);
            } else {
                add();
            }
            this.setGroupLocationToGrid(group);
        }
    }

    // #endregion

    /** Whether a rail with these options goes away once it is empty. */
    private removesWhenEmpty(options: {
        removeWhenEmpty?: boolean;
        zone?: string;
    }): boolean {
        return (
            options.removeWhenEmpty !== false &&
            !this.isProtectedEdgeZone(options.zone)
        );
    }

    private didEmptyEdgeRail(position: EdgeGroupPosition): void {
        this._emptiedEdgeRails.add(position);
        if (this._mutationDepth === 0) {
            // Emptied outside any transaction: settle it in one of its own.
            this.mutation('remove', () => undefined);
        }
    }

    /**
     * Runs as the outermost mutation finishes, still inside its transaction,
     * so the removals are reported with the transaction's reason.
     */
    private sweepEmptyEdgeRails(): void {
        const service = this._edgeGroupService;
        if (!service || !this._shellManager) {
            return;
        }
        const candidates = this._sweepAllEdgeRails
            ? EDGE_POSITIONS
            : [...this._emptiedEdgeRails];
        for (const position of candidates) {
            const group = service.get(position);
            const options = this._shellManager.captureEdgeGroupOptions(position);
            if (
                !group ||
                !options ||
                group.panels.length > 0 ||
                !this.removesWhenEmpty(options)
            ) {
                continue;
            }
            this._removedEdgeRails.set(position, { ...options, id: group.id });
            this.detachEdgeRail(position, group);
        }
    }

    /**
     * Bring back a rail removed for being empty, with the options it had.
     * Returns `undefined` when nothing was removed there or a rail exists.
     */
    private restoreRemovedEdgeRail(
        position: EdgeGroupPosition
    ): DockGroupPanel | undefined {
        const options = this._removedEdgeRails.get(position);
        if (
            !options ||
            !this._edgeGroupService ||
            this._edgeGroupService.has(position)
        ) {
            return undefined;
        }
        this.addEdgeGroup(position, {
            ...options,
            id: this._groups.has(options.id)
                ? this.getNextGroupId()
                : options.id,
        });
        return this._edgeGroupService.get(position);
    }

    /**
     * Collapse or expand an edge rail. An auto-hide rail with
     * `reveal: 'overlay'` expands above the grid instead of resizing it.
     */
    setEdgeGroupCollapsed(group: DockGroupPanel, collapsed: boolean): void {
        const position = this._edgeGroupService?.findPositionOf(group);
        if (!position) {
            return;
        }
        const shell = this._shellManager!;
        const overlay =
            !collapsed &&
            resolveEdgeGroupAutoHide(shell.getEdgeGroupAutoHide(position))
                ?.reveal === 'overlay';
        const wasCollapsed = shell.isEdgeGroupCollapsed(position);
        if (
            wasCollapsed === collapsed &&
            shell.isEdgeGroupOverlay(position) === overlay
        ) {
            // Skip the splitview resize on a no-op: with non-zero theme gap,
            // redundant resizeView calls accumulate rounding drift that
            // gradually shrinks the group.
            return;
        }
        shell.setEdgeGroupCollapsed(position, collapsed, overlay);
        this._syncEdgeOverlays();
        if (wasCollapsed !== collapsed) {
            group.api._onDidCollapsedChange.fire({ isCollapsed: collapsed });
        }
        this._edgeAutoHide?.didChangeCollapsed(position);
    }

    getEdgeGroupAutoHide(
        group: DockGroupPanel
    ): Required<EdgeGroupAutoHideOptions> | undefined {
        const position = this._edgeGroupService?.findPositionOf(group);
        return position
            ? resolveEdgeGroupAutoHide(
                  this._shellManager!.getEdgeGroupAutoHide(position)
              )
            : undefined;
    }

    /**
     * Turn auto-hide on, off, or change its settings. A rail that is open
     * stays open in the new mode: turning auto-hide off pins it in place, and
     * turning it on leaves it revealed until nothing holds it.
     */
    setEdgeGroupAutoHide(
        group: DockGroupPanel,
        autoHide: EdgeGroupAutoHide
    ): void {
        const position = this._edgeGroupService?.findPositionOf(group);
        if (!position) {
            return;
        }
        const shell = this._shellManager!;
        shell.setEdgeGroupAutoHide(position, autoHide);
        if (!shell.isEdgeGroupCollapsed(position)) {
            // Re-apply the open state: overlay and in-place differ.
            this.setEdgeGroupCollapsed(group, false);
        }
        this._edgeAutoHide?.refresh();
        // The setting is part of the serialized layout.
        this._bufferOnDidLayoutChange.fire();
    }

    /** A panel's content rectangle in viewport CSS pixels. */
    panelContentRect(panel: IDockPanel): DockRect {
        return toDockRect(
            panel.group.model.contentElement.getBoundingClientRect()
        );
    }

    /**
     * The panels on screen right now (each shown group's active panel),
     * optionally only those inside `within`.
     */
    visiblePanels(within?: Element): IDockPanel[] {
        const result: IDockPanel[] = [];
        for (const group of this.groups) {
            const panel = group.activePanel;
            if (!panel?.api.isVisible) {
                continue;
            }
            if (within && !within.contains(group.element)) {
                continue;
            }
            const { width, height } = this.panelContentRect(panel);
            if (width > 0 && height > 0) {
                result.push(panel);
            }
        }
        return result;
    }

    /**
     * Internal: rails currently revealed as overlays above the grid, with
     * their viewport rectangles.
     */
    get overlayEdgeGroups(): {
        position: EdgeGroupPosition;
        group: DockGroupPanel;
        rect: DOMRect;
    }[] {
        const result = [];
        for (const position of EDGE_POSITIONS) {
            const group = this._edgeGroupService?.get(position);
            if (group && this._shellManager?.isEdgeGroupOverlay(position)) {
                result.push({
                    position,
                    group,
                    rect: group.element.getBoundingClientRect(),
                });
            }
        }
        return result;
    }

    private _syncEdgeOverlays(): void {
        const key = EDGE_POSITIONS.filter((position) =>
            this._shellManager?.isEdgeGroupOverlay(position)
        ).join(',');
        if (key !== this._overlayEdgeKey) {
            this._overlayEdgeKey = key;
            this._onDidEdgeOverlayChange.fire();
            this._geometry.schedule();
        }
    }

    isEdgeGroupCollapsed(group: DockGroupPanel): boolean {
        const position = this._edgeGroupService?.findPositionOf(group);
        return position
            ? this._shellManager!.isEdgeGroupCollapsed(position)
            : false;
    }

    private updateDragAndDropState(): void {
        // Update draggable state for all tabs and void containers
        for (const group of this.groups) {
            group.model.updateDragAndDropState();
        }
    }

    focus(): void {
        this.activeGroup?.focus();
    }

    getGroupPanel(id: string): IDockPanel | undefined {
        return this.panels.find((panel) => panel.id === id);
    }

    setActivePanel(panel: IDockPanel): void {
        panel.group.model.openPanel(panel);
        this.doSetGroupAndPanelActive(panel.group);
    }

    /**
     * Activate the next group (or, with `includePanel`, the next tab until
     * the last, then the next group). Groups cycle like `commands.cycleGroup`:
     * visible non-empty groups, expanded rails included, in model order.
     * Rebuilt on the group model (P6): it no longer walks the DOM, so an
     * active edge rail no longer throws.
     */
    override moveToNext(options: MovementOptions = {}): void {
        this.moveToAdjacent(options, 1);
    }

    /** The reverse of {@link moveToNext}. */
    override moveToPrevious(options: MovementOptions = {}): void {
        this.moveToAdjacent(options, -1);
    }

    private moveToAdjacent(options: MovementOptions, step: 1 | -1): void {
        const group = options.group ?? this.activeGroup;
        if (!group) {
            return;
        }
        if (options.includePanel && group.activePanel) {
            const panels = group.panels;
            const edge = step === 1 ? panels[panels.length - 1] : panels[0];
            if (group.activePanel !== edge) {
                if (step === 1) {
                    group.model.moveToNext({ suppressRoll: true });
                } else {
                    group.model.moveToPrevious({ suppressRoll: true });
                }
                return;
            }
        }
        const next = this.commands.nextGroup(group, step);
        if (next && next !== group) {
            this.doSetGroupAndPanelActive(next);
        }
    }

    /**
     * Serialize the current state of the layout
     *
     * @returns A JSON respresentation of the layout
     */
    toJSON(): SerializedDock {
        const data = this.gridview.serialize();

        const panels = this.panels.reduce(
            (collection, panel) => {
                collection[panel.id] = panel.toJSON();
                return collection;
            },
            {} as { [key: string]: GroupviewPanelState }
        );

        const result: SerializedDock = {
            grid: data,
            panels,
            activeGroup: this.activeGroup?.id,
        };

        const edgeEntries = this._edgeGroupService?.entries() ?? [];
        if (this._edgeGroupService?.hasAny()) {
            const shellSerialized = this._shellManager!.toJSON();

            // Augment each entry with the serialized group state
            for (const [position, group] of edgeEntries) {
                const entry = shellSerialized[position];
                if (entry) {
                    entry.group = group.toJSON();
                }
            }

            result.edgeGroups = shellSerialized;
        }

        return result;
    }

    fromJSON(
        data: SerializedDock,
        options?: { reuseExistingPanels: boolean }
    ): void {
        // One 'load' transaction for the whole deserialization — the many
        // nested add/remove mutations join it via the depth counter.
        this.mutation('load', () => this._doFromJSON(data, options), {
            reason: 'restore',
            rollback: true,
        });
    }

    private _doFromJSON(
        data: SerializedDock,
        options?: {
            reuseExistingPanels: boolean;
            /** Removed-but-undisposed panels a rollback may put back. */
            parked?: Map<string, { panel: IDockPanel }>;
        }
    ): void {
        const existingPanels = new Map<string, IDockPanel>();

        if (!this._exactRestore) {
            // The restored layout keeps no empty rail that removes itself
            // when empty, including ones the host added beforehand. A
            // rollback puts back exactly what was there, so it skips this.
            this._sweepAllEdgeRails = true;
        }

        let tempGroup: DockGroupPanel | undefined;

        if (options?.reuseExistingPanels) {
            /**
             * What are we doing here?
             *
             * 1. Create a temporary group to hold any panels that currently exist and that also exist in the new layout
             * 2. Remove that temporary group from the group mapping so that it doesn't get cleared when we clear the layout
             */

            tempGroup = this.createGroup();
            this._groups.delete(tempGroup.api.id);

            const newPanels = Object.keys(data.panels);

            for (const panel of this.panels) {
                if (newPanels.includes(panel.api.id)) {
                    existingPanels.set(panel.api.id, panel);
                }
            }

            const livePanels = Array.from(existingPanels.values());

            for (const [id, { panel }] of options.parked ?? []) {
                if (newPanels.includes(id) && !existingPanels.has(id)) {
                    existingPanels.set(id, panel);
                }
            }

            this.movingLock(() => {
                livePanels.forEach((panel) => {
                    this.moveGroupOrPanel({
                        from: {
                            groupId: panel.api.group.api.id,
                            panelId: panel.api.id,
                        },
                        to: {
                            group: tempGroup!,
                            position: 'center',
                        },
                        keepEmptyGroups: true,
                    });
                });
            });
        }

        const keptSlots = this.takeProtectedSlots(data);

        this._restoring = true;
        try {
            this.clear();
        } finally {
            this._restoring = false;
        }

        if (typeof data !== 'object' || data === null) {
            throw new Error(
                'karapax: serialized layout must be a non-null object'
            );
        }

        const { grid, panels, activeGroup } = data;

        if (grid.root.type !== 'branch' || !Array.isArray(grid.root.data)) {
            throw new Error('karapax: root must be of type branch');
        }

        try {
            // take note of the existing dimensions
            const width = this.width;
            const height = this.height;

            const createGroupFromSerializedState = (
                data: GroupPanelViewState
            ) => {
                const {
                    id,
                    locked,
                    hideHeader,
                    headerPosition,
                    views,
                    activeView,
                } = data;

                if (typeof id !== 'string') {
                    throw new TypeError(
                        'karapax: group id must be of type string'
                    );
                }

                const group = this.createGroup({
                    id,
                    lock: data.lock ?? lockFromLegacy(locked),
                    zone: data.zone,
                    hideHeader: !!hideHeader,
                    headerPosition,
                });
                this._onDidAddGroup.fire(group);

                const createdPanels: IDockPanel[] = [];

                for (const child of views) {
                    /**
                     * Run the deserializer step seperately since this may fail to due corrupted external state.
                     * In running this section first we avoid firing lots of 'add' events in the event of a failure
                     * due to a corruption of input data.
                     */

                    const existingPanel = existingPanels.get(child);

                    if (tempGroup && existingPanel) {
                        if (tempGroup.model.containsPanel(existingPanel)) {
                            this.movingLock(() => {
                                tempGroup!.model.removePanel(existingPanel);
                            });
                        }

                        createdPanels.push(existingPanel);
                        existingPanel.updateFromStateModel(panels[child]);
                    } else {
                        this.releaseParked(child);
                        const panel = this._deserializer.fromJSON(
                            panels[child],
                            group
                        );
                        createdPanels.push(panel);
                    }
                }

                for (let i = 0; i < views.length; i++) {
                    const panel = createdPanels[i];

                    const isActive =
                        typeof activeView === 'string' &&
                        activeView === panel.id;

                    const hasExisting = existingPanels.has(panel.api.id);

                    if (hasExisting) {
                        this.movingLock(() => {
                            group.model.openPanel(panel, {
                                skipSetActive: !isActive,
                                skipSetGroupActive: true,
                            });
                        });
                    } else {
                        group.model.openPanel(panel, {
                            skipSetActive: !isActive,
                            skipSetGroupActive: true,
                        });
                    }
                }

                // Restore tab groups before activating a fallback panel so
                // that collapsed groups can clear the active panel correctly.
                if (data.tabGroups && data.tabGroups.length > 0) {
                    group.model.restoreTabGroups(data.tabGroups);
                }

                if (!group.activePanel && group.panels.length > 0) {
                    group.model.openPanel(
                        group.panels[group.panels.length - 1],
                        {
                            skipSetGroupActive: true,
                        }
                    );
                }

                return group;
            };

            this.gridview.deserialize(grid, {
                fromJSON: (node: ISerializedLeafNode<GroupPanelViewState>) => {
                    return createGroupFromSerializedState(node.data);
                },
            });

            this._layoutFromShell(width, height);

            this.putBackProtectedSlots(keptSlots);

            if (data.edgeGroups) {
                this.deserializeEdgeGroups(
                    data.edgeGroups,
                    panels,
                    existingPanels,
                    tempGroup
                );
            }

            if (typeof activeGroup === 'string') {
                const panel = this.getPanel(activeGroup);
                if (panel) {
                    this.doSetGroupAndPanelActive(panel);
                }
            }

        } catch (err) {
            console.error(
                'karapax: failed to deserialize layout. Reverting changes',
                err
            );

            for (const slot of keptSlots) {
                if (!this._groups.has(slot.group.id)) {
                    slot.entry.disposable.dispose();
                    slot.group.dispose();
                }
            }

            /**
             * Takes all the successfully created groups and remove all of their panels.
             */
            for (const group of this.groups) {
                for (const panel of group.panels) {
                    this.removePanel(panel, {
                        removeEmptyGroup: false,
                        skipDispose: false,
                    });
                }
            }

            /**
             * To remove a group we cannot call this.removeGroup(...) since this makes assumptions about
             * the underlying HTMLElement existing in the Gridview.
             */
            for (const group of this.groups) {
                group.dispose();
                this._groups.delete(group.id);
                this._onDidRemoveGroup.fire(group);
            }

            // fires clean-up events and clears the underlying HTML gridview.
            this._restoring = true;
            try {
                this.clear();
            } finally {
                this._restoring = false;
            }

            /**
             * even though we have cleaned-up we still want to inform the caller of their error
             * and we'll do this through re-throwing the original error since afterall you would
             * expect trying to load a corrupted layout to result in an error and not silently fail...
             */
            throw err;
        }

        if (tempGroup && tempGroup.panels.length === 0) {
            // The parking group has handed every panel back.
            tempGroup.dispose();
        }

        // Force position updates for always visible panels after DOM layout is complete
        this.debouncedUpdateAllPositions();

        if (!this._exactRestore) {
            this._onDidLayoutFromJSON.fire();
            this.passthrough((reason) =>
                this._onDidLayoutFromJSONCommitted.fire({ reason })
            );
        }
    }

    private deserializeEdgeGroups(
        edgeGroups: SerializedEdgeGroups,
        panels: Record<string, GroupviewPanelState>,
        existingPanels: Map<string, IDockPanel> = new Map(),
        tempGroup?: DockGroupPanel
    ): void {
        const edgeService = assertModule(
            this._edgeGroupService,
            'EdgeGroup',
            'fromJSON edge restoration'
        );
        if (!edgeService) {
            return;
        }

        // Protected-zone rails keep their zone through a restore that does
        // not mention it.
        const protectedZones = new Map<EdgeGroupPosition, string>();
        for (const [position] of edgeService.entries()) {
            const zone = this._shellManager!.getEdgeGroupOptions(position)?.zone;
            if (zone !== undefined && this.isProtectedEdgeZone(zone)) {
                protectedZones.set(position, zone);
            }
        }

        // Create the rails the snapshot has and the dock doesn't (e.g. when
        // fromJSON is called before the host called addEdgeGroup). A rail
        // that is empty in the snapshot and would remove itself when empty
        // is skipped, except by a rollback, which restores exactly.
        for (const _position of EDGE_POSITIONS) {
            const fixedData = edgeGroups[_position];
            if (!fixedData || edgeService.has(_position)) {
                continue;
            }
            const groupState = fixedData.group as
                | GroupPanelViewState
                | undefined;
            const hasPanels = (groupState?.views ?? []).some(
                (panelId) => !!panels[panelId]
            );
            if (
                !hasPanels &&
                !this._exactRestore &&
                this.removesWhenEmpty(fixedData)
            ) {
                continue;
            }
            const id = groupState?.id ?? `${_position}-group`;
            this.addEdgeGroup(_position, {
                // Settings the snapshot does not carry (min/max size,
                // collapsed size) come from the rail last seen there.
                ...this._removedEdgeRails.get(_position),
                id,
                initialSize: fixedData.size,
                autoHide: fixedData.autoHide,
                removeWhenEmpty: fixedData.removeWhenEmpty,
                zone: fixedData.zone,
            });
        }

        // Restore panel contents of edge groups
        for (const [position, edgeGroup] of edgeService.entries()) {
            const edgeData = edgeGroups[position];
            const groupState = edgeData?.group as
                | GroupPanelViewState
                | undefined;
            if (groupState) {
                const { views, activeView } = groupState;
                const lock = normalizeLock(
                    groupState.lock ?? lockFromLegacy(groupState.locked)
                );
                edgeGroup.model.setOwnLock({
                    split: lock.split,
                    stack: lock.stack,
                    resize: lock.resize,
                    move: lock.move,
                });
                const createdPanels: IDockPanel[] = [];

                const reused = new Set<IDockPanel>();

                for (const panelId of views) {
                    if (!panels[panelId]) {
                        continue;
                    }
                    const existingPanel = existingPanels.get(panelId);
                    if (existingPanel) {
                        if (tempGroup?.model.containsPanel(existingPanel)) {
                            this.movingLock(() => {
                                tempGroup.model.removePanel(existingPanel);
                            });
                        }
                        existingPanel.updateFromStateModel(panels[panelId]);
                        reused.add(existingPanel);
                        createdPanels.push(existingPanel);
                    } else {
                        this.releaseParked(panelId);
                        const panel = this._deserializer.fromJSON(
                            panels[panelId],
                            edgeGroup
                        );
                        createdPanels.push(panel);
                    }
                }

                for (const panel of createdPanels) {
                    const isActive = activeView === panel.id;
                    const open = () =>
                        edgeGroup.model.openPanel(panel, {
                            skipSetActive: !isActive,
                            skipSetGroupActive: true,
                        });
                    if (reused.has(panel)) {
                        this.movingLock(open);
                    } else {
                        open();
                    }
                }

                // Restore tab groups before activating a fallback panel
                if (groupState.tabGroups && groupState.tabGroups.length > 0) {
                    edgeGroup.model.restoreTabGroups(groupState.tabGroups);
                }

                if (!edgeGroup.activePanel && edgeGroup.panels.length > 0) {
                    edgeGroup.model.openPanel(
                        edgeGroup.panels[edgeGroup.panels.length - 1],
                        { skipSetGroupActive: true }
                    );
                }
            }
        }

        this._shellManager!.fromJSON(edgeGroups);
        for (const [position, zone] of protectedZones) {
            if (edgeGroups[position] && edgeGroups[position].zone === undefined) {
                this._shellManager!.setEdgeGroupZone(position, zone);
            }
        }
        // The shell's record is the rail's zone; mirror it on the group.
        for (const [position, group] of edgeService.entries()) {
            group.model.zone =
                this._shellManager!.getEdgeGroupOptions(position)?.zone;
        }
        this._edgeAutoHide?.refresh();
        this._syncEdgeOverlays();
    }

    clear(options?: DockClearOptions): void {
        this.mutation('clear', () => this._doClear(options), {
            reason: 'clear',
            rollback: true,
        });
    }

    private _doClear(options?: DockClearOptions): void {
        const groups = Array.from(this._groups.values()).map((_) => _.value);

        const hasActiveGroup = !!this.activeGroup;

        for (const group of groups) {
            if (
                options?.keepPinned &&
                group.panels.some((panel) => panel.pinned)
            ) {
                // The group stays for its pinned tabs; the rest leave.
                for (const panel of group.panels.filter((p) => !p.pinned)) {
                    this.removePanel(panel, { removeEmptyGroup: false });
                }
                continue;
            }
            if (this._edgeGroupService?.includes(group)) {
                // Edge groups are structural - only clear their panels, not the group itself
                const panels = [...group.panels];
                for (const panel of panels) {
                    this.removePanel(panel, { removeEmptyGroup: false });
                }
                continue;
            }
            // remove the group will automatically remove the panels
            this.removeGroup(group, { skipActive: true });
        }

        const activeKept =
            !!this.activeGroup &&
            this._groups.has(this.activeGroup.id) &&
            this.activeGroup.panels.length > 0;
        if (hasActiveGroup && !activeKept) {
            this.doSetGroupAndPanelActive(undefined);
        }

        // Protected slots stay in the grid, emptied.
        const keptInGrid = this.groups.some(
            (group) => group.api.location.type === 'grid'
        );
        if (!keptInGrid) {
            this.gridview.clear();
        }
    }

    closeAllGroups(): void {
        // One transaction — the per-panel removals inside nest via the depth
        // counter, so consumers (undo, announcements) see a single mutation.
        this.mutation('remove', () => {
            for (const entry of this._groups.entries()) {
                const [_, group] = entry;

                group.value.model.closeAllPanels();
            }
        });
    }

    addPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): DockPanel {
        return this.mutation('add', () => this._doAddPanel(options));
    }

    private _doAddPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): DockPanel {
        if (this.panels.some((_) => _.id === options.id)) {
            throw new Error(
                `karapax: panel with id ${options.id} already exists`
            );
        }

        this.releaseParked(options.id);

        let referenceGroup: DockGroupPanel | undefined;

        const initial = {
            width: options.initialWidth,
            height: options.initialHeight,
        };

        let index: number | undefined;
        let resolvedTarget: Position | undefined;

        if (options.position) {
            if (isPanelOptionsWithPanel(options.position)) {
                const referencePanel =
                    typeof options.position.referencePanel === 'string'
                        ? this.getGroupPanel(options.position.referencePanel)
                        : options.position.referencePanel;
                index = options.position.index;

                if (!referencePanel) {
                    const referenceId =
                        typeof options.position.referencePanel === 'string'
                            ? options.position.referencePanel
                            : options.position.referencePanel?.id;
                    throw new Error(
                        `karapax: referencePanel '${referenceId}' does not exist`
                    );
                }

                referenceGroup = this.findGroup(referencePanel);
            } else if (isPanelOptionsWithGroup(options.position)) {
                referenceGroup =
                    typeof options.position.referenceGroup === 'string'
                        ? this._groups.get(options.position.referenceGroup)
                              ?.value
                        : options.position.referenceGroup;
                index = options.position.index;

                if (!referenceGroup) {
                    const referenceId =
                        typeof options.position.referenceGroup === 'string'
                            ? options.position.referenceGroup
                            : options.position.referenceGroup?.id;
                    throw new Error(
                        `karapax: referenceGroup '${referenceId}' does not exist`
                    );
                }
            } else {
                const group = this.orthogonalize(
                    directionToPosition(<Direction>options.position.direction)
                );

                const panel = this.createPanel(options, group);
                group.model.openPanel(panel, {
                    skipSetActive: options.inactive,
                    skipSetGroupActive: options.inactive,
                    index,
                });

                if (!options.inactive) {
                    this.doSetGroupAndPanelActive(group);
                }

                group.api.setSize({
                    height: initial?.height,
                    width: initial?.width,
                });

                return panel;
            }
        } else {
            referenceGroup = this.activeGroup;
            const placed = this.resolvePlacement(
                {
                    id: options.id,
                    component: options.component,
                    title: options.title,
                    params: options.params,
                },
                undefined,
                {
                    source: 'addPanel',
                    reason: this.currentReason(),
                    proposed: { group: referenceGroup, position: 'center' },
                }
            );
            if (placed && placed !== 'reject') {
                referenceGroup = placed.group;
                index = placed.index;
                resolvedTarget = placed.position;
            }
        }

        let panel: DockPanel;

        if (referenceGroup) {
            const target =
                resolvedTarget ??
                toTarget(<Direction>options.position?.direction || 'within');

            if (
                referenceGroup.api.location.type === 'edge' ||
                target === 'center'
            ) {
                panel = this.createPanel(options, referenceGroup);
                referenceGroup.model.openPanel(panel, {
                    skipSetActive: options.inactive,
                    skipSetGroupActive: options.inactive,
                    index,
                });

                referenceGroup.api.setSize({
                    width: initial?.width,
                    height: initial?.height,
                });

                if (!options.inactive) {
                    this.doSetGroupAndPanelActive(referenceGroup);
                }
            } else {
                const location = getGridLocation(referenceGroup.element);
                const relativeLocation = getRelativeLocation(
                    this.gridview.orientation,
                    location,
                    target
                );
                // A group split off a zoned group joins its zone.
                const group = this.createGroupAtLocation(
                    relativeLocation,
                    this.orientationAtLocation(relativeLocation) ===
                        Orientation.VERTICAL
                        ? initial?.height
                        : initial?.width,
                    { zone: referenceGroup.model.zone }
                );
                panel = this.createPanel(options, group);
                group.model.openPanel(panel, {
                    skipSetActive: options.inactive,
                    skipSetGroupActive: options.inactive,
                    index,
                });

                if (!options.inactive) {
                    this.doSetGroupAndPanelActive(group);
                }
            }
        } else {
            const group = this.createGroupAtLocation(
                [0],
                this.gridview.orientation === Orientation.VERTICAL
                    ? initial?.height
                    : initial?.width
            );
            panel = this.createPanel(options, group);
            group.model.openPanel(panel, {
                skipSetActive: options.inactive,
                skipSetGroupActive: options.inactive,
                index,
            });

            if (!options.inactive) {
                this.doSetGroupAndPanelActive(group);
            }
        }

        return panel;
    }

    removePanel(
        panel: IDockPanel,
        options?: {
            removeEmptyGroup?: boolean;
            skipDispose?: boolean;
            skipSetActiveGroup?: boolean;
        }
    ): void {
        this.mutation('remove', () =>
            this._doRemovePanel(panel, {
                removeEmptyGroup: options?.removeEmptyGroup ?? true,
                skipDispose: options?.skipDispose,
                skipSetActiveGroup: options?.skipSetActiveGroup,
            })
        );
    }

    private _doRemovePanel(
        panel: IDockPanel,
        options: {
            removeEmptyGroup: boolean;
            skipDispose?: boolean;
            skipSetActiveGroup?: boolean;
        }
    ): void {
        const group = panel.group;

        if (!group) {
            throw new Error(
                `karapax: cannot remove panel ${panel.id}. it's missing a group.`
            );
        }

        group.model.removePanel(panel, {
            skipSetActiveGroup: options.skipSetActiveGroup,
        });

        if (!options.skipDispose) {
            const renderContainer = panel.group.model.renderContainer;
            if (this._parkedPanels && !this._rollingBack) {
                // Kept alive until the transaction commits, so a rollback
                // can put the very same panel back.
                this._parkedPanels.set(panel.id, { panel, renderContainer });
            } else {
                renderContainer.detatch(panel);
                panel.dispose();
            }
        }

        if (group.size === 0 && options.removeEmptyGroup) {
            this.removeGroup(group, { skipActive: options.skipSetActiveGroup });
        }
    }

    addGroup(options?: AddGroupOptions): DockGroupPanel {
        return this.mutation('add', () => this._doAddGroup(options));
    }

    private _doAddGroup(options?: AddGroupOptions): DockGroupPanel {
        if (options) {
            let referenceGroup: DockGroupPanel | undefined;

            if (isGroupOptionsWithPanel(options)) {
                const referencePanel =
                    typeof options.referencePanel === 'string'
                        ? this.panels.find(
                              (panel) => panel.id === options.referencePanel
                          )
                        : options.referencePanel;

                const referencePanelId =
                    typeof options.referencePanel === 'string'
                        ? options.referencePanel
                        : options.referencePanel?.id;

                if (!referencePanel) {
                    throw new Error(
                        `karapax: reference panel ${referencePanelId} does not exist`
                    );
                }

                referenceGroup = this.findGroup(referencePanel);

                if (!referenceGroup) {
                    throw new Error(
                        `karapax: reference group for reference panel ${referencePanelId} does not exist`
                    );
                }
            } else if (isGroupOptionsWithGroup(options)) {
                referenceGroup =
                    typeof options.referenceGroup === 'string'
                        ? this._groups.get(options.referenceGroup)?.value
                        : options.referenceGroup;

                if (!referenceGroup) {
                    const referenceId =
                        typeof options.referenceGroup === 'string'
                            ? options.referenceGroup
                            : options.referenceGroup?.id;
                    throw new Error(
                        `karapax: reference group ${referenceId} does not exist`
                    );
                }
            } else {
                const group = this.orthogonalize(
                    directionToPosition(<Direction>options.direction),
                    options
                );
                if (!options.skipSetActive) {
                    this.doSetGroupAndPanelActive(group);
                }
                return group;
            }

            const target = toTarget(<Direction>options.direction || 'within');

            const location = getGridLocation(referenceGroup.element);
            const relativeLocation = getRelativeLocation(
                this.gridview.orientation,
                location,
                target
            );

            const group = this.createGroup({
                ...options,
                zone:
                    'zone' in options
                        ? options.zone
                        : referenceGroup.model.zone,
            });
            const size =
                this.getLocationOrientation(relativeLocation) ===
                Orientation.VERTICAL
                    ? options.initialHeight
                    : options.initialWidth;
            this.doAddGroup(group, relativeLocation, size);
            if (!options.skipSetActive) {
                this.doSetGroupAndPanelActive(group);
            }
            return group;
        } else {
            const group = this.createGroup(options);

            this.doAddGroup(group);
            this.doSetGroupAndPanelActive(group);
            return group;
        }
    }

    private getLocationOrientation(location: number[]) {
        return location.length % 2 == 0 &&
            this.gridview.orientation === Orientation.HORIZONTAL
            ? Orientation.HORIZONTAL
            : Orientation.VERTICAL;
    }

    override removeGroup(
        group: DockGroupPanel,
        options?:
            | {
                  skipActive?: boolean;
                  skipDispose?: boolean;
              }
            | undefined
    ): void {
        this.mutation('remove', () => this.doRemoveGroup(group, options));
    }

    /**
     * Dispose a group and forget it: remove it from `_groups` and fire the
     * removed event.
     */
    private disposeGroupRecord(group: DockGroupPanel): void {
        group.dispose();
        this._groups.delete(group.id);
        this._onDidRemoveGroup.fire(group);
    }

    /**
     * When `removed` was the active group, fall the active selection back to
     * the first remaining group (or clear it when none remain).
     */
    private activateFallbackGroupIfRemoved(
        removed: DockGroupPanel,
        skipActive?: boolean
    ): void {
        if (!skipActive && this._activeGroup === removed) {
            const groups = Array.from(this._groups.values());
            this.doSetGroupAndPanelActive(
                groups.length > 0 ? groups[0].value : undefined
            );
        }
    }

    protected override doRemoveGroup(
        group: DockGroupPanel,
        options?:
            | {
                  skipActive?: boolean;
                  skipDispose?: boolean;
              }
            | undefined
    ): DockGroupPanel {
        // Edge groups are permanent structural elements - never remove them from the layout
        if (this._edgeGroupService?.includes(group)) {
            return group;
        }

        // The last group of a protected zone stays as an empty slot; only
        // removeZone() takes it away. A restore handles slots itself.
        if (
            !options?.skipDispose &&
            !this._removingZone &&
            !this._restoring &&
            this.isProtectedSlot(group)
        ) {
            for (const panel of [...group.panels]) {
                this.removePanel(panel, { removeEmptyGroup: false });
            }
            return group;
        }

        const panels = [...group.panels]; // reassign since group panels will mutate

        if (!options?.skipDispose) {
            for (const panel of panels) {
                this.removePanel(panel, {
                    removeEmptyGroup: false,
                    skipDispose: options?.skipDispose ?? false,
                });
            }
        }

        const activePanel = this.activePanel;

        // A `grid`-location group whose element isn't actually in the gridview
        // is an orphan. `gridview.remove()` would throw "Invalid grid element",
        // so dispose it directly.
        if (!this.gridview.element.contains(group.element)) {
            if (!options?.skipDispose) {
                const item = this._groups.get(group.id);
                item?.disposable.dispose();
                this.disposeGroupRecord(group);
            }

            this.activateFallbackGroupIfRemoved(group, options?.skipActive);

            return group;
        }

        const re = super.doRemoveGroup(group, options);

        if (!options?.skipActive) {
            if (this.activePanel !== activePanel) {
                this.fireActivePanelChange(this.activePanel);
            }
        }

        return re;
    }

    /** Point a group back at the main grid's render and drop containers. */
    private setGroupLocationToGrid(group: DockGroupPanel): void {
        if (group.model.renderContainer !== this.overlayRenderContainer) {
            group.model.renderContainer = this.overlayRenderContainer;
        }
        group.model.dropTargetContainer = this.rootDropTargetContainer;
        group.model.location = { type: 'grid' };
    }

    private _moving = false;
    private _updatePositionsFrameId: number | undefined;

    private debouncedUpdateAllPositions(): void {
        if (this._updatePositionsFrameId !== undefined) {
            cancelAnimationFrame(this._updatePositionsFrameId);
        }
        this._updatePositionsFrameId = requestAnimationFrame(() => {
            this._updatePositionsFrameId = undefined;

            this.overlayRenderContainer.updateAllPositions();

        });
    }

    movingLock<T>(func: () => T): T {
        const isMoving = this._moving;

        try {
            this._moving = true;
            return func();
        } finally {
            this._moving = isMoving;
        }
    }

    /**
     * Bracket a structural mutation with `onWillMutateLayout` /
     * `onDidMutateLayout`. Re-entrant: nested calls (a compound operation such
     * as a drag that relocates a panel) join the outermost transaction, so the
     * events fire exactly once around the whole operation. `kind` reflects the
     * outermost mutation.
     */
    mutation<T>(
        kind: DockLayoutMutationKind,
        func: () => T,
        options?: { reason?: LayoutChangeReason; rollback?: boolean }
    ): T {
        const outer = this._mutationDepth === 0;
        const origin = this._origin;
        const joined = this.transactions.current;
        const reason = joined?.reason ?? options?.reason ?? origin;
        if (outer) {
            this._onWillMutateLayout.fire({ kind, origin, reason });
        }

        // A listener above may have run (and finished) a transaction of its
        // own, but cannot have left one open.
        const tx = joined ? undefined : this.transactions.begin(reason);
        const snapshot =
            tx && options?.rollback ? this.captureRollback() : undefined;
        if (tx) {
            this.history.willBegin(reason, snapshot?.layout);
        }

        this._mutationDepth++;
        let failed = false;
        try {
            const result = func();
            if (kind === 'batch' && isThenable(result)) {
                throw new TypeError(
                    'karapax: the batch() callback must be synchronous; do async work before calling batch()'
                );
            }
            if (outer) {
                this.sweepEmptyEdgeRails();
            }
            return result;
        } catch (err) {
            failed = true;
            if (tx && snapshot) {
                this.rollback(snapshot);
            }
            throw err;
        } finally {
            if (outer) {
                this._emptiedEdgeRails.clear();
                this._sweepAllEdgeRails = false;
            }
            this._mutationDepth--;
            const rolledBack = failed && snapshot !== undefined;
            if (outer) {
                this._onDidMutateLayout.fire({ kind, origin, reason });
                if (!rolledBack) {
                    this.passthrough((r) =>
                        this._onDidMutateLayoutCommitted.fire({
                            kind,
                            origin,
                            reason: r,
                        })
                    );
                }
            }
            if (tx) {
                this.finishTransaction(tx, snapshot, rolledBack);
            }
        }
    }

    /**
     * Run `fn` as one transaction. Mutations inside apply to the layout
     * straight away, so reads inside `fn` see the in-progress state, but no
     * event reaches a {@link DockApi} listener until `fn` returns. Then only
     * the net changes are reported, each tagged with `options.reason`.
     *
     * `fn` must be synchronous. A batch started inside another batch joins it
     * and takes its reason. If `fn` throws, the layout is put back as it was,
     * nothing is emitted and the error is rethrown.
     */
    batch<T>(fn: () => T, options?: BatchOptions): T {
        return this.mutation('batch', fn, {
            reason: options?.reason,
            rollback: true,
        });
    }

    /**
     * A new panel is about to take `id`. If a removed panel with that id is
     * still parked, let it go now: the overlay container tracks panels by id.
     */
    private releaseParked(id: string): void {
        const entry = this._parkedPanels?.get(id);
        if (!entry) {
            return;
        }
        this._parkedPanels!.delete(id);
        entry.renderContainer.detatch(entry.panel);
        entry.panel.dispose();
    }

    private captureRollback(): RollbackSnapshot {
        const layout = this.toJSON();
        this._parkedPanels = new Map();
        return {
            layout,
            text: JSON.stringify(layout),
            groupOrder: Array.from(this._groups.keys()),
        };
    }

    private isLayoutUnchanged(snapshot: RollbackSnapshot): boolean {
        return JSON.stringify(this.toJSON()) === snapshot.text;
    }

    /** Put the layout back to `snapshot`, reusing every surviving panel. */
    private rollback(snapshot: RollbackSnapshot): void {
        const parked = this._parkedPanels;
        if ((!parked || parked.size === 0) && this.isLayoutUnchanged(snapshot)) {
            return;
        }
        this._rollingBack = true;
        this._exactRestore = true;
        try {
            this._doFromJSON(snapshot.layout, {
                reuseExistingPanels: true,
                parked,
            });
            // The restore registers groups in grid order; put them back in
            // the order they had, so `toJSON()` is identical, key for key.
            for (const id of snapshot.groupOrder) {
                const entry = this._groups.get(id);
                if (entry) {
                    this._groups.delete(id);
                    this._groups.set(id, entry);
                }
            }
        } catch (err) {
            console.error('karapax: failed to roll back the layout', err);
        } finally {
            this._rollingBack = false;
            this._exactRestore = false;
        }
    }

    /**
     * Apply an undo or redo target (W1-19) with the reconciling restore, as
     * one transaction: panels that still exist are reused, not rebuilt.
     */
    private applyHistoryLayout(
        layout: SerializedDock,
        reason: 'undo' | 'redo'
    ): void {
        this.mutation(
            'load',
            () => {
                this._exactRestore = true;
                try {
                    this._doFromJSON(layout, { reuseExistingPanels: true });
                } finally {
                    this._exactRestore = false;
                }
                // Rails the layout keeps empty stay: the restore emptied them
                // on the way, which must not count as their last panel leaving.
                this._emptiedEdgeRails.clear();
            },
            { reason, rollback: true }
        );
    }

    private finishTransaction(
        tx: OpenTransaction,
        snapshot: RollbackSnapshot | undefined,
        rolledBack: boolean
    ): void {
        const parked = this._parkedPanels;
        if (snapshot) {
            this._parkedPanels = undefined;
        }
        if (snapshot && parked && parked.size > 0) {
            // Dispose what the transaction removed, unless a rollback put it
            // back. Runs after the events, so `onDidRemovePanel` listeners
            // still see a live panel.
            tx.finalizers.push(() => {
                for (const { panel, renderContainer } of parked.values()) {
                    if (this.getGroupPanel(panel.id) === panel) {
                        continue;
                    }
                    renderContainer.detatch(panel);
                    panel.dispose();
                }
            });
        }
        if (rolledBack) {
            this.history.didAbort();
            this.transactions.abort(tx);
            return;
        }
        this.history.didCommit((callback) => tx.finalizers.push(callback));
        this.transactions.commit(
            tx,
            // Only a batch knows its starting point; for it, skip the layout
            // event when everything inside cancelled out.
            !(snapshot && tx.layoutRequested && this.isLayoutUnchanged(snapshot))
        );
    }

    /**
     * The origin of the operation currently in progress (`'user'` by default).
     * Read inside a `mutation()` or active-panel change to learn whether the
     * change was driven by application code (via the {@link DockApi}) or a
     * user gesture.
     */
    currentOrigin(): DockOrigin {
        return this._origin;
    }

    /**
     * Run `func` with the operation origin set to `origin`, restoring the
     * previous value afterwards. Used by the DockApi boundary to tag
     * programmatic operations as `'api'`, and by user-gesture handlers to tag
     * `'user'`. Only the outermost caller sets the origin — a nested call (or a
     * call made while a mutation is already in flight) keeps whatever the
     * enclosing operation established, so the trigger always wins.
     */
    withOrigin<T>(origin: DockOrigin, func: () => T): T {
        if (this._originDepth > 0 || this._mutationDepth > 0) {
            return func();
        }
        const previous = this._origin;
        this._origin = origin;
        this._originDepth++;
        try {
            return func();
        } finally {
            this._originDepth--;
            if (this._looseCommitPending) {
                this._looseCommitPending = false;
                this.transactions.commitLoose(origin);
            }
            this._origin = previous;
        }
    }

    /**
     * Fire `onDidActivePanelChange` with the panel and the current operation
     * {@link DockOrigin}. Callers keep their own dedupe guards.
     */
    private fireActivePanelChange(panel: IDockPanel | undefined): void {
        this._onDidActivePanelChange.fire({
            panel,
            origin: this._origin,
            reason: this.currentReason(),
        });
    }

    moveGroupOrPanel(options: MoveGroupOrPanelOptions): void {
        this.mutation('move', () => {
            const destination = options.to.group;
            const zone = destination.model.zone;
            const splitting =
                !!options.to.position && options.to.position !== 'center';
            const source = this._groups.get(options.from.groupId)?.value;
            const firstId = options.from.panelId
                ? options.from.panelId
                : options.from.tabGroupId
                  ? source?.model
                        .getTabGroups()
                        .find((tg) => tg.id === options.from.tabGroupId)
                        ?.panelIds[0]
                  : source?.panels[0]?.id;

            this._doMoveGroupOrPanel(options);

            if (!splitting || !firstId) {
                return;
            }
            // Where a split lands decides its zone: beside a zoned group
            // means in that zone.
            const landed = this.getGroupPanel(firstId)?.group;
            if (
                landed &&
                landed !== destination &&
                landed.api.location.type === 'grid' &&
                landed.model.zone !== zone
            ) {
                landed.model.zone = zone;
            }
        });
    }

    /**
     * Whether `group` must stay where it is when its panels leave for
     * `destination`: the last group of a protected zone leaving the zone,
     * or (for its only panel) a `move`-locked group.
     */
    private keepsGroupInPlace(
        group: DockGroupPanel,
        destination: DockGroupPanel,
        panelMove: boolean
    ): boolean {
        if (
            group.model.zone !== destination.model.zone &&
            this.isProtectedSlot(group)
        ) {
            return true;
        }
        return panelMove && this.getGroupLock(group).move;
    }

    /**
     * Apply the `placementResolver` to a user drop of one panel. Returns
     * `true` when the drop was handled here (rejected or redirected).
     */
    private routeDroppedPanel(
        groupId: string,
        panelId: string,
        proposed: PlacementTarget
    ): boolean {
        if (!this.options.placementResolver) {
            return false;
        }
        const sourceGroup = this._groups.get(groupId)?.value;
        const panel = sourceGroup?.panels.find((p) => p.id === panelId);
        if (!sourceGroup || !panel) {
            return false;
        }
        const result = this.resolvePlacement(
            this.toZonePanel(panel),
            sourceGroup,
            { source: 'drop', reason: this.currentReason(), proposed }
        );
        if (result === undefined) {
            return false;
        }
        if (result === 'reject') {
            return true;
        }
        if (result.group === sourceGroup && result.position === 'center') {
            // Back into its own group: the panel stays where it is.
            return true;
        }
        if (
            result.group === proposed.group &&
            result.position === proposed.position &&
            result.index === proposed.index
        ) {
            return false;
        }
        this.moveGroupOrPanel({
            from: { groupId, panelId },
            to: {
                group: result.group,
                position: result.position,
                index: result.index,
            },
        });
        return true;
    }

    private _doMoveGroupOrPanel(options: MoveGroupOrPanelOptions): void {
        const destinationGroup = options.to.group;
        const sourceGroupId = options.from.groupId;
        const sourceItemId = options.from.panelId;
        const destinationTarget = options.to.position;
        const destinationIndex = options.to.index;

        const sourceGroup = sourceGroupId
            ? this._groups.get(sourceGroupId)?.value
            : undefined;

        if (!sourceGroup) {
            throw new Error(
                `karapax: Failed to find group id ${sourceGroupId}`
            );
        }

        if (sourceItemId === undefined) {
            if (options.from.tabGroupId) {
                /**
                 * Moving a tab group (subset of panels) into another group
                 */
                this.moveTabGroupToGroup({
                    sourceGroup,
                    tabGroupId: options.from.tabGroupId,
                    destinationGroup,
                    destinationTarget,
                    destinationIndex,
                    skipSetActive: options.skipSetActive,
                    keepEmptyGroups: options.keepEmptyGroups,
                });
            } else {
                /**
                 * Moving an entire group into another group
                 */
                this.moveGroup({
                    from: { group: sourceGroup },
                    to: {
                        group: destinationGroup,
                        position: destinationTarget,
                    },
                    skipSetActive: options.skipSetActive,
                });
            }
            return;
        }

        if (!destinationTarget || destinationTarget === 'center') {
            /**
             * Dropping a panel within another group
             */

            const removedPanel: IDockPanel | undefined = this.movingLock(
                () =>
                    sourceGroup.model.removePanel(sourceItemId, {
                        skipSetActive: false,
                        skipSetActiveGroup: true,
                    })
            );

            if (!removedPanel) {
                throw new Error(`karapax: No panel with id ${sourceItemId}`);
            }

            if (
                !options.keepEmptyGroups &&
                sourceGroup.model.size === 0 &&
                // Dropping a group's only panel back onto it is a no-op move,
                // not a reason to tear the group down.
                sourceGroup !== destinationGroup
            ) {
                // remove the group and do not set a new group as active
                this.doRemoveGroup(sourceGroup, { skipActive: true });
            }

            // Check if destination group is empty - if so, force render the component
            const isDestinationGroupEmpty = destinationGroup.model.size === 0;

            this.movingLock(() =>
                destinationGroup.model.openPanel(removedPanel, {
                    index: destinationIndex,
                    skipSetActive:
                        (options.skipSetActive ?? false) &&
                        !isDestinationGroupEmpty,
                    skipSetGroupActive: true,
                })
            );
            if (!options.skipSetActive) {
                this.doSetGroupAndPanelActive(destinationGroup);
            }

            this._onDidMovePanel.fire({
                panel: removedPanel,
                from: sourceGroup,
            });
        } else {
            /**
             * Dropping a panel to the extremities of a group which will place that panel
             * into an adjacent group
             */

            const destinationGridview =
                this.gridview;

            const referenceLocation = getGridLocation(destinationGroup.element);
            const targetLocation = getRelativeLocation(
                destinationGridview.orientation,
                referenceLocation,
                destinationTarget
            );

            if (
                sourceGroup.size < 2 &&
                !this.keepsGroupInPlace(sourceGroup, destinationGroup, true)
            ) {
                /**
                 * If we are moving from a group which only has one panel left we will consider
                 * moving the group itself rather than moving the panel into a newly created group
                 */

                const [targetParentLocation, to] = tail(targetLocation);

                if (
                    sourceGroup.api.location.type === 'grid' &&
                    destinationGridview === this.gridview
                ) {
                    const sourceLocation = getGridLocation(sourceGroup.element);
                    const [sourceParentLocation, from] = tail(sourceLocation);

                    if (
                        sequenceEquals(
                            sourceParentLocation,
                            targetParentLocation
                        )
                    ) {
                        // special case when 'swapping' two views within same grid location
                        // if a group has one tab - we are essentially moving the 'group'
                        // which is equivalent to swapping two views in this case
                        this.gridview.moveView(sourceParentLocation, from, to);

                        this._onDidMovePanel.fire({
                            panel: this.getGroupPanel(sourceItemId)!,
                            from: sourceGroup,
                        });

                        return;
                    }
                }

                if (sourceGroup.api.location.type === 'edge') {
                    /**
                     * Edge groups are permanent structural elements — never move the
                     * group itself. Instead extract the panel and create a new grid group,
                     * leaving the edge slot intact (same behaviour as the size >= 2 path).
                     */
                    const removedPanel: IDockPanel | undefined =
                        this.movingLock(() =>
                            sourceGroup.model.removePanel(sourceItemId, {
                                skipSetActive: false,
                                skipSetActiveGroup: true,
                            })
                        );

                    if (!removedPanel) {
                        throw new Error(
                            `karapax: No panel with id ${sourceItemId}`
                        );
                    }

                    const newGroup = this.createGroupAtLocation(
                        targetLocation,
                        undefined,
                        undefined,
                        destinationGridview
                    );
                    this.movingLock(() =>
                        newGroup.model.openPanel(removedPanel, {
                            skipSetGroupActive: true,
                        })
                    );
                    this.doSetGroupAndPanelActive(newGroup);

                    this._onDidMovePanel.fire({
                        panel: removedPanel,
                        from: sourceGroup,
                    });
                    return;
                }

                // source group will become empty so delete the group
                const targetGroup = this.movingLock(() =>
                    this.doRemoveGroup(sourceGroup, {
                        skipActive: true,
                        skipDispose: true,
                    })
                );

                // after deleting the group we need to re-evaulate the ref location
                const updatedReferenceLocation = getGridLocation(
                    destinationGroup.element
                );

                const location = getRelativeLocation(
                    destinationGridview.orientation,
                    updatedReferenceLocation,
                    destinationTarget
                );
                this.movingLock(() =>
                    this.doAddGroup(
                        targetGroup,
                        location,
                        undefined,
                        destinationGridview
                    )
                );
                this.setGroupLocationToGrid(targetGroup);
                this.doSetGroupAndPanelActive(targetGroup);

                this._onDidMovePanel.fire({
                    panel: this.getGroupPanel(sourceItemId)!,
                    from: sourceGroup,
                });
            } else {
                /**
                 * The group we are removing from has many panels, we need to remove the panels we are moving,
                 * create a new group, add the panels to that new group and add the new group in an appropiate position
                 */
                const removedPanel: IDockPanel | undefined =
                    this.movingLock(() =>
                        sourceGroup.model.removePanel(sourceItemId, {
                            skipSetActive: false,
                            skipSetActiveGroup: true,
                        })
                    );

                if (!removedPanel) {
                    throw new Error(
                        `karapax: No panel with id ${sourceItemId}`
                    );
                }

                const dropLocation = getRelativeLocation(
                    destinationGridview.orientation,
                    referenceLocation,
                    destinationTarget
                );

                const group = this.createGroupAtLocation(
                    dropLocation,
                    undefined,
                    undefined,
                    destinationGridview
                );
                this.movingLock(() =>
                    group.model.openPanel(removedPanel, {
                        skipSetGroupActive: true,
                    })
                );
                this.doSetGroupAndPanelActive(group);

                // Reached with one panel when the source had to stay put
                // (protected slot, move lock); it is empty now.
                if (
                    !options.keepEmptyGroups &&
                    sourceGroup.model.size === 0 &&
                    sourceGroup.api.location.type === 'grid'
                ) {
                    this.doRemoveGroup(sourceGroup, { skipActive: true });
                }

                this._onDidMovePanel.fire({
                    panel: removedPanel,
                    from: sourceGroup,
                });
            }
        }
    }

    private moveTabGroupToGroup(options: {
        sourceGroup: DockGroupPanel;
        tabGroupId: string;
        destinationGroup: DockGroupPanel;
        destinationTarget: Position;
        destinationIndex?: number;
        skipSetActive?: boolean;
        keepEmptyGroups?: boolean;
    }): void {
        const {
            sourceGroup,
            tabGroupId,
            destinationGroup,
            destinationTarget,
            destinationIndex,
        } = options;

        const tabGroup = sourceGroup.model
            .getTabGroups()
            .find((tg) => tg.id === tabGroupId);
        if (!tabGroup || tabGroup.panelIds.length === 0) {
            return;
        }

        // Snapshot tab group metadata before removing panels
        const label = tabGroup.label;
        const color = tabGroup.color;
        const collapsed = tabGroup.collapsed;
        const componentParams = tabGroup.componentParams;
        const panelIds = [...tabGroup.panelIds];

        // Capture the destination's grid location BEFORE potentially
        // removing the source group, in case source === destination and
        // the source becomes empty after panel removal.
        const referenceLocation =
            destinationTarget && destinationTarget !== 'center'
                ? getGridLocation(destinationGroup.element)
                : undefined;

        // Remove panels from the source group
        const removedPanels = this.movingLock(() =>
            panelIds
                .map((pid) =>
                    sourceGroup.model.removePanel(pid, {
                        skipSetActive: false,
                        skipSetActiveGroup: true,
                    })
                )
                .filter((p): p is IDockPanel => p !== undefined)
        );

        if (removedPanels.length === 0) {
            return;
        }

        const addPanelsToGroup = (targetGroup: DockGroupPanel) => {
            this.movingLock(() => {
                for (const panel of removedPanels) {
                    targetGroup.model.openPanel(panel, {
                        index: destinationIndex,
                        skipSetActive: true,
                        skipSetGroupActive: true,
                    });
                }
            });

            // Recreate the tab group in the destination
            const newTabGroup = targetGroup.model.createTabGroup({
                label,
                color,
                collapsed,
                componentParams,
            });
            for (const panel of removedPanels) {
                targetGroup.model.addPanelToTabGroup(newTabGroup.id, panel.id);
            }

            if (!options.skipSetActive) {
                this.doSetGroupAndPanelActive(targetGroup);
            }

            for (const panel of removedPanels) {
                this._onDidMovePanel.fire({
                    panel,
                    from: sourceGroup,
                });
            }
        };

        let targetGroup: DockGroupPanel;
        if (
            !destinationTarget ||
            destinationTarget === 'center' ||
            !referenceLocation
        ) {
            targetGroup = destinationGroup;
        } else {
            const dropLocation = getRelativeLocation(
                this.gridview.orientation,
                referenceLocation,
                destinationTarget
            );
            targetGroup = this.createGroupAtLocation(dropLocation);
        }

        // Remove the source group if it became empty. We compare against
        // the actual targetGroup (which is a freshly-created group for
        // edge drops) rather than the originally-passed destinationGroup,
        // so a tab-group drag onto its own group's edge still cleans up
        // the now-empty source.
        if (
            !options.keepEmptyGroups &&
            sourceGroup.model.size === 0 &&
            sourceGroup !== targetGroup
        ) {
            this.doRemoveGroup(sourceGroup, { skipActive: true });
        }

        addPanelsToGroup(targetGroup);
    }

    moveGroup(options: MoveGroupOptions): void {
        this.mutation('move', () => this._doMoveGroup(options));
    }

    // Bracket maximize/restore as a 'maximize' transaction. The maximized node
    // is serialized by the gridview (`SerializedGridview.maximizedNode`), so
    // the state round-trips through toJSON/fromJSON and is restorable on undo.
    // When the exit is a side-effect of another bracketed operation (e.g. a
    // move that activates a different group) the depth counter folds it in.
    override maximizeGroup(panel: DockGroupPanel): void {
        this.mutation('maximize', () => super.maximizeGroup(panel));
    }

    override exitMaximizedGroup(): void {
        this.mutation('maximize', () => super.exitMaximizedGroup());
    }

    private _doMoveGroup(options: MoveGroupOptions): void {
        const from = options.from.group;
        const to = options.to.group;
        const target = options.to.position;

        // The group whose panels end up at the target. For non-edge moves
        // we relocate `from` itself; for edge moves we move panels into a
        // freshly created group so the edge slot stays anchored.
        let source: DockGroupPanel = from;

        if (target === 'center') {
            const activePanel = from.activePanel;

            // Snapshot tab group metadata before removing panels so we
            // can recreate the tab groups in the destination after the
            // panels are merged in.
            const tabGroupSnapshots = from.model.getTabGroups().map((tg) => ({
                label: tg.label,
                color: tg.color,
                collapsed: tg.collapsed,
                componentParams: tg.componentParams,
                panelIds: [...tg.panelIds],
            }));

            const panels = this.movingLock(() =>
                [...from.panels].map((p) =>
                    from.model.removePanel(p.id, {
                        skipSetActive: true,
                    })
                )
            );

            if (from?.model.size === 0) {
                this.doRemoveGroup(from, { skipActive: true });
            }

            this.movingLock(() => {
                for (const panel of panels) {
                    to.model.openPanel(panel, {
                        skipSetActive: panel !== activePanel,
                        skipSetGroupActive: true,
                    });
                }
            });

            for (const snapshot of tabGroupSnapshots) {
                const newTabGroup = to.model.createTabGroup({
                    label: snapshot.label,
                    color: snapshot.color,
                    collapsed: snapshot.collapsed,
                    componentParams: snapshot.componentParams,
                });
                for (const panelId of snapshot.panelIds) {
                    to.model.addPanelToTabGroup(newTabGroup.id, panelId);
                }
            }

            // Ensure group becomes active after move
            if (options.skipSetActive !== true) {
                // For center moves (merges), we need to ensure the target group is active
                // unless explicitly told not to (skipSetActive: true)
                this.doSetGroupAndPanelActive(to);
            } else if (!this.activePanel) {
                // Even with skipSetActive: true, ensure there's an active panel if none exists
                // This maintains basic functionality while respecting skipSetActive
                this.doSetGroupAndPanelActive(to);
            }
        } else {
            if (
                from.api.location.type === 'edge' ||
                this.keepsGroupInPlace(from, to, false)
            ) {
                /**
                 * Edge groups are permanent structural elements and must
                 * stay anchored in their edge slot. Move the panels into a
                 * new group; the auto-collapse listener registered in
                 * addEdgeGroup will collapse the now-empty edge slot once
                 * the last panel leaves. The placement code below then
                 * positions `source` like any other moved group.
                 */
                const activePanel = from.activePanel;

                // Snapshot tab group metadata so the new group inherits
                // the tab grouping from the edge slot.
                const tabGroupSnapshots = from.model
                    .getTabGroups()
                    .map((tg) => ({
                        label: tg.label,
                        color: tg.color,
                        collapsed: tg.collapsed,
                        componentParams: tg.componentParams,
                        panelIds: [...tg.panelIds],
                    }));

                const movedPanels = this.movingLock(() =>
                    [...from.panels].map((p) =>
                        from.model.removePanel(p.id, { skipSetActive: true })
                    )
                );
                source = this.createGroup();
                // The new source group enters the layout via gridview.addView
                // below, which bypasses doAddGroup and so doesn't fire
                // BaseGrid._onDidAdd. Modules (TabGroupChips, etc.) drive
                // per-group attachment off _onDidAddGroup, so we fire it
                // explicitly here — matches the pattern in addEdgeGroup.
                this._onDidAddGroup.fire(source);
                this.movingLock(() => {
                    for (const panel of movedPanels) {
                        source.model.openPanel(panel, {
                            skipSetActive: panel !== activePanel,
                            skipSetGroupActive: true,
                        });
                    }
                });

                for (const snapshot of tabGroupSnapshots) {
                    const newTabGroup = source.model.createTabGroup({
                        label: snapshot.label,
                        color: snapshot.color,
                        collapsed: snapshot.collapsed,
                        componentParams: snapshot.componentParams,
                    });
                    for (const panelId of snapshot.panelIds) {
                        source.model.addPanelToTabGroup(
                            newTabGroup.id,
                            panelId
                        );
                    }
                }
            } else {
                this.gridview.removeView(getGridLocation(from.element));
            }

            // Place `source` next to `to` in the main grid.
            if (to.api.location.type === 'grid') {
                const destGridview = this.gridview;
                const referenceLocation = getGridLocation(to.element);
                const dropLocation = getRelativeLocation(
                    destGridview.orientation,
                    referenceLocation,
                    target
                );

                let size: number;

                switch (destGridview.orientation) {
                    case Orientation.VERTICAL:
                        size =
                            referenceLocation.length % 2 == 0
                                ? from.api.width
                                : from.api.height;
                        break;
                    case Orientation.HORIZONTAL:
                        size =
                            referenceLocation.length % 2 == 0
                                ? from.api.height
                                : from.api.width;
                        break;
                }

                destGridview.addView(source, size, dropLocation);
                this.setGroupLocationToGrid(source);
            }
        }

        source.panels.forEach((panel) => {
            this._onDidMovePanel.fire({ panel, from });
        });

        this.debouncedUpdateAllPositions();

        // Ensure group becomes active after move
        if (options.skipSetActive === false) {
            // Only activate when explicitly requested (skipSetActive: false)
            // Use 'to' group for non-center moves since 'from' may have been destroyed
            const targetGroup = to ?? from;
            this.doSetGroupAndPanelActive(targetGroup);
        } else if (source !== from && options.skipSetActive !== true) {
            // Edge group moves create a fresh `source` group; activate it
            // by default so the moved panels receive focus.
            this.doSetGroupAndPanelActive(source);
        }
    }

    override doSetGroupActive(group: DockGroupPanel | undefined): void {
        super.doSetGroupActive(group);

        const activePanel = this.activePanel;

        if (
            !this._moving &&
            activePanel !== this._onDidActivePanelChange.value?.panel
        ) {
            this.fireActivePanelChange(activePanel);
        }
    }

    doSetGroupAndPanelActive(group: DockGroupPanel | undefined): void {
        super.doSetGroupActive(group);

        const activePanel = this.activePanel;

        if (
            group &&
            this.hasMaximizedGroup() &&
            !this.isMaximizedGroup(group)
        ) {
            this.exitMaximizedGroup();
        }

        if (
            !this._moving &&
            activePanel !== this._onDidActivePanelChange.value?.panel
        ) {
            this.fireActivePanelChange(activePanel);
        }
    }

    private getNextGroupId(): string {
        let id = this.nextGroupId.next();
        while (this._groups.has(id)) {
            id = this.nextGroupId.next();
        }

        return id;
    }

    override dispose(): void {
        // An interaction open now ends here, while every panel still exists.
        this._interactions.dispose();
        this._geometry.dispose();
        super.dispose();
    }

    createGroup(options?: GroupOptions): DockGroupPanel {
        options ??= {};

        let id = options?.id;

        if (id && this._groups.has(options.id!)) {
            console.warn(
                `karapax: Duplicate group id ${options?.id}. reassigning group id to avoid errors`
            );
            id = undefined;
        }

        if (!id) {
            id = this.nextGroupId.next();
            while (this._groups.has(id)) {
                id = this.nextGroupId.next();
            }
        }

        const view = new DockGroupPanel(this, id, options);
        view.init({ params: {}, accessor: this });

        if (!this._groups.has(view.id)) {
            const disposable = new CompositeDisposable(
                view.model.onTabDragStart((event) => {
                    this._advancedDnDService?.dispatchWillDragPanel(event);
                }),
                view.model.onGroupDragStart((event) => {
                    this._advancedDnDService?.dispatchWillDragGroup(event);
                }),
                view.model.onMove((event) => {
                    const { groupId, itemId, target, index, tabGroupId } =
                        event;
                    if (
                        itemId &&
                        !tabGroupId &&
                        this.routeDroppedPanel(groupId, itemId, {
                            group: view,
                            position: target,
                            index,
                        })
                    ) {
                        return;
                    }
                    this.moveGroupOrPanel({
                        from: {
                            groupId: groupId,
                            panelId: itemId,
                            tabGroupId,
                        },
                        to: {
                            group: view,
                            position: target,
                            index,
                        },
                    });
                }),
                view.model.onDidDrop((event) => {
                    this._onDidDrop.fire(event);
                }),
                view.model.onWillDrop((event) => {
                    this._advancedDnDService?.dispatchWillDrop(event);
                }),
                view.model.onWillShowOverlay((event) => {
                    if (this.options.disableDnd) {
                        // Engine policy — stays in core, ahead of any
                        // customisation dispatch.
                        event.preventDefault();
                        return;
                    }

                    this._advancedDnDService?.dispatchWillShowOverlay(event);
                }),
                view.model.onUnhandledDragOver((event) => {
                    this._onUnhandledDragOver.fire(event);
                }),
                view.model.onDidAddPanel((event) => {
                    if (this._moving) {
                        return;
                    }
                    this._onDidAddPanel.fire(event.panel);
                }),
                view.model.onDidRemovePanel((event) => {
                    if (this._moving) {
                        return;
                    }
                    this._onDidRemovePanel.fire(event.panel);
                }),
                view.model.onDidActivePanelChange((event) => {
                    if (this._moving) {
                        return;
                    }

                    if (event.panel !== this.activePanel) {
                        return;
                    }

                    if (
                        this._onDidActivePanelChange.value?.panel !==
                        event.panel
                    ) {
                        this.fireActivePanelChange(event.panel);
                    }
                }),
                Event.any(
                    view.model.onDidPanelTitleChange,
                    view.model.onDidPanelParametersChange
                )(() => {
                    this._bufferOnDidLayoutChange.fire();
                }),
                // Anything that can move or show a panel's content.
                Event.any<unknown>(
                    view.api.onDidDimensionsChange,
                    view.api.onDidVisibilityChange,
                    view.model.onDidActivePanelChange,
                    view.model.onDidAddPanel,
                    view.model.onDidRemovePanel
                )(() => {
                    this._geometry.schedule();
                })
            );

            this._groups.set(view.id, { value: view, disposable });
        }

        // TODO: must be called after the above listeners have been setup, not an ideal pattern
        view.initialize();

        return view;
    }

    private createPanel(
        options: AddPanelOptions,
        group: DockGroupPanel
    ): DockPanel {
        const contentComponent = options.component;
        const tabComponent =
            options.tabComponent ?? this.options.defaultTabComponent;

        const view = new DockPanelModel(
            this,
            options.id,
            contentComponent,
            tabComponent
        );

        const panel = new DockPanel(
            options.id,
            contentComponent,
            tabComponent,
            this,
            this._api,
            group,
            view,
            {
                renderer: options.renderer,
                minimumWidth: options.minimumWidth,
                minimumHeight: options.minimumHeight,
                maximumWidth: options.maximumWidth,
                maximumHeight: options.maximumHeight,
            }
        );

        panel.init({
            title: options.title ?? options.id,
            params: options?.params ?? {},
        });

        return panel;
    }

    private createGroupAtLocation(
        location: number[],
        size?: number,
        options?: GroupOptions,
        gridview: Gridview = this.gridview
    ): DockGroupPanel {
        const group = this.createGroup(options);
        this.doAddGroup(group, location, size, gridview);
        this.setGroupLocationToGrid(group);
        return group;
    }

    private findGroup(panel: IDockPanel): DockGroupPanel | undefined {
        return Array.from(this._groups.values()).find((group) =>
            group.value.model.containsPanel(panel)
        )?.value;
    }

    private orientationAtLocation(location: number[]) {
        const rootOrientation = this.gridview.orientation;
        return location.length % 2 == 1
            ? rootOrientation
            : orthogonal(rootOrientation);
    }

    /**
     * `data-spacing` and `--kx-gap` on the root are the host's styling hooks
     * for card geometry; the same gap drives the splitview margins.
     */
    private updateSpacing(): void {
        const gap = resolveGap(this._options);
        this.rootElement.dataset.spacing = resolveSpacing(this._options);
        this.rootElement.style.setProperty('--kx-gap', `${gap}px`);

        this.gridview.margin = gap;
        this._shellManager?.updateTheme(
            gap,
            this._options.theme?.edgeGroupCollapsedSize ?? 35
        );
    }

    private updateTheme(): void {
        const theme = this._options.theme ?? defaultTheme;
        // Apply the theme class only to the shell so edge groups and the
        // main grid both inherit its CSS custom properties via the cascade.
        // Re-declaring it on `.kx-dock` would block consumer overrides
        // set on the shell from reaching the dock subtree.
        this._shellThemeClassnames?.setClassNames(theme.className);

        if (this._shellManager) {
            this.updateSpacing();
        }

        if (theme.dndOverlayBorder === undefined) {
            this.element.style.removeProperty('--kx-drag-over-border');
            this._shellManager?.element.style.removeProperty(
                '--kx-drag-over-border'
            );
        } else {
            this.element.style.setProperty(
                '--kx-drag-over-border',
                theme.dndOverlayBorder
            );
            this._shellManager?.element.style.setProperty(
                '--kx-drag-over-border',
                theme.dndOverlayBorder
            );
        }

        switch (theme.dndOverlayMounting) {
            case 'absolute':
                this.rootDropTargetContainer.disabled = false;
                break;
            case 'relative':
            default:
                this.rootDropTargetContainer.disabled = true;
                break;
        }

        // Toggle a CSS class so theme stylesheets can scope pure-CSS
        // tab group indicator rules to the 'none' mode only.
        const indicatorNone = (theme.tabGroupIndicator ?? 'wrap') === 'none';
        toggleClass(this.element, 'kx-tab-group-indicator-none', indicatorNone);
        if (this._shellManager) {
            toggleClass(
                this._shellManager.element,
                'kx-tab-group-indicator-none',
                indicatorNone
            );
        }

        // Re-render tab group indicators so the new tabGroupIndicator mode takes effect
        for (const group of this.groups) {
            group.model.updateTabGroups();
        }
    }
}
