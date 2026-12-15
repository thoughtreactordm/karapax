import type {
    DockClearOptions,
    DockLayoutMutationEvent,
    GroupNavigationDirection,
    IDockComponent,
    SerializedDock,
} from '../dock/dockComponent';
import type {
    AddGroupOptions,
    AddPanelOptions,
    DockComponentOptions,
    DockDndOverlayEvent,
    DockHistoryApi,
    MovementOptions,
} from '../dock/options';
import type {
    BatchOptions,
    DockActiveGroupChangeEvent,
    DockDidActivePanelChangeEvent,
    DockDidMaximizedGroupChangeEvent,
    DockDidMovePanelEvent,
    DockGroupEvent,
    DockPanelEvent,
    LayoutChangeEvent,
    WithReason,
} from '../dock/transaction';
import type { Parameters } from '../panel/types';
import type { ZonePolicy } from '../dock/zones';
import type { DockCommandsApi } from '../dock/commands';
import type { DockInteractionEvent } from '../dock/interactions';
import type { DockPanelGeometryChangeEvent } from '../dock/panelGeometry';
import type { Direction } from '../gridview/baseComponentGridview';
import type {
    AddGridviewComponentOptions,
    IGridviewComponent,
    SerializedGridviewComponent,
} from '../gridview/gridviewComponent';
import type { IGridviewPanel } from '../gridview/gridviewPanel';

import type {
    AddSplitviewComponentOptions,
    ISplitviewComponent,
    SerializedSplitview,
} from '../splitview/splitviewComponent';
import type { IView, Orientation, Sizing } from '../splitview/splitview';
import type { ISplitviewPanel } from '../splitview/splitviewPanel';
import type {
    DockGroupPanel,
    IDockGroupPanel,
} from '../dock/dockGroupPanel';
import type { Event } from '../events';
import type { IDockPanel } from '../dock/dockPanel';
import type {
    GroupDragEvent,
    TabDragEvent,
} from '../dock/components/titlebar/tabsContainer';
import type {
    DockDidDropEvent,
    DockWillDropEvent,
} from '../dock/dockGroupPanelModel';
import type {
    DockWillShowOverlayLocationEvent,
    DockTabGroupChangeEvent,
    DockTabGroupCollapsedChangeEvent,
    DockTabGroupPanelChangeEvent,
} from '../dock/events';
import type { ITabGroup } from '../dock/tabGroup';
import type { DockTabGroupColorEntry } from '../dock/tabGroupAccent';
import type { SplitviewComponentOptions } from '../splitview/options';
import type { GridviewComponentOptions } from '../gridview/options';
import type { EdgeGroupPosition, EdgeGroupOptions } from '../dock/dockShell';
import type { DockGroupPanelApi } from './dockGroupPanelApi';

export interface CommonApi<T = any> {
    readonly height: number;
    readonly width: number;
    readonly onDidLayoutChange: Event<void | LayoutChangeEvent>;
    readonly onDidLayoutFromJSON: Event<void | LayoutChangeEvent>;
    focus(): void;
    layout(width: number, height: number): void;
    fromJSON(data: T): void;
    toJSON(): T;
    clear(): void;
    dispose(): void;
}

export class SplitviewApi implements CommonApi<SerializedSplitview> {
    /**
     * The minimum size  the component can reach where size is measured in the direction of orientation provided.
     */
    get minimumSize(): number {
        return this.component.minimumSize;
    }

    /**
     * The maximum size the component can reach where size is measured in the direction of orientation provided.
     */
    get maximumSize(): number {
        return this.component.maximumSize;
    }

    /**
     * Width of the component.
     */
    get width(): number {
        return this.component.width;
    }

    /**
     * Height of the component.
     */
    get height(): number {
        return this.component.height;
    }
    /**
     * The current number of panels.
     */
    get length(): number {
        return this.component.length;
    }

