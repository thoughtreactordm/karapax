import type { Direction } from '../gridview/baseComponentGridview';
import type { IGridView } from '../gridview/gridview';
import type { IContentRenderer, ITabRenderer } from './types';
import type { Parameters } from '../panel/types';
import type { DockGroupPanel } from './dockGroupPanel';
import type { DockMessages } from './accessibilityMessages';
export type { DockMessages } from './accessibilityMessages';
import type { PanelTransfer } from '../dnd/dataTransfer';
import type { IDisposable } from '../lifecycle';
import type { DroptargetOverlayModel, Position } from '../dnd/droptarget';
import type { DropOverlayStyle } from '../dnd/compass';
export type { DropOverlayStyle } from '../dnd/compass';
import type { GroupOptions } from './dockGroupPanelModel';
import type { DockGroupDropLocation } from './events';
import type { IDockPanel } from './dockPanel';
import type { DockPanelRenderer } from '../overlay/overlayRenderContainer';
import type {
    IGroupDragGhostRenderer,
    HeaderActionsInitParameters,
    ITabGroupChipRenderer,
} from './renderers';
import type { Constraints } from '../gridview/gridviewPanel';
import type { IAcceptableEvent } from '../events';
import { AcceptableEvent } from '../events';
import type { DockTheme } from './theme';
import type { ITabGroup } from './tabGroup';
import type { CspNonceProvider } from '../dom';
export type { CspNonceProvider };
import type { DockTabGroupColorEntry } from './tabGroupAccent';
import type { PlacementResolver, ZonePolicy } from './zones';
import type {
    MaximizedNavigation,
    SplitRequestEvent,
    SplitRequestResult,
} from './commands';

export interface IHeaderActionsRenderer extends IDisposable {
    readonly element: HTMLElement;
    init(params: HeaderActionsInitParameters): void;
}

export interface DropOverlayModelParams {
    /** Which of a group's drop targets the overlay is for. `'edge'` is shaped by `dndEdges`, not this option. */
    location: DockGroupDropLocation;
    /** The group the target belongs to, where known (tab / header_space / content). */
    group?: DockGroupPanel;
}

/** A layout change to be announced — see the `getAnnouncement` option. */
export interface LiveRegionEvent {
    /**
     * What changed: a panel was added (`'open'`) or removed (`'close'`); a
     * group was maximized (`'maximize'`) / restored (`'restore'`); a group
     * moved between an edge rail and the grid (`'dock'`); or a keyboard
     * command focused (`'focus'`) or moved (`'move'`) a panel. `panel` is
     * the affected panel — for group events, the group's active panel.
     */
    kind:
        | 'open'
        | 'close'
        | 'maximize'
        | 'restore'
        | 'dock'
        | 'focus'
        | 'move';
    panel: IDockPanel;
}

/** A resolved announcement handed to a custom `announcer`. */
export interface AnnouncementEvent {
    /** The (already localised) text to announce. */
    message: string;
    /** `'assertive'` interrupts the screen reader; `'polite'` waits for a pause. */
    politeness: 'polite' | 'assertive';
}

/**
 * Key bindings for {@link DockComponentOptions.keyboardNavigation}. Each
 * value is a string of `+`-separated parts, modifiers first, e.g. `'ctrl+]'`,
 * `'shift+f6'`. Recognised modifiers: `ctrl`, `shift`, `alt`, `meta` (alias
 * `cmd`). The final part is the `KeyboardEvent.key` to match, case-insensitively
 * (`']'`, `'f6'`, `'arrowleft'`).
 */
export interface DockKeybindings {
    /** Switch to the next tab in the focused group. Default `ctrl+]`. */
    nextTab: string;
    /** Switch to the previous tab in the focused group. Default `ctrl+[`. */
    prevTab: string;
    /** Move focus to the next group. Default `f6`. */
    focusNextGroup: string;
    /** Move focus to the previous group. Default `shift+f6`. */
    focusPrevGroup: string;
    /** Move focus from panel content to the focused group's tab strip. Default `ctrl+shift+\`. */
    focusTabs: string;
}

export interface KeyboardNavigationOptions {
    /** Override individual {@link DockKeybindings}; unset keys keep their defaults. */
    keymap?: Partial<DockKeybindings>;
}

export interface ViewFactoryData {
    content: string;
    tab?: string;
}

export type DockHeaderPosition = 'top' | 'bottom' | 'left' | 'right';

export type DockSpacing = 'flush' | 'spaced';

/** Gap used by `spacing: 'spaced'` when the theme does not set one. */
export const DEFAULT_SPACED_GAP = 8;

