import type {
    SerializedGridObject,
    ISerializedLeafNode,
    SerializedGridview} from '../gridview/gridview';
import {
    getRelativeLocation,
    getGridLocation,
    orthogonal,
    Gridview
} from '../gridview/gridview';
import type {
    DroptargetOverlayModel,
    Position} from '../dnd/droptarget';
import {
    directionToPosition
} from '../dnd/droptarget';
import { tail, sequenceEquals } from '../array';
import type { IDockviewPanel } from './dockviewPanel';
import { DockviewPanel } from './dockviewPanel';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable, Disposable } from '../lifecycle';
import { Event, Emitter, addDisposableListener } from '../events';
import { Watermark } from './components/watermark/watermark';
import type { IWatermarkRenderer, GroupviewPanelState } from './types';
import { sequentialNumberGenerator } from '../math';
import { DefaultDockviewDeserialzier } from './deserializer';
import type {
    AddGroupOptions,
    AddPanelOptions,
    DockviewComponentOptions,
    DockviewDndOverlayEvent,
    DockviewOptions,
    MovementOptions,
    DockviewHeaderPosition} from './options';
import {
    DockviewUnhandledDragOverEvent,
    isGroupOptionsWithGroup,
    isGroupOptionsWithPanel,
    isPanelOptionsWithGroup,
    isPanelOptionsWithPanel
} from './options';
import type {
    Direction,
    IBaseGrid} from '../gridview/baseComponentGridview';
import {
    BaseGrid,
    toTarget,
} from '../gridview/baseComponentGridview';
import { DockviewApi } from '../api/component.api';
import { Orientation, Sizing } from '../splitview/splitview';
import type {
    GroupOptions,
    GroupPanelViewState} from './dockviewGroupPanelModel';
import {
    DockviewDidDropEvent,
    DockviewWillDropEvent,
} from './dockviewGroupPanelModel';
import type {
    DockviewTabGroupChangeEvent,
    DockviewTabGroupCollapsedChangeEvent,
    DockviewTabGroupPanelChangeEvent,
    DockviewGroupDropLocation} from './events';
import {
    DockviewWillShowOverlayLocationEvent
} from './events';
import { DockviewGroupPanel } from './dockviewGroupPanel';
import { DockviewPanelModel } from './dockviewPanelModel';
import { getPanelData } from '../dnd/dataTransfer';
import type { Parameters } from '../panel/types';
import {
    Classnames,
    getDockviewTheme,
    onDidWindowResizeEnd,
    onDidWindowMoveEnd,
    toggleClass,
} from '../dom';
import type {
    GroupDragEvent,
    TabDragEvent,
} from './components/titlebar/tabsContainer';
import type {
    DockviewModule} from './modules';
import {
    assertModule,
    getRegisteredModules,
    isDockviewPackageLoaded,
    ModuleRegistry,
} from './modules';
import { AllModules } from './allModules';
import type { IWatermarkHost } from './watermarkService';
import type { IEdgeGroupServiceHost } from './edgeGroupService';
import type {
    IAccessibilityHost,
    IAdvancedDnDHost,
    IContextMenuHost,
    IContextMenuService,
    ITabGroupChipsHost,
} from './moduleContracts';
import type { IHeaderActionsHost } from './headerActionsService';
import type { AnchoredBox, AnchorPosition, Box } from '../types';
import type {
    DockviewPanelRenderer} from '../overlay/overlayRenderContainer';
import {
    OverlayRenderContainer,
} from '../overlay/overlayRenderContainer';
import { StrictEventsSequencing } from './strictEventsSequencing';
import { PopupService } from './components/popupService';
import type { IRootDropTargetHost } from './rootDropTargetService';
import type { ILiveRegionHost } from './liveRegionService';
import type { IDragGhostSpec } from '../dnd/backend';
import { DropTargetAnchorContainer } from '../dnd/dropTargetAnchorContainer';
import { themeAbyss } from './theme';
import type {
    EdgeGroupPosition,
    EdgeGroupOptions,
    SerializedEdgeGroups,
    IEdgeGroupHost} from './dockviewShell';
import {
    ShellManager
} from './dockviewShell';
import type { DockviewGroupPanelApi } from '../api/dockviewGroupPanelApi';
import type {
    DockviewTabGroupColorEntry} from './tabGroupAccent';
import {
    DEFAULT_TAB_GROUP_COLORS,
    TabGroupColorPalette,
} from './tabGroupAccent';

function buildTabGroupColorPalette(options: {
    tabGroupColors?: DockviewTabGroupColorEntry[];
    tabGroupAccent?: 'palette' | 'off';
}): TabGroupColorPalette {
    const entries = options.tabGroupColors ?? DEFAULT_TAB_GROUP_COLORS;
    const enabled = options.tabGroupAccent !== 'off';
    return new TabGroupColorPalette(entries, enabled);
}

function moveGroupWithoutDestroying(options: {
    from: DockviewGroupPanel;
    to: DockviewGroupPanel;
}) {
    const activePanel = options.from.activePanel;
    const panels = [...options.from.panels].map((panel) => {
        const removedPanel = options.from.model.removePanel(panel);
        options.from.model.renderContainer.detatch(panel);
        return removedPanel;
    });

    panels.forEach((panel) => {
        options.to.model.openPanel(panel, {
            skipSetActive: activePanel !== panel,
            skipSetGroupActive: true,
        });
    });
}

export interface PanelReference {
    update: (event: { params: { [key: string]: any } }) => void;
    remove: () => void;
}

export interface SerializedDockview {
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
    panel: IDockviewPanel;
    from: DockviewGroupPanel;
}

type MoveGroupOptions = {
    from: { group: DockviewGroupPanel };
    to: { group: DockviewGroupPanel; position: Position };
    skipSetActive?: boolean;
};

type MoveGroupOrPanelOptions = {
    from: {
        groupId: string;
        panelId?: string;
        tabGroupId?: string;
    };
    to: {
        group: DockviewGroupPanel;
        position: Position;
        index?: number;
    };
    skipSetActive?: boolean;
    keepEmptyGroups?: boolean;
};