    /**
     * The current orientation of the component.
     */
    get orientation(): Orientation {
        return this.component.orientation;
    }

    /**
     * The list of current panels.
     */
    get panels(): ISplitviewPanel[] {
        return this.component.panels;
    }

    /**
     * Invoked after a layout is loaded through the `fromJSON` method.
     */
    get onDidLayoutFromJSON(): Event<void> {
        return this.component.onDidLayoutFromJSON;
    }

    /**
     * Invoked whenever any aspect of the layout changes.
     * If listening to this event it may be worth debouncing ouputs.
     */
    get onDidLayoutChange(): Event<void> {
        return this.component.onDidLayoutChange;
    }

    /**
     * Invoked when a view is added.
     */
    get onDidAddView(): Event<IView> {
        return this.component.onDidAddView;
    }

    /**
     * Invoked when a view is removed.
     */
    get onDidRemoveView(): Event<IView> {
        return this.component.onDidRemoveView;
    }

    constructor(private readonly component: ISplitviewComponent) {}

    /**
     * Removes an existing panel and optionally provide a `Sizing` method
     * for the subsequent resize.
     */
    removePanel(panel: ISplitviewPanel, sizing?: Sizing): void {
        this.component.removePanel(panel, sizing);
    }

    /**
     * Focus the component.
     */
    focus(): void {
        this.component.focus();
    }

    /**
     * Get the reference to a panel given it's `string` id.
     */
    getPanel(id: string): ISplitviewPanel | undefined {
        return this.component.getPanel(id);
    }

    /**
     * Layout the panel with a width and height.
     */
    layout(width: number, height: number): void {
        return this.component.layout(width, height);
    }

    /**
     * Add a new panel and return the created instance.
     */
    addPanel<T extends object = Parameters>(
        options: AddSplitviewComponentOptions<T>
    ): ISplitviewPanel {
        return this.component.addPanel(options);
    }

    /**
     * Move a panel given it's current and desired index.
     */
    movePanel(from: number, to: number): void {
        this.component.movePanel(from, to);
    }

    /**
     * Deserialize a layout to built a splitivew.
     */
    fromJSON(data: SerializedSplitview): void {
        this.component.fromJSON(data);
    }

    /** Serialize a layout */
    toJSON(): SerializedSplitview {
        return this.component.toJSON();
    }

    /**
     * Remove all panels and clear the component.
     */
    clear(): void {
        this.component.clear();
    }

    /**
     * Update configuratable options.
     */
    updateOptions(options: Partial<SplitviewComponentOptions>): void {
        this.component.updateOptions(options);
    }

    /**
     * Release resources and tear down the component. If a wrapper component
     * created this instance, let the wrapper dispose it instead.
     */
    dispose(): void {
        this.component.dispose();
    }
}

export class GridviewApi implements CommonApi<SerializedGridviewComponent> {
    /**
     * Width of the component.
     */
    get width(): number {
        return this.component.width;
    }

    /**
     * Height of the component.
     */
    get height(): number {
        return this.component.height;
    }

    /**
     * Minimum height of the component.
     */
    get minimumHeight(): number {
        return this.component.minimumHeight;
    }

    /**
     * Maximum height of the component.
     */
    get maximumHeight(): number {
        return this.component.maximumHeight;
    }

    /**
     * Minimum width of the component.
     */
    get minimumWidth(): number {
        return this.component.minimumWidth;
    }

    /**
     * Maximum width of the component.
     */
    get maximumWidth(): number {
        return this.component.maximumWidth;
    }

    /**
     * Invoked when any layout change occures, an aggregation of many events.
     */
    get onDidLayoutChange(): Event<void> {
        return this.component.onDidLayoutChange;
    }

    /**
     * Invoked when a panel is added. May be called multiple times when moving panels.
     */
    get onDidAddPanel(): Event<IGridviewPanel> {
        return this.component.onDidAddGroup;
    }