/**
 * `spacing` wins when set; otherwise a theme with a non-zero `gap` is
 * spaced and everything else is flush.
 */
export function resolveSpacing(options: {
    spacing?: DockSpacing;
    theme?: { gap?: number };
}): DockSpacing {
    return (
        options.spacing ?? ((options.theme?.gap ?? 0) > 0 ? 'spaced' : 'flush')
    );
}

/** The gap between groups in px: zero when flush, the theme gap when spaced. */
export function resolveGap(options: {
    spacing?: DockSpacing;
    theme?: { gap?: number };
}): number {
    if (resolveSpacing(options) === 'flush') {
        return 0;
    }
    return options.theme?.gap || DEFAULT_SPACED_GAP;
}
export type DockHeaderDirection = 'horizontal' | 'vertical';

export type DockDndStrategy = 'auto' | 'pointer' | 'html5';

export type {
    GroupLock,
    ZonePolicy,
    ZonePanel,
    PlacementContext,
    PlacementResult,
    PlacementResolver,
    PlacementTarget,
} from './zones';
import type { DockHistoryOptions } from './history';
export type {
    DockHistoryApi,
    DockHistoryChangeEvent,
    DockHistoryOptions,
} from './history';
export type {
    CommandDirection,
    CycleTabTarget,
    DockCommandArg,
    DockCommandInfo,
    DockCommandsApi,
    MaximizedNavigation,
    SplitCommandOptions,
    SplitMode,
    SplitPanelOptions,
    SplitRequestEvent,
    SplitRequestResult,
} from './commands';