export interface DockviewMaximizedGroupChangeEvent {
    group: DockviewGroupPanel;
    isMaximized: boolean;
}

/** The coarse kind of a structural layout mutation (see `onWillMutateLayout`). */
export type DockviewLayoutMutationKind =
    | 'add'
    | 'remove'
    | 'move'
    | 'maximize'
    | 'tab-group'
    | 'load'
    | 'clear';

/**
 * Who caused an operation: `'user'` for changes driven by direct interaction
 * (drag-and-drop, tab UI, keyboard docking) and `'api'` for those entered
 * through a {@link DockviewApi} method called by application code. Lets
 * consumers (e.g. an undo stack, or a context-sync listener) treat the app's
 * own programmatic changes differently from end-user gestures.
 */
export type DockviewOrigin = 'user' | 'api';

export interface DockviewLayoutMutationEvent {
    readonly kind: DockviewLayoutMutationKind;
    readonly origin: DockviewOrigin;
}

/**
 * Fired by `onDidActivePanelChange` when the active panel changes. Carries the
 * {@link DockviewOrigin} so consumers can distinguish a user clicking a tab
 * from a programmatic `setActive` call (e.g. to avoid feedback loops when
 * syncing context off the active panel).
 */
export interface DockviewActivePanelChangeEvent {
    readonly panel: IDockviewPanel | undefined;
    readonly origin: DockviewOrigin;
}

/** A spatial (visual) direction for group-to-group navigation. */
export type GroupNavigationDirection = 'left' | 'right' | 'up' | 'down';

export interface IDockviewComponent extends IBaseGrid<DockviewGroupPanel> {
    readonly activePanel: IDockviewPanel | undefined;
    readonly totalPanels: number;
    readonly panels: IDockviewPanel[];
    readonly orientation: Orientation;
    readonly onDidDrop: Event<DockviewDidDropEvent>;
    readonly onWillDrop: Event<DockviewWillDropEvent>;
    readonly onWillMutateLayout: Event<DockviewLayoutMutationEvent>;
    readonly onDidMutateLayout: Event<DockviewLayoutMutationEvent>;
    currentOrigin(): DockviewOrigin;
    withOrigin<T>(origin: DockviewOrigin, func: () => T): T;
    readonly onWillShowOverlay: Event<DockviewWillShowOverlayLocationEvent>;
    readonly onDidRemovePanel: Event<IDockviewPanel>;
    readonly onDidAddPanel: Event<IDockviewPanel>;
    readonly onDidLayoutFromJSON: Event<void>;
    readonly onDidActivePanelChange: Event<DockviewActivePanelChangeEvent>;
    readonly onWillDragPanel: Event<TabDragEvent>;
    readonly onWillDragGroup: Event<GroupDragEvent>;
    readonly onDidRemoveGroup: Event<DockviewGroupPanel>;
    readonly onDidAddGroup: Event<DockviewGroupPanel>;
    readonly onDidActiveGroupChange: Event<DockviewGroupPanel | undefined>;
    readonly onUnhandledDragOver: Event<DockviewDndOverlayEvent>;
    readonly onDidMovePanel: Event<MovePanelEvent>;
    readonly onDidMaximizedGroupChange: Event<DockviewMaximizedGroupChangeEvent>;
    readonly onDidCreateTabGroup: Event<DockviewTabGroupChangeEvent>;
    readonly onDidDestroyTabGroup: Event<DockviewTabGroupChangeEvent>;
    readonly onDidAddPanelToTabGroup: Event<DockviewTabGroupPanelChangeEvent>;
    readonly onDidRemovePanelFromTabGroup: Event<DockviewTabGroupPanelChangeEvent>;
    readonly onDidTabGroupChange: Event<DockviewTabGroupChangeEvent>;
    readonly onDidTabGroupCollapsedChange: Event<DockviewTabGroupCollapsedChangeEvent>;
    readonly options: DockviewComponentOptions;
    readonly tabGroupColorPalette: TabGroupColorPalette;
    updateOptions(options: DockviewOptions): void;
    moveGroupOrPanel(options: MoveGroupOrPanelOptions): void;
    moveGroup(options: MoveGroupOptions): void;
    doSetGroupActive: (group: DockviewGroupPanel, skipFocus?: boolean) => void;
    removeGroup: (group: DockviewGroupPanel) => void;
    addPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): IDockviewPanel;
    removePanel(panel: IDockviewPanel): void;
    getGroupPanel: (id: string) => IDockviewPanel | undefined;
    createWatermarkComponent(): IWatermarkRenderer;
    // lifecycle
    addGroup(options?: AddGroupOptions): DockviewGroupPanel;
    closeAllGroups(): void;
    adjacentGroupInDirection(
        group: DockviewGroupPanel,
        direction: GroupNavigationDirection
    ): DockviewGroupPanel | undefined;
    // events
    moveToNext(options?: MovementOptions): void;
    moveToPrevious(options?: MovementOptions): void;
    setActivePanel(panel: IDockviewPanel): void;
    focus(): void;
    toJSON(): SerializedDockview;
    fromJSON(data: SerializedDockview): void;
    fromJSON(data: any, options?: { reuseExistingPanels: boolean }): void;
    addEdgeGroup(
        position: EdgeGroupPosition,
        options: EdgeGroupOptions
    ): DockviewGroupPanelApi;
    getEdgeGroup(
        position: EdgeGroupPosition
    ): DockviewGroupPanelApi | undefined;
    setEdgeGroupVisible(position: EdgeGroupPosition, visible: boolean): void;
    isEdgeGroupVisible(position: EdgeGroupPosition): boolean;
    removeEdgeGroup(position: EdgeGroupPosition): void;
}

let _hasWarnedUsingCoreDirectly = false;