    /**
     * Invoked when a panel is removed. May be called multiple times when moving panels.
     */
    get onDidRemovePanel(): Event<IGridviewPanel> {
        return this.component.onDidRemoveGroup;
    }

    /**
     * Invoked when the active panel changes. May be undefined if no panel is active.
     */
    get onDidActivePanelChange(): Event<IGridviewPanel | undefined> {
        return this.component.onDidActiveGroupChange;
    }

    /**
     * Invoked after a layout is deserialzied using the `fromJSON` method.
     */
    get onDidLayoutFromJSON(): Event<void> {
        return this.component.onDidLayoutFromJSON;
    }

    /**
     * All panel objects.
     */
    get panels(): IGridviewPanel[] {
        return this.component.groups;
    }

    /**
     * Current orientation. Can be changed after initialization.
     */
    get orientation(): Orientation {
        return this.component.orientation;
    }

    set orientation(value: Orientation) {
        this.component.updateOptions({ orientation: value });
    }

    constructor(private readonly component: IGridviewComponent) {}

    /**
     *  Focus the component. Will try to focus an active panel if one exists.
     */
    focus(): void {
        this.component.focus();
    }

    /**
     * Force resize the component to an exact width and height. Read about auto-resizing before using.
     */
    layout(width: number, height: number, force = false): void {
        this.component.layout(width, height, force);
    }

    /**
     * Add a panel and return the created object.
     */
    addPanel<T extends object = Parameters>(
        options: AddGridviewComponentOptions<T>
    ): IGridviewPanel {
        return this.component.addPanel(options);
    }

    /**
     * Remove a panel given the panel object.
     */
    removePanel(panel: IGridviewPanel, sizing?: Sizing): void {
        this.component.removePanel(panel, sizing);
    }

    /**
     * Move a panel in a particular direction relative to another panel.
     */
    movePanel(
        panel: IGridviewPanel,
        options: { direction: Direction; reference: string; size?: number }
    ): void {
        this.component.movePanel(panel, options);
    }

    /**
     * Get a panel object given a `string` id. May return `undefined`.
     */
    getPanel(id: string): IGridviewPanel | undefined {
        return this.component.getPanel(id);
    }

    /**
     * Create a component from a serialized object.
     */
    fromJSON(data: SerializedGridviewComponent): void {
        return this.component.fromJSON(data);
    }

    /**
     * Create a serialized object of the current component.
     */
    toJSON(): SerializedGridviewComponent {
        return this.component.toJSON();
    }

    /**
     * Reset the component back to an empty and default state.
     */
    clear(): void {
        this.component.clear();
    }

    updateOptions(options: Partial<GridviewComponentOptions>) {
        this.component.updateOptions(options);
    }

    /**
     * Release resources and tear down the component. If a wrapper component
     * created this instance, let the wrapper dispose it instead.
     */
    dispose(): void {
        this.component.dispose();
    }
}

export interface DockGetTabGroupsOptions {
    groupId: string;
}

export class DockApi implements CommonApi<SerializedDock> {
    /**
     * The unique identifier for this instance. Used to manage scope of Drag'n'Drop events.
     */
    get id(): string {
        return this.component.id;
    }

    /**
     * Width of the component.
     */
    get width(): number {
        return this.component.width;
    }

    /**
     * Height of the component.
     */
    get height(): number {
        return this.component.height;
    }

    /**
     * Minimum height of the component.
     */
    get minimumHeight(): number {
        return this.component.minimumHeight;
    }

    /**
     * Maximum height of the component.
     */
    get maximumHeight(): number {
        return this.component.maximumHeight;
    }

    /**
     * Minimum width of the component.
     */
    get minimumWidth(): number {
        return this.component.minimumWidth;
    }

    /**
     * Maximum width of the component.
     */
    get maximumWidth(): number {
        return this.component.maximumWidth;
    }

    /**
     * Total number of groups.
     */
    get size(): number {
        return this.component.size;
    }

