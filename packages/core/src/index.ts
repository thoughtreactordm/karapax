export {
    getPanelData,
    PanelTransfer,
} from './dnd/dataTransfer';

/**
 * Events, Emitters and Disposables are very common concepts that many codebases will contain, however we need
 * to export them for dock framework packages to use.
 * To be a good citizen these are exported with a `Dock` prefix to prevent accidental use by others.
 */
export { Emitter as DockEmitter, Event as DockEvent } from './events';
export type { IDisposable as DockIDisposable } from './lifecycle';
export { MutableDisposable as DockMutableDisposable, CompositeDisposable as DockCompositeDisposable, Disposable as DockDisposable } from './lifecycle';

export type * from './panel/types';

export * from './splitview/splitview';
export type { SplitviewComponentOptions, PanelViewInitParameters, SplitviewOptions, SplitviewFrameworkOptions } from './splitview/options';
export { PROPERTY_KEYS_SPLITVIEW } from './splitview/options';

export * from './gridview/gridview';
export type { GridviewComponentOptions, GridviewOptions, GridviewFrameworkOptions } from './gridview/options';
export { PROPERTY_KEYS_GRIDVIEW } from './gridview/options';
export * from './gridview/baseComponentGridview';


export * from './dock/components/panel/content';
export * from './dock/components/tab/tab';
export type { DockGroupChangeEvent, DockGroupActivePanelChangeEvent, DockGroupLocation } from './dock/dockGroupPanelModel';
export { DockGroupPanelModel, DockDidDropEvent, DockWillDropEvent } from './dock/dockGroupPanelModel';
export type { DockTabGroupChangeEvent, DockTabGroupCollapsedChangeEvent, DockTabGroupPanelChangeEvent, DockGroupDropLocation } from './dock/events';
export { DockWillShowOverlayLocationEvent } from './dock/events';
export type {
    TabDragEvent,
    GroupDragEvent,
} from './dock/components/titlebar/tabsContainer';
export type * from './dock/types';
export * from './dock/dockGroupPanel';
export type {
    IGroupPanelBaseProps,
    IDockPanelHeaderProps,
    IDockPanelProps,
    IDockHeaderActionsProps,
    IGroupHeaderProps,
    DockReadyEvent,
    ITabGroupChipRenderer,
    IGroupDragGhostRenderer,
} from './dock/framework';

export * from './dock/options';
export * from './dock/theme';
export * from './dock/dockPanel';
export type {
    DockTabGroupColor,
    ITabGroup,
    SerializedTabGroup,
    TabGroupOptions,
} from './dock/tabGroup';
export type { DockTabGroupColorEntry } from './dock/tabGroupAccent';
export { DEFAULT_TAB_GROUP_COLORS, TabGroupColorPalette, applyTabGroupAccent, resolveTabGroupAccent } from './dock/tabGroupAccent';
export { DefaultTab } from './dock/components/tab/defaultTab';
export type { IPanelDeserializer } from './dock/deserializer';
export { DefaultDockDeserialzier } from './dock/deserializer';

export * from './dock/dockComponent';
export type {
    BatchOptions,
    DockActiveGroupChangeEvent,
    DockCommittedEvents,
    DockDidActivePanelChangeEvent,
    DockDidMaximizedGroupChangeEvent,
    DockDidMovePanelEvent,
    DockGroupEvent,
    DockPanelEvent,
    LayoutChangeEvent,
    LayoutChangeReason,
    WithReason,
} from './dock/transaction';
export type {
    EdgeGroupAutoHide,
    EdgeGroupAutoHideOptions,
    EdgeGroupOptions,
    EdgeGroupPosition,
    EdgeGroupReveal,
    SerializedEdgeGroup,
    SerializedEdgeGroups,
} from './dock/dockShell';
export type {
    DockInteractionEvent,
    DockInteractionKind,
    DockInteractionPanel,
    DockRect,
} from './dock/interactions';
export { IFRAME_SHIELD_CLASS, RESIZING_ATTRIBUTE } from './dock/interactions';
export type {
    DockPanelCover,
    DockPanelGeometryChangeEvent,
} from './dock/panelGeometry';
export * from './gridview/gridviewComponent';
export * from './splitview/splitviewComponent';

export * from './gridview/gridviewPanel';
export type { ISplitviewPanel } from './splitview/splitviewPanel';
export { SplitviewPanel } from './splitview/splitviewPanel';
export type * from './dock/types';
export type { Box, AnchorPosition, AnchoredBox } from './types';

export type { DockPanelRenderer } from './overlay/overlayRenderContainer';

export type { Position, MeasuredValue, DroptargetOverlayModel } from './dnd/droptarget';
export type { CompassKind } from './dnd/compass';
export type { DockCommandsApi, DockCommandInfo, DockCommandArg, CommandDirection } from './dock/commands';
export type { DockMoveModeState } from './dock/moveMode';
export { MOVE_MODE_ATTRIBUTE } from './dock/moveMode';
export { positionToDirection, directionToPosition } from './dnd/droptarget';

export type {
    FocusEvent,
    PanelDimensionChangeEvent,
    VisibilityEvent,
    ActiveEvent,
    PanelApi,
} from './api/panelApi';
export type {
    SizeEvent,
    GridviewPanelApi,
    GridConstraintChangeEvent,
} from './api/gridviewPanelApi';
export type {
    TitleEvent,
    RendererChangedEvent,
    PinnedChangeEvent,
    DockPanelApi,
    DockPanelMoveParams,
} from './api/dockPanelApi';
export type {
    PanelSizeEvent,
    PanelConstraintChangeEvent,
    SplitviewPanelApi,
} from './api/splitviewPanelApi';
export type {
    DockGroupPanelApi,
    DockGroupPanelLocationChangeEvent,
    DockGroupPanelCollapsedChangeEvent,
    DockGroupMoveParams,
} from './api/dockGroupPanelApi';
export type { CommonApi, DockGetTabGroupsOptions } from './api/component.api';
export { SplitviewApi, GridviewApi, DockApi } from './api/component.api';
export {
    createDock,
    createGridview,
    createSplitview,
} from './api/entryPoints';
export type { DockModule, ServiceCollection } from './dock/modules';
export { registerModules, getRegisteredModules, clearRegisteredModules, defineModule } from './dock/modules';
export type {
    IAccessibilityHost,
    IAccessibilityService,
    IAdvancedDnDHost,
    IAdvancedDnDService,
    IKeyboardDockingService,
    ITabGroupChipsHost,
    ITabGroupChipsService,
} from './dock/moduleContracts';
export { resolveMessages } from './dock/accessibilityMessages';
export { findRelativeZIndexParent } from './dom';
export type { IDragGhostSpec } from './dnd/backend';
export { LiveRegionModule } from './dock/liveRegionService';