export interface DockOptions {
    /**
     * Zone policies by zone label. A group joins a zone with
     * `addGroup({ zone })` or `group.api.setZone(zone)`, a rail with
     * `addEdgeGroup(position, { zone })`. Change one later with
     * `api.setZonePolicy(id, policy)`.
     */
    zones?: Record<string, ZonePolicy>;
    /**
     * Decides where a panel lands when `addPanel` gets no position, and
     * where a dropped panel goes. A result that breaks zone or lock rules
     * falls back to the default target, with a warning in dev builds.
     */
    placementResolver?: PlacementResolver;
    /**
     * Layout undo/redo, reached through `api.history`. Records `user`
     * changes and host-labelled batches by default; see
     * {@link DockHistoryOptions}.
     */
    history?: DockHistoryOptions;
    /**
     * What `api.commands.focus` and `cycleGroup` do while a group is
     * maximized: `'switch'` (default) maximizes the neighbour instead,
     * `'none'` does nothing, `'exit'` restores the layout first. `move`,
     * `moveGroup`, `split` and `resize` always do nothing while maximized.
     */
    maximizedNavigation?: MaximizedNavigation;
    /** Pixels `api.commands.resize` moves an edge by. Default `24`. */
    keyboardResizeStep?: number;
    /**
     * Fills the new group of a bare `api.commands.split` (one with no
     * `panel` or `mode`). Return panel options to create, `'empty'`,
     * `'move'` (the active tab moves out), or `undefined` for the fallback:
     * an empty group beside a group with one panel or none, otherwise a
     * move.
     */
    onSplitRequest?: (event: SplitRequestEvent) => SplitRequestResult;
    /**
     * Disable the auto-resizing which is controlled through a `ResizeObserver`.
     * Call `.layout(width, height)` to manually resize the container.
     */
    disableAutoResizing?: boolean;
    /**
     * Freeze the dock without tearing anything down, for workspaces that
     * stay mounted while another one is shown.
     *
     * While suspended the resize observers are disconnected, `layout()`
     * calls are remembered instead of applied and `onDidLayoutChange` is
     * held back. The DOM is not touched, so iframes and
     * `renderer: 'always'` content keep their state. Clearing the flag
     * reconnects the observers, runs one layout pass at the current size and
     * fires one `onDidLayoutChange` if anything changed meanwhile.
     *
     * One exception: a dock that has never had a size still takes its first
     * one, from a `layout()` call at a non-zero size or from its resize
     * observer, which stays connected until then. So a dock that starts
     * suspended and is filled in the background splits at its real size,
     * not at the empty grid's 100x100 minimum.
     */
    suspended?: boolean;
    /**
     * Cover every panel's content with a transparent layer while a drag or
     * sash resize is in progress, so iframes in panels can't swallow the
     * pointer. Off by default. It can't help with native views drawn above
     * the page (Electron `WebContentsView`); hide those from
     * `onDidStartInteraction` / `onDidEndInteraction`.
     */
    iframeShield?: boolean;
    hideBorders?: boolean;
    singleTabMode?: 'fullwidth' | 'default';
    nonce?: CspNonceProvider;
    defaultRenderer?: DockPanelRenderer;
    defaultHeaderPosition?: DockHeaderPosition;
    debug?: boolean;
    // #start dnd
    dndEdges?: false | DroptargetOverlayModel;
    disableDnd?: boolean;
    /**
     * Selects which drag-and-drop implementation is active.
     *
     * - `'auto'` (default): HTML5 drag-and-drop drives mouse drags; pointer
     *   events drive touch and pen drags. Matches the historical behaviour.
     * - `'pointer'`: pointer events drive every input type. Useful in
     *   environments where HTML5 drag-and-drop is unreliable (some Linux
     *   browsers, certain Safari versions, embedded webviews). Cross-window
     *   HTML5 drag and the HTML5 native drag image are not available in this
     *   mode.
     * - `'html5'`: HTML5 drag-and-drop only — disables touch / pen drag.
     */
    dndStrategy?: DockDndStrategy;
    /**
     * How a drop position is picked over a group's content and the layout's
     * outer edge.
     *
     * - `'regions'` (default): the inherited overlay; the position follows
     *   how close the pointer is to an edge.
     * - `'compass'`: a five-way indicator (center, left, right, top, bottom)
     *   over the hovered group, plus a target on each outer edge of the
     *   layout. The drop lands on the target under the pointer, and nowhere
     *   when the pointer is on none. Targets refused by zone rules or locks
     *   are not rendered. The elements are headless (`data-compass`,
     *   `data-compass-zone`, `data-hover`); the host styles them.
     *
     * Tab-strip drops are the same in both. Live through `updateOptions`.
     */
    dropOverlay?: DropOverlayStyle;
    // #end dnd
    locked?: boolean;
    className?: string;
    /**
     * Set to `emptyGroup` to keep one empty group in the grid when the last
     * panel is removed. By default the grid is left empty and the host app
     * renders its own empty state. Any group with no panels carries
     * `data-empty`, the hook for a placeholder inside it.
     */
    noPanelsOverlay?: 'emptyGroup';
    theme?: DockTheme;
    /**
     * Card geometry, exposed as `data-spacing` on the dock root.
     *
     * - `'flush'`: groups sit edge to edge (zero gap).
     * - `'spaced'`: groups are separate cards, `theme.gap` px apart
     *   (8px when the theme sets none).
     *
     * When unset, a theme with a non-zero `gap` is spaced and anything else
     * is flush. The resolved gap is also exposed as `--kx-gap` on the root.
     */
    spacing?: DockSpacing;
    disableTabsOverflowList?: boolean;
    /**
     * Factory to create custom tab group chip renderers.
     * If not provided, the default chip renderer is used.
     */
    createTabGroupChipComponent?: (
        tabGroup: ITabGroup
    ) => ITabGroupChipRenderer;
    /**
     * Factory to create the custom ghost element shown while dragging a
     * group of panels (the small floating chip that follows the cursor).
     *
     * If not provided, a default ghost rendering `"Multiple Panels (N)"`
     * is used. Supplying a factory replaces the entire default ghost,
     * enabling i18n / custom visuals.
     */
    createGroupDragGhostComponent?: (
        group: DockGroupPanel
    ) => IGroupDragGhostRenderer;
    /**
     * Shape the drop overlay shown over a group's drop targets — the tab
     * strip (`'tab'`), the header void space (`'header_space'`) and the
     * panel content area (`'content'`). Return a {@link DroptargetOverlayModel}
     * to override that target's default overlay (size, activation threshold,
     * small-element boundaries), or `undefined` to keep the default.
     *
     * `group` is provided where known (tab / header_space). The outer-layout
     * edge overlay is shaped by `dndEdges`, not this option, so `'edge'` is
     * not dispatched here.
     */
    dropOverlayModel?: (
        params: DropOverlayModelParams
    ) => DroptargetOverlayModel | undefined;
    /**
     * Built-in screen-reader announcements of layout changes (a visually-hidden
     * `aria-live` region narrating panel open/close etc.). On by default —
     * set to `false` to disable, e.g. when the host app provides its own
     * announcement system. Honoured live via `updateOptions`.
     */
    announcements?: boolean;
    /**
     * Localise or override the built-in announcement strings (the default
     * messages are English). Return a string to use it, `null` / `''` to
     * suppress that announcement, or `undefined` to keep the default. This is
     * how non-English apps translate announcements — core ships no message
     * catalog, only the default strings + this hook.
     */
    getAnnouncement?: (event: LiveRegionEvent) => string | null | undefined;
    /**
     * Route announcements to your own screen-reader infrastructure instead of
     * the built-in `aria-live` regions (e.g. an app-wide live region). When
     * set, dock hands you each {@link AnnouncementEvent} and writes nothing
     * to its own regions. `getAnnouncement` (localisation) still applies first.
     */
    announcer?: (event: AnnouncementEvent) => void;
    /**
     * Translate / override the strings dock speaks to assistive technology
     * — both the LiveRegion announcements and the keyboard-docking narration.
     * Provide any subset of {@link DockMessages}; unset entries keep the
     * English defaults. (`getAnnouncement` still applies first, per-event, for
     * announcements.)
     */
    messages?: Partial<DockMessages>;
    /**
     * Operate the dock with the keyboard. `true` enables the default bindings;
     * pass an object to override individual ones via `keymap`. Off by default
     * (opt-in while the feature matures). Enables:
     *
     * - **Switch tab** within the focused group — `Ctrl`+`]` / `Ctrl`+`[`.
     * - **Move focus between groups** — `F6` / `Shift`+`F6` (sequential) or
     *   `Ctrl`+`Shift`+arrow keys (spatial: focus the group in that direction).
     * - **Dock the active panel** without a mouse — `Ctrl`+`M` arms a two-phase
     *   move (arrows cycle the target group with a live drop preview +
     *   screen-reader narration, `Enter` docks, `Escape` cancels).
     *
     * Defaults avoid `Cmd`-based and browser-reserved combinations (e.g.
     * `Cmd`+`M` is the macOS minimise-window shortcut); use {@link keymap} to
     * rebind for your platform.
     */
    keyboardNavigation?: boolean | KeyboardNavigationOptions;
    /**
     * Replace the built-in tab group color palette with a user-defined list.
     *
     * Each entry has an `id` (stored on `tabGroup.color` and serialized),
     * a `value` (any CSS color expression — hex, rgb(), `var(...)`, etc.),
     * and an optional `label` shown in the context menu picker.
     *
     * If omitted, the default 9-color palette is used. The list fully
     * replaces the defaults — there is no merge.
     */
    tabGroupColors?: DockTabGroupColorEntry[];
    /**
     * Controls how dock applies tab group color accents.
     *
     * - `'palette'` (default): write `--kx-tab-group-color`, render the
     *   color picker, and apply built-in accent styling.
     * - `'off'`: opt out entirely. No `--kx-tab-group-color` is written,
     *   the color picker is suppressed, and chips/indicators render
     *   without the accent. The `tg.color` data field is preserved so
     *   custom chip renderers can still read it and roll their own visual.
     */
    tabGroupAccent?: 'palette' | 'off';
}