    /**
     * The active tab-group color palette. Reflects the configured
     * `tabGroupColors` option, or the built-in defaults when unset.
     * Useful for custom chip renderers that want to roll their own
     * picker UI.
     */
    get tabGroupColors(): readonly DockTabGroupColorEntry[] {
        return this.component.tabGroupColorPalette.entries();
    }

    /**
     * Whether the dock is frozen (see the `suspended` option). Change it with
     * `updateOptions({ suspended })`.
     */
    get suspended(): boolean {
        return this.component.suspended;
    }

    /**
     * Invoked synchronously when the dock is suspended or resumed.
     */
    get onDidSuspendedChange(): Event<boolean> {
        return this.component.onDidSuspendedChange;
    }

    /**
     * Total number of panels.
     */
    get totalPanels(): number {
        return this.component.totalPanels;
    }

    /**
     * Invoked when the active group changes. May be undefined if no group is active.
     */
    get onDidActiveGroupChange(): Event<DockActiveGroupChangeEvent> {
        return this.component.committed.onDidActiveGroupChange;
    }

    /**
     * Invoked when a group is added. Net of its transaction: a group added
     * and removed again inside one `batch()` is never reported.
     */
    get onDidAddGroup(): Event<DockGroupEvent> {
        return this.component.committed.onDidAddGroup;
    }

    /** Invoked when a group is removed (net of its transaction). */
    get onDidRemoveGroup(): Event<DockGroupEvent> {
        return this.component.committed.onDidRemoveGroup;
    }

    /**
     * Invoked when the active panel changes. The event carries the active
     * `panel` (may be undefined if no panel is active) and the
     * {@link DockOrigin} (`'user'` vs `'api'`) of the change.
     */
    get onDidActivePanelChange(): Event<DockDidActivePanelChangeEvent> {
        return this.component.committed.onDidActivePanelChange;
    }

    /**
     * Invoked when a panel is added. Net of its transaction, and delivered
     * once the layout is final, so `getPanel(event.panel.id)` works here. A
     * panel that only changes group is reported by `onDidMovePanel` instead.
     */
    get onDidAddPanel(): Event<DockPanelEvent> {
        return this.component.committed.onDidAddPanel;
    }

    /**
     * Invoked when a panel is removed (net of its transaction). Never runs
     * while `clear()`, `fromJSON()` or a `batch()` is still in progress. The
     * panel is disposed after this event has been delivered.
     */
    get onDidRemovePanel(): Event<DockPanelEvent> {
        return this.component.committed.onDidRemovePanel;
    }

    /** Invoked when a panel that already existed ends up in another group or position. */
    get onDidMovePanel(): Event<DockDidMovePanelEvent> {
        return this.component.committed.onDidMovePanel;
    }

    /**
     * Invoked after a layout is deserialzied using the `fromJSON` method.
     */
    get onDidLayoutFromJSON(): Event<LayoutChangeEvent> {
        return this.component.committed.onDidLayoutFromJSON;
    }

    /**
     * Invoked when any layout change occures, an aggregation of many events.
     */
    get onDidLayoutChange(): Event<LayoutChangeEvent> {
        return this.component.committed.onDidLayoutChange;
    }

    /**
     * Invoked when a Drag'n'Drop event occurs that the component was unable to handle. Exposed for custom Drag'n'Drop functionality.
     */
    get onDidDrop(): Event<DockDidDropEvent> {
        return this.component.onDidDrop;
    }

    /**
     * Invoked when a Drag'n'Drop event occurs but before dock handles it giving the user an opportunity to intecept and
     * prevent the event from occuring using the standard `preventDefault()` syntax.
     *
     * Preventing certain events may causes unexpected behaviours, use carefully.
     */
    get onWillDrop(): Event<DockWillDropEvent> {
        return this.component.onWillDrop;
    }

