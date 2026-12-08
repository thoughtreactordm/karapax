/**
 * Service + host interfaces for the pluggable feature modules. Core references
 * only these interfaces — never a module's implementation — so each module is
 * decoupled from core and independently testable / removable. Keep this file
 * implementation-free.
 */
import type { IDisposable } from '../lifecycle';
import type { Event } from '../events';
import type { DroptargetOverlayModel, Position } from '../dnd/droptarget';
import type { IDragGhostSpec } from '../dnd/backend';
import type { DockApi } from '../api/component.api';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import type { DockComponentOptions } from './options';
import type {
    DockLayoutMutationEvent,
    GroupNavigationDirection,
} from './dockComponent';
import type { DockWillDropEvent } from './dockGroupPanelModel';
import type {
    GroupDragEvent,
    TabDragEvent,
} from './components/titlebar/tabsContainer';
import type {
    DockGroupDropLocation,
    DockTabGroupChangeEvent,
    DockTabGroupPanelChangeEvent,
    DockTabGroupCollapsedChangeEvent,
    DockWillShowOverlayLocationEvent,
} from './events';

// --- TabGroupChips ---

export interface ITabGroupChipsHost {
    readonly onDidAddGroup: Event<DockGroupPanel>;
    readonly onDidRemoveGroup: Event<DockGroupPanel>;

    fireDidCreateTabGroup(event: DockTabGroupChangeEvent): void;
    fireDidDestroyTabGroup(event: DockTabGroupChangeEvent): void;
    fireDidAddPanelToTabGroup(event: DockTabGroupPanelChangeEvent): void;
    fireDidRemovePanelFromTabGroup(
        event: DockTabGroupPanelChangeEvent
    ): void;
    fireDidTabGroupChange(event: DockTabGroupChangeEvent): void;
    fireDidTabGroupCollapsedChange(
        event: DockTabGroupCollapsedChangeEvent
    ): void;
}

export interface ITabGroupChipsService extends IDisposable {
    /**
     * Subscribe to the per-group tab-group events on the given group and
     * re-fire them on the host's component-level emitters. Returns a
     * disposable that detaches the subscriptions; intended to be bundled
     * into the per-group CompositeDisposable so cleanup happens when the
     * group is removed.
     */
    attachToGroup(group: DockGroupPanel): IDisposable;
}

// --- Accessibility ---

export interface IAccessibilityHost {
    /**
     * The outermost dock element (the shell, which also contains edge
     * groups). A getter — it must resolve to the shell once that exists, not
     * the inner gridview, or keydowns from edge groups are missed.
     */
    readonly rootElement: HTMLElement;
    readonly options: DockComponentOptions;
    readonly groups: DockGroupPanel[];
    readonly activeGroup: DockGroupPanel | undefined;
    readonly activePanel: IDockPanel | undefined;
    /**
     * The next / previous group in gridview (spatial) order, wrapping round —
     * the one piece of navigation that needs the grid internals. All other
     * focus logic lives in the service, using the public group API.
     */
    adjacentGroup(
        group: DockGroupPanel,
        reverse: boolean
    ): DockGroupPanel | undefined;
    /** The nearest grid group in a spatial direction — drives Alt+Arrow nav. */
    adjacentGroupInDirection(
        group: DockGroupPanel,
        direction: GroupNavigationDirection
    ): DockGroupPanel | undefined;
    /** Fires before / after a structural layout change — used to restore focus on close. */
    readonly onWillMutateLayout: Event<DockLayoutMutationEvent>;
    readonly onDidMutateLayout: Event<DockLayoutMutationEvent>;
    showDropPreview(group: DockGroupPanel, position: Position): IDisposable;
    announce(message: string): void;
    dockPanel(
        panel: IDockPanel,
        group: DockGroupPanel,
        position: Position
    ): void;
}

export interface IAccessibilityService extends IDisposable {}

/**
 * Marker for the advanced keyboard docking service (spatial group focus +
 * keyboard move mode). Self-driven; the component never calls into it.
 */
export interface IKeyboardDockingService extends IDisposable {}

// --- AdvancedDnD ---

export interface IAdvancedDnDHost {
    readonly options: DockComponentOptions;
    readonly api: DockApi;
    fireWillDragPanel(event: TabDragEvent): void;
    fireWillDragGroup(event: GroupDragEvent): void;
    fireWillDrop(event: DockWillDropEvent): void;
    fireWillShowOverlay(event: DockWillShowOverlayLocationEvent): void;
}

export interface IAdvancedDnDService extends IDisposable {
    dispatchWillDragPanel(event: TabDragEvent): void;
    dispatchWillDragGroup(event: GroupDragEvent): void;
    dispatchWillDrop(event: DockWillDropEvent): void;
    dispatchWillShowOverlay(event: DockWillShowOverlayLocationEvent): void;
    /**
     * Resolve the custom group drag ghost from
     * `createGroupDragGhostComponent`, or `undefined` when no factory is
     * configured (the caller then renders the default chip). Returning
     * `undefined` is also what happens when this module is absent.
     */
    buildGroupDragGhost(group: DockGroupPanel): IDragGhostSpec | undefined;
    /**
     * Resolve the app-supplied overlay model for a group drop target via the
     * `dropOverlayModel` option, or `undefined` to keep the target's default.
     */
    resolveOverlayModel(
        location: DockGroupDropLocation,
        group?: DockGroupPanel
    ): DroptargetOverlayModel | undefined;
    /**
     * Render the drop-preview overlay on a group at `position` — the same
     * overlay a mouse drag shows — without a live drag. Returns a disposable
     * that clears it. Used by keyboard docking so keyboard and mouse previews
     * are identical (single source of truth). Commit the move via the public
     * `api.moveGroupOrPanel({ to: { group, position } })`.
     */
    showPreviewOverlay(
        group: DockGroupPanel,
        position: Position
    ): IDisposable;
}