export type TabAnimation = 'smooth' | 'default';

export interface DockDndOverlayEvent extends IAcceptableEvent {
    /** Narrow with `instanceof DragEvent` before reading `dataTransfer`. */
    nativeEvent: DragEvent | PointerEvent;
    target: DockGroupDropLocation;
    position: Position;
    group?: DockGroupPanel;
    getData: () => PanelTransfer | undefined;
}

export class DockUnhandledDragOverEvent
    extends AcceptableEvent
    implements DockDndOverlayEvent
{
    constructor(
        readonly nativeEvent: DragEvent | PointerEvent,
        readonly target: DockGroupDropLocation,
        readonly position: Position,
        readonly getData: () => PanelTransfer | undefined,
        readonly group?: DockGroupPanel
    ) {
        super();
    }
}

export const PROPERTY_KEYS_DOCK: (keyof DockOptions)[] = (() => {
    /**
     * by readong the keys from an empty value object TypeScript will error
     * when we add or remove new properties to `DockOptions`
     */
    const properties: Record<keyof DockOptions, undefined> = {
        zones: undefined,
        placementResolver: undefined,
        history: undefined,
        maximizedNavigation: undefined,
        keyboardResizeStep: undefined,
        onSplitRequest: undefined,
        disableAutoResizing: undefined,
        suspended: undefined,
        iframeShield: undefined,
        hideBorders: undefined,
        singleTabMode: undefined,
        nonce: undefined,
        defaultRenderer: undefined,
        defaultHeaderPosition: undefined,
        debug: undefined,
        locked: undefined,
        disableDnd: undefined,
        dndStrategy: undefined,
        dropOverlay: undefined,
        className: undefined,
        noPanelsOverlay: undefined,
        dndEdges: undefined,
        theme: undefined,
        spacing: undefined,
        disableTabsOverflowList: undefined,
        createTabGroupChipComponent: undefined,
        createGroupDragGhostComponent: undefined,
        dropOverlayModel: undefined,
        announcements: undefined,
        getAnnouncement: undefined,
        announcer: undefined,
        messages: undefined,
        keyboardNavigation: undefined,
        tabGroupColors: undefined,
        tabGroupAccent: undefined,
    };

    return Object.keys(properties) as (keyof DockOptions)[];
})();