    /**
     * Fires before each top-level structural layout mutation (add / remove /
     * move / maximize / tab-group / pin / load / clear). Compound operations
     * (e.g. a drag) fire once. Pair with `onDidMutateLayout` to bracket a
     * change — useful for undo/redo, autosave and dirty-tracking.
     */
    get onWillMutateLayout(): Event<DockLayoutMutationEvent> {
        return this.component.onWillMutateLayout;
    }

    /** Fires after each top-level structural layout mutation. See `onWillMutateLayout`. */
    get onDidMutateLayout(): Event<DockLayoutMutationEvent> {
        return this.component.committed.onDidMutateLayout;
    }

    /**
     * Invoked before an overlay is shown indicating a drop target.
     *
     * Calling `event.preventDefault()` will prevent the overlay being shown and prevent
     * the any subsequent drop event.
     */
    get onWillShowOverlay(): Event<DockWillShowOverlayLocationEvent> {
        return this.component.onWillShowOverlay;
    }

    /**
     * Invoked before a group is dragged.
     *
     * Calling `event.nativeEvent.preventDefault()` will prevent the group drag starting.
     *
     */
    get onWillDragGroup(): Event<GroupDragEvent> {
        return this.component.onWillDragGroup;
    }

    /**
     * Invoked before a panel is dragged.
     *
     * Calling `event.nativeEvent.preventDefault()` will prevent the panel drag starting.
     */
    get onWillDragPanel(): Event<TabDragEvent> {
        return this.component.onWillDragPanel;
    }

    /**
     * A drag over the dock that no built-in target handles: a foreign drag
     * (custom MIME type, file) or a drag onto an edge. Call `event.accept()`
     * to show the drop overlays; the drop then arrives in `onDidDrop`.
     */
    get onUnhandledDragOver(): Event<DockDndOverlayEvent> {
        return this.component.onUnhandledDragOver;
    }

    /**
     * A drag (panel, group, or one from outside the dock) or a sash resize
     * started. `affected` lists the visible panels it can cover or move,
     * with their content rectangles. Hide what must not be covered (native
     * views, say) here and bring it back in {@link onDidEndInteraction}.
     */
    get onDidStartInteraction(): Event<DockInteractionEvent> {
        return this.component.onDidStartInteraction;
    }

    /**
     * The interaction ended. Fires exactly once per
     * {@link onDidStartInteraction}, however it ended: drop, Escape, a drop
     * outside the window, `pointercancel`, the window losing focus, a
     * `dragend` without a drop, or the dock being disposed.
     */
    get onDidEndInteraction(): Event<DockInteractionEvent> {
        return this.component.onDidEndInteraction;
    }

    /**
     * A panel's content rectangle (viewport CSS px), visibility or covering
     * layers changed. Fires after the layout pass, at most once per frame per
     * panel and only for panels that changed; not while suspended (one
     * catch-up event per changed panel on resume). The first subscriber gets
     * the current geometry of every panel.
     */
    get onDidPanelGeometryChange(): Event<DockPanelGeometryChangeEvent> {
        return this.component.onDidPanelGeometryChange;
    }

    /**
     * Invoked when a tab group is created in any group.
     */
    get onDidCreateTabGroup(): Event<WithReason<DockTabGroupChangeEvent>> {
        return this.component.committed.onDidCreateTabGroup;
    }

    /**
     * Invoked when a tab group is destroyed in any group.
     */
    get onDidDestroyTabGroup(): Event<WithReason<DockTabGroupChangeEvent>> {
        return this.component.committed.onDidDestroyTabGroup;
    }

    /**
     * Invoked when a panel is added to a tab group.
     */
    get onDidAddPanelToTabGroup(): Event<WithReason<DockTabGroupPanelChangeEvent>> {
        return this.component.committed.onDidAddPanelToTabGroup;
    }