/**
 * `dockview-core` is an internal package. The public `dockview` package calls
 * `markDockviewPackageLoaded()` on import; if that marker is absent the consumer
 * is using `dockview-core` directly, so emit a one-time console warning
 * steering them to `dockview`.
 *
 * Suppressed in production builds: it is a development-time nudge and most
 * bundlers inline `process.env.NODE_ENV` so the branch is dropped entirely. The
 * `typeof process` guard keeps this safe in plain browser/UMD contexts where
 * `process` is undefined.
 */
function warnIfUsingCoreDirectly(): void {
    if (
        typeof process !== 'undefined' &&
        process.env?.NODE_ENV === 'production'
    ) {
        return;
    }
    if (_hasWarnedUsingCoreDirectly || isDockviewPackageLoaded()) {
        return;
    }
    _hasWarnedUsingCoreDirectly = true;
    console.warn(
        'dockview: do not use "dockview-core" directly — it is an internal ' +
            'package. Use the "dockview" package, the JavaScript version of ' +
            'dockview, instead. This notice is shown once.'
    );
}

export class DockviewComponent
    extends BaseGrid<DockviewGroupPanel>
    implements
        IDockviewComponent,
        IWatermarkHost,
        IEdgeGroupServiceHost,
        ITabGroupChipsHost,
        IContextMenuHost,
        IRootDropTargetHost,
        IHeaderActionsHost,
        IAdvancedDnDHost,
        ILiveRegionHost,
        IAccessibilityHost
{
    private readonly nextGroupId = sequentialNumberGenerator();
    private readonly _deserializer = new DefaultDockviewDeserialzier(this);
    private readonly _api: DockviewApi;
    private readonly _moduleRegistry = new ModuleRegistry<DockviewComponent>();
    private _options: Exclude<DockviewComponentOptions, 'orientation'>;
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

    private readonly _onDidDrop = new Emitter<DockviewDidDropEvent>();
    readonly onDidDrop: Event<DockviewDidDropEvent> = this._onDidDrop.event;

    private readonly _onWillDrop = new Emitter<DockviewWillDropEvent>();
    readonly onWillDrop: Event<DockviewWillDropEvent> = this._onWillDrop.event;

    // Transaction boundary bracketing each top-level structural mutation.
    // Compound operations (e.g. a drag that relocates a panel) nest via the
    // depth counter and bracket as a single transaction. See `mutation()`.
    private _mutationDepth = 0;
    // Current operation origin. Defaults to `'user'`; the DockviewApi boundary
    // flips it to `'api'` for the duration of a programmatic call via
    // `withOrigin`. Nested operations inherit the outermost origin (tracked by
    // `_originDepth`, independent of mutation bracketing so it also covers
    // active-panel changes that are not structural mutations).
    private _origin: DockviewOrigin = 'user';
    private _originDepth = 0;
    private readonly _onWillMutateLayout =
        new Emitter<DockviewLayoutMutationEvent>();
    readonly onWillMutateLayout: Event<DockviewLayoutMutationEvent> =
        this._onWillMutateLayout.event;
    private readonly _onDidMutateLayout =
        new Emitter<DockviewLayoutMutationEvent>();
    readonly onDidMutateLayout: Event<DockviewLayoutMutationEvent> =
        this._onDidMutateLayout.event;

    private readonly _onWillShowOverlay =
        new Emitter<DockviewWillShowOverlayLocationEvent>();
    readonly onWillShowOverlay: Event<DockviewWillShowOverlayLocationEvent> =
        this._onWillShowOverlay.event;

    private readonly _onUnhandledDragOver =
        new Emitter<DockviewDndOverlayEvent>();
    readonly onUnhandledDragOver: Event<DockviewDndOverlayEvent> =
        this._onUnhandledDragOver.event;

    private readonly _onDidRemovePanel = new Emitter<IDockviewPanel>();
    readonly onDidRemovePanel: Event<IDockviewPanel> =
        this._onDidRemovePanel.event;

    private readonly _onDidAddPanel = new Emitter<IDockviewPanel>();
    readonly onDidAddPanel: Event<IDockviewPanel> = this._onDidAddPanel.event;

    private readonly _onDidLayoutFromJSON = new Emitter<void>();
    readonly onDidLayoutFromJSON: Event<void> = this._onDidLayoutFromJSON.event;

    private readonly _onDidActivePanelChange =
        new Emitter<DockviewActivePanelChangeEvent>({ replay: true });
    readonly onDidActivePanelChange: Event<DockviewActivePanelChangeEvent> =
        this._onDidActivePanelChange.event;

    private readonly _onDidMovePanel = new Emitter<MovePanelEvent>();
    readonly onDidMovePanel = this._onDidMovePanel.event;

    private readonly _onDidCreateTabGroup =
        new Emitter<DockviewTabGroupChangeEvent>();
    readonly onDidCreateTabGroup: Event<DockviewTabGroupChangeEvent> =
        this._onDidCreateTabGroup.event;

    private readonly _onDidDestroyTabGroup =
        new Emitter<DockviewTabGroupChangeEvent>();
    readonly onDidDestroyTabGroup: Event<DockviewTabGroupChangeEvent> =
        this._onDidDestroyTabGroup.event;

    private readonly _onDidAddPanelToTabGroup =
        new Emitter<DockviewTabGroupPanelChangeEvent>();
    readonly onDidAddPanelToTabGroup: Event<DockviewTabGroupPanelChangeEvent> =
        this._onDidAddPanelToTabGroup.event;

    private readonly _onDidRemovePanelFromTabGroup =
        new Emitter<DockviewTabGroupPanelChangeEvent>();
    readonly onDidRemovePanelFromTabGroup: Event<DockviewTabGroupPanelChangeEvent> =
        this._onDidRemovePanelFromTabGroup.event;

    private readonly _onDidTabGroupChange =
        new Emitter<DockviewTabGroupChangeEvent>();
    readonly onDidTabGroupChange: Event<DockviewTabGroupChangeEvent> =
        this._onDidTabGroupChange.event;

    private readonly _onDidTabGroupCollapsedChange =
        new Emitter<DockviewTabGroupCollapsedChangeEvent>();
    readonly onDidTabGroupCollapsedChange: Event<DockviewTabGroupCollapsedChangeEvent> =
        this._onDidTabGroupCollapsedChange.event;

    fireDidCreateTabGroup(event: DockviewTabGroupChangeEvent): void {
        this._onDidCreateTabGroup.fire(event);
    }

    fireDidDestroyTabGroup(event: DockviewTabGroupChangeEvent): void {
        this._onDidDestroyTabGroup.fire(event);
    }

    fireDidAddPanelToTabGroup(event: DockviewTabGroupPanelChangeEvent): void {
        this._onDidAddPanelToTabGroup.fire(event);
    }

    fireDidRemovePanelFromTabGroup(
        event: DockviewTabGroupPanelChangeEvent
    ): void {
        this._onDidRemovePanelFromTabGroup.fire(event);
    }

    fireDidTabGroupChange(event: DockviewTabGroupChangeEvent): void {
        this._onDidTabGroupChange.fire(event);
    }

    fireDidTabGroupCollapsedChange(
        event: DockviewTabGroupCollapsedChangeEvent
    ): void {
        this._onDidTabGroupCollapsedChange.fire(event);
    }

    private readonly _onDidMaximizedGroupChange =
        new Emitter<DockviewMaximizedGroupChangeEvent>();
    readonly onDidMaximizedGroupChange = this._onDidMaximizedGroupChange.event;

    private readonly _shellManager: ShellManager | undefined;
    private _inShellLayout = false;

    private readonly _onDidRemoveGroup = new Emitter<DockviewGroupPanel>();
    readonly onDidRemoveGroup: Event<DockviewGroupPanel> =
        this._onDidRemoveGroup.event;

    protected readonly _onDidAddGroup = new Emitter<DockviewGroupPanel>();
    readonly onDidAddGroup: Event<DockviewGroupPanel> =
        this._onDidAddGroup.event;

    private readonly _onDidOptionsChange = new Emitter<void>();
    readonly onDidOptionsChange: Event<void> = this._onDidOptionsChange.event;

    private readonly _onDidActiveGroupChange = new Emitter<
        DockviewGroupPanel | undefined
    >();
    readonly onDidActiveGroupChange: Event<DockviewGroupPanel | undefined> =
        this._onDidActiveGroupChange.event;

    get orientation(): Orientation {
        return this.gridview.orientation;
    }

    get totalPanels(): number {
        return this.panels.length;
    }

    get panels(): IDockviewPanel[] {
        return this.groups.flatMap((group) => group.panels);
    }

    get options(): DockviewComponentOptions {
        return this._options;
    }

    get tabGroupColorPalette(): TabGroupColorPalette {
        return this._tabGroupColorPalette;
    }

    get activePanel(): IDockviewPanel | undefined {
        const activeGroup = this.activeGroup;

        if (!activeGroup) {
            return undefined;
        }

        return activeGroup.activePanel;
    }

    get renderer(): DockviewPanelRenderer {
        return this.options.defaultRenderer ?? 'onlyWhenVisible';
    }

    get defaultHeaderPosition(): DockviewHeaderPosition {
        return this.options.defaultHeaderPosition ?? 'top';
    }

    get api(): DockviewApi {
        return this._api;
    }

    private get _watermarkService() {
        // Tier 1 module — optional. Callers must `?.`-guard so the module
        // can be removed from AllModules without crashing the component.
        return this._moduleRegistry.services.watermarkService;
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
        const event = new DockviewUnhandledDragOverEvent(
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
        this._onWillDragPanel.fire(event);
    }

    fireWillDragGroup(event: GroupDragEvent): void {
        this._onWillDragGroup.fire(event);
    }

    fireWillDrop(event: DockviewWillDropEvent): void {
        this._onWillDrop.fire(event);
    }

    fireWillShowOverlay(event: DockviewWillShowOverlayLocationEvent): void {
        this._onWillShowOverlay.fire(event);
    }

    /**
     * Resolve the custom group drag ghost (via the AdvancedDnD module), or
     * `undefined` to fall back to the default chip. Returns `undefined` when
     * the module is absent — the default ghost then renders.
     */
    buildGroupDragGhost(group: DockviewGroupPanel): IDragGhostSpec | undefined {
        return this._advancedDnDService?.buildGroupDragGhost(group);
    }

    /**
     * Resolve the app-supplied drop overlay model (via the AdvancedDnD module)
     * for a group drop target, or `undefined` to keep the target's default.
     */
    resolveDropOverlayModel(
        location: DockviewGroupDropLocation,
        group?: DockviewGroupPanel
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
        group: DockviewGroupPanel,
        reverse: boolean
    ): DockviewGroupPanel | undefined {
        // gridview traversal only covers grid groups; an edge group isn't in
        // the grid, so there's no adjacent grid group to step to.
        if (group.api.location.type !== 'grid') {
            return undefined;
        }
        const location = getGridLocation(group.element);
        return <DockviewGroupPanel | undefined>(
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
        group: DockviewGroupPanel,
        direction: GroupNavigationDirection
    ): DockviewGroupPanel | undefined {
        if (group.api.location.type !== 'grid') {
            return undefined;
        }
        const from = group.element.getBoundingClientRect();
        const fromX = from.left + from.width / 2;
        const fromY = from.top + from.height / 2;

        let best: DockviewGroupPanel | undefined;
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
        group: DockviewGroupPanel,
        position: Position
    ): IDisposable {
        return (
            this._advancedDnDService?.showPreviewOverlay(group, position) ??
            Disposable.NONE
        );
    }

    announce(message: string): void {
        this._moduleRegistry.services.liveRegionService?.announce(message);
    }

    dockPanel(
        panel: IDockviewPanel,
        group: DockviewGroupPanel,
        position: Position
    ): void {
        this.moveGroupOrPanel({
            from: { groupId: panel.group.id, panelId: panel.id },
            to: { group, position },
        });
    }

    get contextMenuService(): IContextMenuService | undefined {
        // Owned by ContextMenuModule — undefined when the module is not
        // registered, so callers must `?.`-guard.
        return this._moduleRegistry.services.contextMenuService;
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

    constructor(container: HTMLElement, options: DockviewComponentOptions) {
        super(container, {
            proportionalLayout: true,
            orientation: Orientation.HORIZONTAL,
            styles: options.hideBorders
                ? { separatorBorder: 'transparent' }
                : undefined,
            disableAutoResizing: options.disableAutoResizing,
            locked: options.locked,
            margin: options.theme?.gap ?? 0,
            className: options.className,
        });

        this._options = options;
        this._tabGroupColorPalette = buildTabGroupColorPalette(options);

        // Internal seam: defaults to the full set, but tests can supply a
        // subset to assert every module is independently removable (and the
        // opt-in module API will build on this later). Not part of the public
        // options surface.
        const explicitModules = (options as { modules?: DockviewModule<any>[] })
            .modules;
        const modules = explicitModules ?? [
            ...AllModules,
            ...getRegisteredModules(),
        ];
        for (const module of modules) {
            this._moduleRegistry.register(module);
        }
        this._moduleRegistry.initialize(this);

        // Purely a developer warning (no functional effect): nudge anyone using
        // the internal `dockview-core` package directly towards `dockview`.
        warnIfUsingCoreDirectly();

        this.popupService = new PopupService(this.element);
        this._api = new DockviewApi(this);

        // The shell always wraps the dockview element so edge groups can be
        // added at any time via addEdgeGroup() without re-parenting the DOM.
        this.disableResizing = true;
        this.element.remove();

        this._shellManager = new ShellManager(
            container,
            this.element,
            (w, h) => this._layoutFromShell(w, h),
            options.theme?.gap ?? 0,
            options.theme?.edgeGroupCollapsedSize
        );
        // The shell wraps the dockview element, so move the popup anchor
        // into the shell so overflow dropdowns in edge groups position correctly
        this.popupService.updateRoot(this._shellManager.element);
        this._shellThemeClassnames = new Classnames(this._shellManager.element);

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

        toggleClass(this.gridview.element, 'dv-dockview', true);
        toggleClass(this.element, 'dv-debug', !!options.debug);

        this.updateTheme();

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
            })
        );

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

                    this._onWillShowOverlay.fire(
                        new DockviewWillShowOverlayLocationEvent(event, {
                            kind: 'edge',
                            panel: undefined,
                            api: this._api,
                            group: undefined,
                            getData: getPanelData,
                        })
                    );
                }),
                rootDropTarget.onDrop((event) => {
                    const willDropEvent = new DockviewWillDropEvent({
                        nativeEvent: event.nativeEvent,
                        position: event.position,
                        panel: undefined,
                        api: this._api,
                        group: undefined,
                        getData: getPanelData,
                        kind: 'edge',
                    });

                    this._onWillDrop.fire(willDropEvent);

                    if (willDropEvent.defaultPrevented) {
                        return;
                    }

                    const data = getPanelData();

                    if (data) {
                        this.moveGroupOrPanel({
                            from: {
                                groupId: data.groupId,
                                panelId: data.panelId ?? undefined,
                            },
                            to: {
                                group: this.orthogonalize(event.position),
                                position: 'center',
                            },
                        });
                    } else {
                        this._onDidDrop.fire(
                            new DockviewDidDropEvent({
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

    override setVisible(panel: DockviewGroupPanel, visible: boolean): void {
        switch (panel.api.location.type) {
            case 'grid':
                super.setVisible(panel, visible);
                break;
            case 'edge':
                // Edge group visibility is managed via setEdgeGroupVisible
                break;
        }
    }

    private orthogonalize(
        position: Position,
        options?: GroupOptions
    ): DockviewGroupPanel {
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
                throw new Error(`dockview: unsupported position ${position}`);
        }
    }

    override updateOptions(options: Partial<DockviewComponentOptions>): void {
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

        if ('theme' in options) {
            this.updateTheme();
        }

        if (
            'createRightHeaderActionComponent' in options ||
            'createLeftHeaderActionComponent' in options ||
            'createPrefixHeaderActionComponent' in options
        ) {
            this.headerActionsService?.refreshAll();
        }

        if ('createWatermarkComponent' in options) {
            this._watermarkService?.refresh();
            for (const group of this.groups) {
                group.model.refreshWatermark();
            }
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

        this._layoutFromShell(this.gridview.width, this.gridview.height);
    }

    override layout(
        width: number,
        height: number,
        forceResize?: boolean | undefined
    ): void {
        if (this._shellManager && !this._inShellLayout) {
            this._shellManager.layout(width, height);
        } else {
            super.layout(width, height, forceResize);
        }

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
    ): DockviewGroupPanelApi {
        const service = assertModule(
            this._edgeGroupService,
            'EdgeGroup',
            'api.addEdgeGroup'
        );
        if (!service) {
            throw new Error(`dockview: EdgeGroup module is not registered`);
        }
        if (service.has(position)) {
            throw new Error(
                `dockview: edge group already exists at position '${position}'`
            );
        }

        return this.mutation('add', () => {
            const group = this.createGroup({ id: options.id });
            group.model.location = { type: 'edge', position };
            group.model.headerPosition = position;

            // Collapse when the group becomes empty
            const autoCollapseDisposable = group.model.onDidRemovePanel(() => {
                if (group.model.isEmpty) {
                    this.setEdgeGroupCollapsed(group, true);
                }
            });

            service.add(position, group, autoCollapseDisposable);
            this._onDidAddGroup.fire(group);

            this._shellManager!.addEdgeView(
                position,
                options,
                group as IEdgeGroupHost
            );

            return group.api;
        });
    }

    getEdgeGroup(
        position: EdgeGroupPosition
    ): DockviewGroupPanelApi | undefined {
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
                `dockview: no edge group exists at position '${position}'`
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

            // Remove from the shell splitview
            this._shellManager!.removeEdgeView(position);

            // Clean up service-tracked state + group itself
            service.remove(position);
            group.dispose();
            this._groups.delete(group.id);
            this._onDidRemoveGroup.fire(group);
        });
    }

    setEdgeGroupCollapsed(group: DockviewGroupPanel, collapsed: boolean): void {
        const position = this._edgeGroupService?.findPositionOf(group);
        if (!position) {
            return;
        }
        if (this._shellManager!.isEdgeGroupCollapsed(position) === collapsed) {
            // Skip the splitview resize on a no-op: with non-zero theme gap,
            // redundant resizeView calls accumulate rounding drift that
            // gradually shrinks the group.
            return;
        }
        this._shellManager!.setEdgeGroupCollapsed(position, collapsed);
        group.api._onDidCollapsedChange.fire({ isCollapsed: collapsed });
    }

    isEdgeGroupCollapsed(group: DockviewGroupPanel): boolean {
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

    getGroupPanel(id: string): IDockviewPanel | undefined {
        return this.panels.find((panel) => panel.id === id);
    }

    setActivePanel(panel: IDockviewPanel): void {
        panel.group.model.openPanel(panel);
        this.doSetGroupAndPanelActive(panel.group);
    }

    override moveToNext(options: MovementOptions = {}): void {
        if (!options.group) {
            if (!this.activeGroup) {
                return;
            }
            options.group = this.activeGroup;
        }

        if (options.includePanel && options.group) {
            if (
                options.group.activePanel !==
                options.group.panels[options.group.panels.length - 1]
            ) {
                options.group.model.moveToNext({ suppressRoll: true });
                return;
            }
        }

        const location = getGridLocation(options.group.element);
        const next = <DockviewGroupPanel>this.gridview.next(location)?.view;
        this.doSetGroupAndPanelActive(next);
    }

    override moveToPrevious(options: MovementOptions = {}): void {
        if (!options.group) {
            if (!this.activeGroup) {
                return;
            }
            options.group = this.activeGroup;
        }

        if (options.includePanel && options.group) {
            if (options.group.activePanel !== options.group.panels[0]) {
                options.group.model.moveToPrevious({ suppressRoll: true });
                return;
            }
        }

        const location = getGridLocation(options.group.element);
        const next = this.gridview.previous(location)?.view;
        if (next) {
            this.doSetGroupAndPanelActive(next as DockviewGroupPanel);
        }
    }

    /**
     * Serialize the current state of the layout
     *
     * @returns A JSON respresentation of the layout
     */
    toJSON(): SerializedDockview {
        const data = this.gridview.serialize();

        const panels = this.panels.reduce(
            (collection, panel) => {
                collection[panel.id] = panel.toJSON();
                return collection;
            },
            {} as { [key: string]: GroupviewPanelState }
        );

        const result: SerializedDockview = {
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
        data: SerializedDockview,
        options?: { reuseExistingPanels: boolean }
    ): void {
        // One 'load' transaction for the whole deserialization — the many
        // nested add/remove mutations join it via the depth counter.
        this.mutation('load', () => this._doFromJSON(data, options));
    }

    private _doFromJSON(
        data: SerializedDockview,
        options?: { reuseExistingPanels: boolean }
    ): void {
        const existingPanels = new Map<string, IDockviewPanel>();

        let tempGroup: DockviewGroupPanel | undefined;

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

            this.movingLock(() => {
                Array.from(existingPanels.values()).forEach((panel) => {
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

        this.clear();

        if (typeof data !== 'object' || data === null) {
            throw new Error(
                'dockview: serialized layout must be a non-null object'
            );
        }

        const { grid, panels, activeGroup } = data;

        if (grid.root.type !== 'branch' || !Array.isArray(grid.root.data)) {
            throw new Error('dockview: root must be of type branch');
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
                        'dockview: group id must be of type string'
                    );
                }

                const group = this.createGroup({
                    id,
                    locked: !!locked,
                    hideHeader: !!hideHeader,
                    headerPosition,
                });
                this._onDidAddGroup.fire(group);

                const createdPanels: IDockviewPanel[] = [];

                for (const child of views) {
                    /**
                     * Run the deserializer step seperately since this may fail to due corrupted external state.
                     * In running this section first we avoid firing lots of 'add' events in the event of a failure
                     * due to a corruption of input data.
                     */

                    const existingPanel = existingPanels.get(child);

                    if (tempGroup && existingPanel) {
                        this.movingLock(() => {
                            tempGroup!.model.removePanel(existingPanel);
                        });

                        createdPanels.push(existingPanel);
                        existingPanel.updateFromStateModel(panels[child]);
                    } else {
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

            if (data.edgeGroups) {
                this.deserializeEdgeGroups(data.edgeGroups, panels);
            }

            if (typeof activeGroup === 'string') {
                const panel = this.getPanel(activeGroup);
                if (panel) {
                    this.doSetGroupAndPanelActive(panel);
                }
            }

            // `gridview.deserialize()` rebuilds the grid without firing the
            // BaseGrid add events the watermark module reacts to, so the
            // watermark mounted during `clear()` would otherwise persist over
            // the restored layout. Re-evaluate now the layout is in place.
            this._watermarkService?.update();
        } catch (err) {
            console.error(
                'dockview: failed to deserialize layout. Reverting changes',
                err
            );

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
            this.clear();

            /**
             * even though we have cleaned-up we still want to inform the caller of their error
             * and we'll do this through re-throwing the original error since afterall you would
             * expect trying to load a corrupted layout to result in an error and not silently fail...
             */
            throw err;
        }

        // Force position updates for always visible panels after DOM layout is complete
        this.debouncedUpdateAllPositions();

        this._onDidLayoutFromJSON.fire();
    }

    private deserializeEdgeGroups(
        edgeGroups: SerializedEdgeGroups,
        panels: Record<string, GroupviewPanelState>
    ): void {
        const edgeService = assertModule(
            this._edgeGroupService,
            'EdgeGroup',
            'fromJSON edge restoration'
        );
        if (!edgeService) {
            return;
        }

        // Auto-create edge groups for positions in the serialized state that
        // don't already have a group registered (e.g. when fromJSON is called
        // before the user has called addEdgeGroup).
        for (const _position of [
            'top',
            'bottom',
            'left',
            'right',
        ] as EdgeGroupPosition[]) {
            const fixedData = edgeGroups[_position];
            if (fixedData && !edgeService.has(_position)) {
                const groupState = fixedData.group as
                    | GroupPanelViewState
                    | undefined;
                const id = groupState?.id ?? `${_position}-group`;
                this.addEdgeGroup(_position, { id });
            }
        }

        // Restore panel contents of edge groups
        for (const [position, edgeGroup] of edgeService.entries()) {
            const edgeData = edgeGroups[position];
            const groupState = edgeData?.group as
                | GroupPanelViewState
                | undefined;
            if (groupState) {
                const { views, activeView } = groupState;
                const createdPanels: IDockviewPanel[] = [];

                for (const panelId of views) {
                    if (panels[panelId]) {
                        const panel = this._deserializer.fromJSON(
                            panels[panelId],
                            edgeGroup
                        );
                        createdPanels.push(panel);
                    }
                }

                for (const panel of createdPanels) {
                    const isActive = activeView === panel.id;
                    edgeGroup.model.openPanel(panel, {
                        skipSetActive: !isActive,
                        skipSetGroupActive: true,
                    });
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
    }

    clear(): void {
        this.mutation('clear', () => this._doClear());
    }

    private _doClear(): void {
        const groups = Array.from(this._groups.values()).map((_) => _.value);

        const hasActiveGroup = !!this.activeGroup;

        for (const group of groups) {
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

        if (hasActiveGroup) {
            this.doSetGroupAndPanelActive(undefined);
        }

        this.gridview.clear();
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
    ): DockviewPanel {
        return this.mutation('add', () => this._doAddPanel(options));
    }

    private _doAddPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): DockviewPanel {
        if (this.panels.some((_) => _.id === options.id)) {
            throw new Error(
                `dockview: panel with id ${options.id} already exists`
            );
        }

        let referenceGroup: DockviewGroupPanel | undefined;

        const initial = {
            width: options.initialWidth,
            height: options.initialHeight,
        };

        let index: number | undefined;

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
                        `dockview: referencePanel '${referenceId}' does not exist`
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
                        `dockview: referenceGroup '${referenceId}' does not exist`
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
        }

        let panel: DockviewPanel;

        if (referenceGroup) {
            const target = toTarget(
                <Direction>options.position?.direction || 'within'
            );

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
                const group = this.createGroupAtLocation(
                    relativeLocation,
                    this.orientationAtLocation(relativeLocation) ===
                        Orientation.VERTICAL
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
        panel: IDockviewPanel,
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
        panel: IDockviewPanel,
        options: {
            removeEmptyGroup: boolean;
            skipDispose?: boolean;
            skipSetActiveGroup?: boolean;
        }
    ): void {
        const group = panel.group;

        if (!group) {
            throw new Error(
                `dockview: cannot remove panel ${panel.id}. it's missing a group.`
            );
        }

        group.model.removePanel(panel, {
            skipSetActiveGroup: options.skipSetActiveGroup,
        });

        if (!options.skipDispose) {
            panel.group.model.renderContainer.detatch(panel);
            panel.dispose();
        }

        if (group.size === 0 && options.removeEmptyGroup) {
            this.removeGroup(group, { skipActive: options.skipSetActiveGroup });
        }
    }

    createWatermarkComponent(): IWatermarkRenderer {
        if (this.options.createWatermarkComponent) {
            return this.options.createWatermarkComponent();
        }
        return new Watermark();
    }

    addGroup(options?: AddGroupOptions): DockviewGroupPanel {
        return this.mutation('add', () => this._doAddGroup(options));
    }

    private _doAddGroup(options?: AddGroupOptions): DockviewGroupPanel {
        if (options) {
            let referenceGroup: DockviewGroupPanel | undefined;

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
                        `dockview: reference panel ${referencePanelId} does not exist`
                    );
                }

                referenceGroup = this.findGroup(referencePanel);

                if (!referenceGroup) {
                    throw new Error(
                        `dockview: reference group for reference panel ${referencePanelId} does not exist`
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
                        `dockview: reference group ${referenceId} does not exist`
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

            const group = this.createGroup(options);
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
        group: DockviewGroupPanel,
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
    private disposeGroupRecord(group: DockviewGroupPanel): void {
        group.dispose();
        this._groups.delete(group.id);
        this._onDidRemoveGroup.fire(group);
    }

    /**
     * When `removed` was the active group, fall the active selection back to
     * the first remaining group (or clear it when none remain).
     */
    private activateFallbackGroupIfRemoved(
        removed: DockviewGroupPanel,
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
        group: DockviewGroupPanel,
        options?:
            | {
                  skipActive?: boolean;
                  skipDispose?: boolean;
              }
            | undefined
    ): DockviewGroupPanel {
        // Edge groups are permanent structural elements - never remove them from the layout
        if (this._edgeGroupService?.includes(group)) {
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
    private setGroupLocationToGrid(group: DockviewGroupPanel): void {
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
    mutation<T>(kind: DockviewLayoutMutationKind, func: () => T): T {
        const outer = this._mutationDepth === 0;
        const origin = this._origin;
        if (outer) {
            this._onWillMutateLayout.fire({ kind, origin });
        }
        this._mutationDepth++;
        try {
            return func();
        } finally {
            this._mutationDepth--;
            if (outer) {
                this._onDidMutateLayout.fire({ kind, origin });
            }
        }
    }

    /**
     * The origin of the operation currently in progress (`'user'` by default).
     * Read inside a `mutation()` or active-panel change to learn whether the
     * change was driven by application code (via the {@link DockviewApi}) or a
     * user gesture.
     */
    currentOrigin(): DockviewOrigin {
        return this._origin;
    }

    /**
     * Run `func` with the operation origin set to `origin`, restoring the
     * previous value afterwards. Used by the DockviewApi boundary to tag
     * programmatic operations as `'api'`, and by user-gesture handlers to tag
     * `'user'`. Only the outermost caller sets the origin — a nested call (or a
     * call made while a mutation is already in flight) keeps whatever the
     * enclosing operation established, so the trigger always wins.
     */
    withOrigin<T>(origin: DockviewOrigin, func: () => T): T {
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
            this._origin = previous;
        }
    }

    /**
     * Fire `onDidActivePanelChange` with the panel and the current operation
     * {@link DockviewOrigin}. Callers keep their own dedupe guards.
     */
    private fireActivePanelChange(panel: IDockviewPanel | undefined): void {
        this._onDidActivePanelChange.fire({ panel, origin: this._origin });
    }

    moveGroupOrPanel(options: MoveGroupOrPanelOptions): void {
        this.mutation('move', () => this._doMoveGroupOrPanel(options));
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
                `dockview: Failed to find group id ${sourceGroupId}`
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

            const removedPanel: IDockviewPanel | undefined = this.movingLock(
                () =>
                    sourceGroup.model.removePanel(sourceItemId, {
                        skipSetActive: false,
                        skipSetActiveGroup: true,
                    })
            );

            if (!removedPanel) {
                throw new Error(`dockview: No panel with id ${sourceItemId}`);
            }

            if (!options.keepEmptyGroups && sourceGroup.model.size === 0) {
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

            if (sourceGroup.size < 2) {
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
                    const removedPanel: IDockviewPanel | undefined =
                        this.movingLock(() =>
                            sourceGroup.model.removePanel(sourceItemId, {
                                skipSetActive: false,
                                skipSetActiveGroup: true,
                            })
                        );

                    if (!removedPanel) {
                        throw new Error(
                            `dockview: No panel with id ${sourceItemId}`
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
                const removedPanel: IDockviewPanel | undefined =
                    this.movingLock(() =>
                        sourceGroup.model.removePanel(sourceItemId, {
                            skipSetActive: false,
                            skipSetActiveGroup: true,
                        })
                    );

                if (!removedPanel) {
                    throw new Error(
                        `dockview: No panel with id ${sourceItemId}`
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

                this._onDidMovePanel.fire({
                    panel: removedPanel,
                    from: sourceGroup,
                });
            }
        }
    }

    private moveTabGroupToGroup(options: {
        sourceGroup: DockviewGroupPanel;
        tabGroupId: string;
        destinationGroup: DockviewGroupPanel;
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
                .filter((p): p is IDockviewPanel => p !== undefined)
        );

        if (removedPanels.length === 0) {
            return;
        }

        const addPanelsToGroup = (targetGroup: DockviewGroupPanel) => {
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

        let targetGroup: DockviewGroupPanel;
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
    override maximizeGroup(panel: DockviewGroupPanel): void {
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
        let source: DockviewGroupPanel = from;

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
            if (from.api.location.type === 'edge') {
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

    override doSetGroupActive(group: DockviewGroupPanel | undefined): void {
        super.doSetGroupActive(group);

        const activePanel = this.activePanel;

        if (
            !this._moving &&
            activePanel !== this._onDidActivePanelChange.value?.panel
        ) {
            this.fireActivePanelChange(activePanel);
        }
    }

    doSetGroupAndPanelActive(group: DockviewGroupPanel | undefined): void {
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

    createGroup(options?: GroupOptions): DockviewGroupPanel {
        options ??= {};

        let id = options?.id;

        if (id && this._groups.has(options.id!)) {
            console.warn(
                `dockview: Duplicate group id ${options?.id}. reassigning group id to avoid errors`
            );
            id = undefined;
        }

        if (!id) {
            id = this.nextGroupId.next();
            while (this._groups.has(id)) {
                id = this.nextGroupId.next();
            }
        }

        const view = new DockviewGroupPanel(this, id, options);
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
        group: DockviewGroupPanel
    ): DockviewPanel {
        const contentComponent = options.component;
        const tabComponent =
            options.tabComponent ?? this.options.defaultTabComponent;

        const view = new DockviewPanelModel(
            this,
            options.id,
            contentComponent,
            tabComponent
        );

        const panel = new DockviewPanel(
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
    ): DockviewGroupPanel {
        const group = this.createGroup(options);
        this.doAddGroup(group, location, size, gridview);
        this.setGroupLocationToGrid(group);
        return group;
    }

    private findGroup(panel: IDockviewPanel): DockviewGroupPanel | undefined {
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

    private updateTheme(): void {
        const theme = this._options.theme ?? themeAbyss;
        // Apply the theme class only to the shell so edge groups and the
        // main grid both inherit its CSS custom properties via the cascade.
        // Re-declaring it on `.dv-dockview` would block consumer overrides
        // set on the shell from reaching the dockview subtree.
        this._shellThemeClassnames?.setClassNames(theme.className);

        const gap = theme.gap ?? 0;
        this.gridview.margin = gap;
        this._shellManager?.updateTheme(
            gap,
            theme.edgeGroupCollapsedSize ?? 35
        );

        if (theme.dndOverlayBorder === undefined) {
            this.element.style.removeProperty('--dv-drag-over-border');
            this._shellManager?.element.style.removeProperty(
                '--dv-drag-over-border'
            );
        } else {
            this.element.style.setProperty(
                '--dv-drag-over-border',
                theme.dndOverlayBorder
            );
            this._shellManager?.element.style.setProperty(
                '--dv-drag-over-border',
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
        toggleClass(this.element, 'dv-tab-group-indicator-none', indicatorNone);
        if (this._shellManager) {
            toggleClass(
                this._shellManager.element,
                'dv-tab-group-indicator-none',
                indicatorNone
            );
        }

        // Re-render tab group indicators so the new tabGroupIndicator mode takes effect
        for (const group of this.groups) {
            group.model.updateTabGroups();
        }
    }
}