export interface CreateComponentOptions {
    /**
     * The unqiue identifer of the component
     */
    id: string;
    /**
     * The component name, this should determine what is rendered.
     */
    name: string;
}

export interface DockRendererOptions {
    defaultTabComponent?: string;
    createRightHeaderActionComponent?: (
        group: DockGroupPanel
    ) => IHeaderActionsRenderer;
    createLeftHeaderActionComponent?: (
        group: DockGroupPanel
    ) => IHeaderActionsRenderer;
    createPrefixHeaderActionComponent?: (
        group: DockGroupPanel
    ) => IHeaderActionsRenderer;
    createTabComponent?: (
        options: CreateComponentOptions
    ) => ITabRenderer | undefined;
    createComponent: (options: CreateComponentOptions) => IContentRenderer;
}

export type DockComponentOptions = DockOptions &
    DockRendererOptions;

export interface PanelOptions<P extends object = Parameters> {
    component: string;
    tabComponent?: string;
    params?: P;
    id: string;
    title?: string;
}

type RelativePanel = {
    direction?: Direction;
    referencePanel: string | IDockPanel;
    /**
     * The index to place the panel within a group, only applicable if the placement is within an existing group
     */
    index?: number;
};

type RelativeGroup = {
    direction?: Direction;
    referenceGroup: string | DockGroupPanel;
    /**
     * The index to place the panel within a group, only applicable if the placement is within an existing group
     */
    index?: number;
};

type AbsolutePosition = {
    direction: Omit<Direction, 'within'>;
};

export type AddPanelPositionOptions =
    | RelativePanel
    | RelativeGroup
    | AbsolutePosition;

export function isPanelOptionsWithPanel(
    data: AddPanelPositionOptions
): data is RelativePanel {
    if ((data as RelativePanel).referencePanel) {
        return true;
    }
    return false;
}

export function isPanelOptionsWithGroup(
    data: AddPanelPositionOptions
): data is RelativeGroup {
    if ((data as RelativeGroup).referenceGroup) {
        return true;
    }
    return false;
}

type AddPanelOptionsUnion = {
    position: AddPanelPositionOptions;
};

export type AddPanelOptions<P extends object = Parameters> = {
    params?: P;
    /**
     * The unique id for the panel
     */
    id: string;
    /**
     * The title for the panel which can be accessed within both the tab and component.
     *
     * If using the default tab renderer this title will be displayed in the tab.
     */
    title?: string;
    /**
     * The id of the component renderer
     */
    component: string;
    /**
     * The id of the tab componnet renderer
     */
    tabComponent?: string;
    /**
     * The rendering mode of the panel.
     *
     * This dictates what happens to the HTML of the panel when it is hidden.
     */
    renderer?: DockPanelRenderer;
    /**
     * If true then add the panel without setting it as the active panel.
     *
     * Defaults to `false` which forces newly added panels to become active.
     */
    inactive?: boolean;
    initialWidth?: number;
    initialHeight?: number;
} & Partial<AddPanelOptionsUnion> &
    Partial<Constraints>;

type AddGroupOptionsWithPanel = {
    referencePanel: string | IDockPanel;
    direction?: Omit<Direction, 'within'>;
};

type AddGroupOptionsWithGroup = {
    referenceGroup: string | DockGroupPanel;
    direction?: Omit<Direction, 'within'>;
};

export type AddGroupOptions = (
    | AddGroupOptionsWithGroup
    | AddGroupOptionsWithPanel
    | AbsolutePosition
) &
    GroupOptions;

export function isGroupOptionsWithPanel(
    data: AddGroupOptions
): data is AddGroupOptionsWithPanel {
    if ((data as AddGroupOptionsWithPanel).referencePanel) {
        return true;
    }
    return false;
}

export function isGroupOptionsWithGroup(
    data: AddGroupOptions
): data is AddGroupOptionsWithGroup {
    if ((data as AddGroupOptionsWithGroup).referenceGroup) {
        return true;
    }
    return false;
}

export interface MovementOptions2 {
    group?: IGridView;
}

export interface MovementOptions extends MovementOptions2 {
    includePanel?: boolean;
    group?: DockGroupPanel;
}