    /**
     * Invoked when a panel is removed from a tab group.
     */
    get onDidRemovePanelFromTabGroup(): Event<WithReason<DockTabGroupPanelChangeEvent>> {
        return this.component.committed.onDidRemovePanelFromTabGroup;
    }

    /**
     * Invoked when a tab group's properties (label, color) change.
     */
    get onDidTabGroupChange(): Event<WithReason<DockTabGroupChangeEvent>> {
        return this.component.committed.onDidTabGroupChange;
    }

    /**
     * Invoked when a tab group is collapsed or expanded.
     */
    get onDidTabGroupCollapsedChange(): Event<WithReason<DockTabGroupCollapsedChangeEvent>> {
        return this.component.committed.onDidTabGroupCollapsedChange;
    }

    /**
     * All panel objects.
     */
    get panels(): IDockPanel[] {
        return this.component.panels;
    }

    /**
     * All group objects.
     */
    get groups(): DockGroupPanel[] {
        return this.component.groups;
    }

    /**
     * The nearest grid group in a spatial direction from `group`, comparing
     * group centre points — e.g. the group visually to the left. Floating and
     * popout groups are ignored. Returns `undefined` when there is no group in
     * that direction. Pair with `group.api.boundingBox` to build your own
     * spatial navigation.
     */
    adjacentGroupInDirection(
        group: IDockGroupPanel,
        direction: GroupNavigationDirection
    ): IDockGroupPanel | undefined {
        return this.component.adjacentGroupInDirection(
            <DockGroupPanel>group,
            direction
        );
    }

    /**
     *  Active panel object.
     */
    get activePanel(): IDockPanel | undefined {
        return this.component.activePanel;
    }

    /**
     * Active group object.
     */
    get activeGroup(): DockGroupPanel | undefined {
        return this.component.activeGroup;
    }

    constructor(private readonly component: IDockComponent) {}

    /**
     *  Focus the component. Will try to focus an active panel if one exists.
     */
    focus(): void {
        this.component.focus();
    }

    /**
     * Get a panel object given a `string` id. May return `undefined`.
     */
    getPanel(id: string): IDockPanel | undefined {
        return this.component.getGroupPanel(id);
    }

    /**
     * Force resize the component to an exact width and height. Read about auto-resizing before using.
     */
    layout(width: number, height: number, force = false): void {
        this.component.layout(width, height, force);
    }

    /**
     * Add a panel and return the created object.
     */
    addPanel<T extends object = Parameters>(
        options: AddPanelOptions<T>
    ): IDockPanel {
        return this.component.withOrigin('api', () =>
            this.component.addPanel(options)
        );
    }

    /**
     * Remove a panel given the panel object.
     */
    removePanel(panel: IDockPanel): void {
        this.component.withOrigin('api', () =>
            this.component.removePanel(panel)
        );
    }

    /**
     * Add a group and return the created object.
     */
    addGroup(options?: AddGroupOptions): DockGroupPanel {
        return this.component.addGroup(options);
    }

    /**
     * Close all groups and panels.
     */
    closeAllGroups(): void {
        return this.component.withOrigin('api', () =>
            this.component.closeAllGroups()
        );
    }

    /**
     * Remove a group and any panels within the group.
     */
    removeGroup(group: IDockGroupPanel): void {
        this.component.withOrigin('api', () =>
            this.component.removeGroup(<DockGroupPanel>group)
        );
    }

    /**
     * Get a group object given a `string` id. May return undefined.
     */
    getGroup(id: string): IDockGroupPanel | undefined {
        return this.component.getPanel(id);
    }

    /**
     * Create a component from a serialized object.
     */
    fromJSON(
        data: SerializedDock,
        options?: { reuseExistingPanels: boolean }
    ): void {
        this.component.withOrigin('api', () =>
            this.component.fromJSON(data, options)
        );
    }

    /**
     * Create a serialized object of the current component.
     */
    toJSON(): SerializedDock {
        return this.component.toJSON();
    }

    /**
     * Reset the component back to an empty and default state. Pinned tabs
     * are removed too, unless `options.keepPinned` is set: then they stay,
     * with the groups holding them.
     */
    clear(options?: DockClearOptions): void {
        this.component.withOrigin('api', () => this.component.clear(options));
    }

    /**
     * Run `fn` as one transaction. Changes inside `fn` apply straight away
     * (reads inside it see the in-progress layout), but no event fires until
     * `fn` returns. Then only the net changes are reported, in a fixed order
     * (panel removals, group removals, group additions, panel additions,
     * moves, active group, active panel, maximized group, one
     * `onDidLayoutChange`), each tagged with `options.reason` (`'api'` when
     * omitted).
     *
     * `fn` must be synchronous: do async work (loading a layout from disk,
     * say) before calling `batch`. A batch inside another joins the outer one
     * and takes its reason. If `fn` throws, the layout is put back as it was,
     * nothing is emitted and the error is rethrown. `onWill*` (veto) events
     * are skipped unless the reason is `'user'`.
     */
    batch<T>(fn: () => T, options?: BatchOptions): T {
        return this.component.withOrigin('api', () =>
            this.component.batch(fn, options)
        );
    }

    /**
     * Layout undo/redo. One step per committed change whose reason is
     * recorded (`user` and host-labelled batches by default; configure with
     * the `history` option). Undo and redo reuse live panels, so iframes and
     * `renderer: 'always'` content are not reloaded, and they leave changes
     * that were not recorded in place.
     */
    /**
     * Keyboard-first layout commands: spatial focus, move, split and
     * resize, group and tab cycling, maximize, rails, undo/redo, and a
     * registry for command palettes. Karapax binds no keys; the host does.
     * Each command runs as one transaction with reason `user`, so locks,
     * zone rules and undo apply, and returns whether it changed anything.
     */
    get commands(): DockCommandsApi {
        return this.component.commands;
    }

    get history(): DockHistoryApi {
        const history = this.component.history;
        const component = this.component;
        return {
            get canUndo() {
                return history.canUndo;
            },
            get canRedo() {
                return history.canRedo;
            },
            get depth() {
                return history.depth;
            },
            set depth(value: number) {
                history.depth = value;
            },
            onDidChange: history.onDidChange,
            undo: () => component.withOrigin('api', () => history.undo()),
            redo: () => component.withOrigin('api', () => history.redo()),
            clear: () => history.clear(),
        };
    }

    /**
     * Move the focus progmatically to the next panel or group.
     */
    moveToNext(options?: MovementOptions): void {
        this.component.withOrigin('api', () =>
            this.component.moveToNext(options)
        );
    }

    /**
     * Move the focus progmatically to the previous panel or group.
     */
    moveToPrevious(options?: MovementOptions): void {
        this.component.withOrigin('api', () =>
            this.component.moveToPrevious(options)
        );
    }

    maximizeGroup(panel: IDockPanel): void {
        this.component.withOrigin('api', () =>
            this.component.maximizeGroup(panel.group)
        );
    }

    hasMaximizedGroup(): boolean {
        return this.component.hasMaximizedGroup();
    }

    exitMaximizedGroup(): void {
        this.component.withOrigin('api', () =>
            this.component.exitMaximizedGroup()
        );
    }

    get onDidMaximizedGroupChange(): Event<DockDidMaximizedGroupChangeEvent> {
        return this.component.committed.onDidMaximizedGroupChange;
    }

    /**
     * Add an edge group at the given position. Returns the group panel API
     * for the newly created group. Throws if a group already exists there.
     */
    addEdgeGroup(
        position: EdgeGroupPosition,
        options: EdgeGroupOptions
    ): DockGroupPanelApi {
        return this.component.withOrigin('api', () =>
            this.component.addEdgeGroup(position, options)
        );
    }

    /**
     * Get the group panel API for an edge group at the given position.
     * Returns `undefined` if no edge group is configured at that position.
     */
    getEdgeGroup(
        position: EdgeGroupPosition
    ): DockGroupPanelApi | undefined {
        return this.component.getEdgeGroup(position);
    }

    /**
     * Set the visibility of an edge group.
     */
    setEdgeGroupVisible(position: EdgeGroupPosition, visible: boolean): void {
        this.component.setEdgeGroupVisible(position, visible);
    }

    /**
     * Check whether an edge group is currently visible.
     */
    isEdgeGroupVisible(position: EdgeGroupPosition): boolean {
        return this.component.isEdgeGroupVisible(position);
    }

    /**
     * Remove an edge group and reclaim its slot in the layout.
     * All panels inside the group are disposed. Throws if no group exists at position.
     */
    removeEdgeGroup(position: EdgeGroupPosition): void {
        this.component.withOrigin('api', () =>
            this.component.removeEdgeGroup(position)
        );
    }

    updateOptions(options: Partial<DockComponentOptions>) {
        this.component.updateOptions(options);
    }

    // === Zones (W1-17) ===

    /**
     * Add, replace or (with `undefined`) drop the policy for a zone.
     * Policies are code and are not saved in `toJSON`.
     */
    setZonePolicy(id: string, policy: ZonePolicy | undefined): void {
        this.component.setZonePolicy(id, policy);
    }

    /**
     * Remove every group and rail in the zone, with their panels. This is
     * the only way a protected zone goes away. The policy is kept.
     */
    removeZone(id: string): void {
        this.component.withOrigin('api', () => this.component.removeZone(id));
    }

    // === Tab Group API ===

    private _getGroupModel(groupId: string) {
        const group = this.component.getPanel(groupId);
        if (!group) {
            throw new Error(`karapax: group '${groupId}' not found`);
        }
        return group.model;
    }

    createTabGroup(options: {
        groupId: string;
        label?: string;
        color?: string;
        componentParams?: Record<string, unknown>;
    }): ITabGroup {
        const model = this._getGroupModel(options.groupId);
        return this.component.withOrigin('api', () =>
            model.createTabGroup({
                label: options.label,
                color: options.color,
                componentParams: options.componentParams,
            })
        );
    }

    dissolveTabGroup(options: { groupId: string; tabGroupId: string }): void {
        const model = this._getGroupModel(options.groupId);
        this.component.withOrigin('api', () =>
            model.dissolveTabGroup(options.tabGroupId)
        );
    }

    addPanelToTabGroup(options: {
        groupId: string;
        tabGroupId: string;
        panelId: string;
        index?: number;
    }): void {
        const model = this._getGroupModel(options.groupId);
        this.component.withOrigin('api', () =>
            model.addPanelToTabGroup(
                options.tabGroupId,
                options.panelId,
                options.index
            )
        );
    }

    removePanelFromTabGroup(options: {
        groupId: string;
        panelId: string;
    }): void {
        const model = this._getGroupModel(options.groupId);
        this.component.withOrigin('api', () =>
            model.removePanelFromTabGroup(options.panelId)
        );
    }

    getTabGroups(options: DockGetTabGroupsOptions): readonly ITabGroup[] {
        const model = this._getGroupModel(options.groupId);
        return model.getTabGroups();
    }

    getTabGroupForPanel(options: {
        groupId: string;
        panelId: string;
    }): ITabGroup | undefined {
        const model = this._getGroupModel(options.groupId);
        return model.getTabGroupForPanel(options.panelId);
    }

    moveTabGroup(options: {
        groupId: string;
        tabGroupId: string;
        index: number;
    }): void {
        const model = this._getGroupModel(options.groupId);
        model.moveTabGroup(options.tabGroupId, options.index);
    }

    /**
     * Release resources and tear down the component. If a wrapper component
     * created this instance, let the wrapper dispose it instead.
     */
    dispose(): void {
        this.component.dispose();
    }
}
