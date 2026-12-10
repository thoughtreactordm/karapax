/**
 * Kleron compatibility contract checklist (W1-25).
 *
 * One row per item in `spec-architecture` section 5. `v6` is the name Kleron
 * uses today (dockview 6.6.x); `karapax` is the name Kleron's rewritten
 * layout layer uses. There is no compat shim: Kleron migrates directly onto
 * the `karapax` names.
 *
 * Each row's `id` must appear in at least one `contract('<id>', ...)` test in
 * this directory; `checklist.contract.spec.ts` fails otherwise, and also
 * fails if a section 5 item has no row.
 *
 * `note` records a difference Kleron has to act on. Payload-shape and
 * default differences between 6.6.x and 7.0.4 are audited separately by
 * W1-30 and will be added here as notes.
 */

export type ContractSurface =
    | 'core'
    | 'panel.api'
    | 'group.api'
    | 'edgeApi'
    | 'events';

export interface ContractItem {
    readonly id: string;
    readonly surface: ContractSurface;
    /** Name in dockview 6.6.x, as listed in spec section 5. */
    readonly v6: string;
    /** Name on the Karapax API. */
    readonly karapax: string;
    /** Where the member lives, for the migration guide. */
    readonly on: string;
    readonly note?: string;
}

function items<const T extends readonly ContractItem[]>(list: T): T {
    return list;
}

export const CONTRACT = items([
    // Core API (`DockApi`)
    { id: 'core.panels', surface: 'core', v6: 'panels', karapax: 'panels', on: 'DockApi' },
    { id: 'core.groups', surface: 'core', v6: 'groups', karapax: 'groups', on: 'DockApi' },
    { id: 'core.activePanel', surface: 'core', v6: 'activePanel', karapax: 'activePanel', on: 'DockApi' },
    { id: 'core.activeGroup', surface: 'core', v6: 'activeGroup', karapax: 'activeGroup', on: 'DockApi' },
    { id: 'core.getPanel', surface: 'core', v6: 'getPanel', karapax: 'getPanel', on: 'DockApi' },
    {
        id: 'core.addPanel',
        surface: 'core',
        v6: 'addPanel',
        karapax: 'addPanel',
        on: 'DockApi',
        note: "Includes `renderer: 'always'`: the content stays mounted (in a `.kx-render-overlay`) while its tab is hidden.",
    },
    { id: 'core.removePanel', surface: 'core', v6: 'removePanel', karapax: 'removePanel', on: 'DockApi' },
    { id: 'core.addGroup', surface: 'core', v6: 'addGroup', karapax: 'addGroup', on: 'DockApi' },
    {
        id: 'core.addEdgeGroup',
        surface: 'core',
        v6: 'addEdgeGroup',
        karapax: 'addEdgeGroup',
        on: 'DockApi',
        note: 'Rails remove themselves when their last panel leaves (`removeWhenEmpty`, on by default; W1-16).',
    },
    { id: 'core.removeEdgeGroup', surface: 'core', v6: 'removeEdgeGroup', karapax: 'removeEdgeGroup', on: 'DockApi' },
    { id: 'core.getEdgeGroup', surface: 'core', v6: 'getEdgeGroup', karapax: 'getEdgeGroup', on: 'DockApi' },
    { id: 'core.maximizeGroup', surface: 'core', v6: 'maximizeGroup', karapax: 'maximizeGroup', on: 'DockApi' },
    { id: 'core.exitMaximizedGroup', surface: 'core', v6: 'exitMaximizedGroup', karapax: 'exitMaximizedGroup', on: 'DockApi' },
    { id: 'core.hasMaximizedGroup', surface: 'core', v6: 'hasMaximizedGroup', karapax: 'hasMaximizedGroup', on: 'DockApi' },
    { id: 'core.moveToNext', surface: 'core', v6: 'moveToNext', karapax: 'moveToNext', on: 'DockApi' },
    { id: 'core.moveToPrevious', surface: 'core', v6: 'moveToPrevious', karapax: 'moveToPrevious', on: 'DockApi' },
    { id: 'core.clear', surface: 'core', v6: 'clear', karapax: 'clear', on: 'DockApi' },
    { id: 'core.toJSON', surface: 'core', v6: 'toJSON', karapax: 'toJSON', on: 'DockApi' },
    {
        id: 'core.fromJSON',
        surface: 'core',
        v6: 'fromJSON',
        karapax: 'fromJSON',
        on: 'DockApi',
        note: 'Runs as one transaction: listeners see the final layout, with reason `restore` (W1-14).',
    },
    {
        id: 'core.positionToDirection',
        surface: 'core',
        v6: 'positionToDirection',
        karapax: 'positionToDirection',
        on: "module export of '@karapax/core'",
    },

    // `panel.api` (`DockPanelApi`)
    { id: 'panel.api.id', surface: 'panel.api', v6: 'id', karapax: 'id', on: 'DockPanelApi' },
    {
        id: 'panel.api.title',
        surface: 'panel.api',
        v6: 'title',
        karapax: 'title',
        on: 'DockPanelApi',
        note: 'Typed `string | undefined`, but a panel added without a title reports its id.',
    },
    { id: 'panel.api.renderer', surface: 'panel.api', v6: 'renderer', karapax: 'renderer', on: 'DockPanelApi' },
    { id: 'panel.api.setActive', surface: 'panel.api', v6: 'setActive', karapax: 'setActive', on: 'DockPanelApi' },
    { id: 'panel.api.setTitle', surface: 'panel.api', v6: 'setTitle', karapax: 'setTitle', on: 'DockPanelApi' },
    { id: 'panel.api.updateParameters', surface: 'panel.api', v6: 'updateParameters', karapax: 'updateParameters', on: 'DockPanelApi' },
    { id: 'panel.api.moveTo', surface: 'panel.api', v6: 'moveTo', karapax: 'moveTo', on: 'DockPanelApi' },
    {
        id: 'panel.api.close',
        surface: 'panel.api',
        v6: 'close',
        karapax: 'close',
        on: 'DockPanelApi',
        note: "Reports reason `'api'`. A custom tab close button that should count as a user change (and be undoable) calls `containerApi.batch(() => api.close(), { reason: 'user' })`.",
    },
    { id: 'panel.api.setRenderer', surface: 'panel.api', v6: 'setRenderer', karapax: 'setRenderer', on: 'DockPanelApi' },
    { id: 'panel.api.onDidTitleChange', surface: 'panel.api', v6: 'onDidTitleChange', karapax: 'onDidTitleChange', on: 'DockPanelApi' },

    // `group.api` (`DockGroupPanelApi`)
    { id: 'group.api.id', surface: 'group.api', v6: 'id', karapax: 'id', on: 'DockGroupPanelApi' },
    {
        id: 'group.api.location',
        surface: 'group.api',
        v6: 'location',
        karapax: 'location',
        on: 'DockGroupPanelApi',
        note: "`location.type` is `'grid'` or `'edge'` only; `'floating'` and `'popout'` are gone.",
    },
    { id: 'group.api.width', surface: 'group.api', v6: 'width', karapax: 'width', on: 'DockGroupPanelApi' },
    { id: 'group.api.height', surface: 'group.api', v6: 'height', karapax: 'height', on: 'DockGroupPanelApi' },
    { id: 'group.api.isActive', surface: 'group.api', v6: 'isActive', karapax: 'isActive', on: 'DockGroupPanelApi' },
    { id: 'group.api.setConstraints', surface: 'group.api', v6: 'setConstraints', karapax: 'setConstraints', on: 'DockGroupPanelApi' },
    {
        id: 'group.api.expand',
        surface: 'group.api',
        v6: 'expand',
        karapax: 'expand',
        on: 'DockGroupPanelApi',
        note: 'Acts on edge groups only; a no-op on grid groups.',
    },

    // `edgeApi` (what `addEdgeGroup` / `getEdgeGroup` return: `DockGroupPanelApi`)
    { id: 'edgeApi.id', surface: 'edgeApi', v6: 'id', karapax: 'id', on: 'DockGroupPanelApi (edge)' },
    {
        id: 'edgeApi.isCollapsed',
        surface: 'edgeApi',
        v6: 'isCollapsed',
        karapax: 'isCollapsed',
        on: 'DockGroupPanelApi (edge)',
        note: 'A method, `isCollapsed()`, not a property.',
    },
    { id: 'edgeApi.expand', surface: 'edgeApi', v6: 'expand', karapax: 'expand', on: 'DockGroupPanelApi (edge)' },
    { id: 'edgeApi.collapse', surface: 'edgeApi', v6: 'collapse', karapax: 'collapse', on: 'DockGroupPanelApi (edge)' },

    // Events (`DockApi`)
    { id: 'events.onWillDragPanel', surface: 'events', v6: 'onWillDragPanel', karapax: 'onWillDragPanel', on: 'DockApi' },
    { id: 'events.onWillDragGroup', surface: 'events', v6: 'onWillDragGroup', karapax: 'onWillDragGroup', on: 'DockApi' },
    { id: 'events.onWillShowOverlay', surface: 'events', v6: 'onWillShowOverlay', karapax: 'onWillShowOverlay', on: 'DockApi' },
    {
        id: 'events.onUnhandledDragOver',
        surface: 'events',
        v6: 'onUnhandledDragOverEvent',
        karapax: 'onUnhandledDragOver',
        on: 'DockApi',
        note: 'Renamed upstream in v7; no alias. Kleron switches to `onUnhandledDragOver`.',
    },
    { id: 'events.onDidDrop', surface: 'events', v6: 'onDidDrop', karapax: 'onDidDrop', on: 'DockApi' },
    {
        id: 'events.onDidAddPanel',
        surface: 'events',
        v6: 'onDidAddPanel',
        karapax: 'onDidAddPanel',
        on: 'DockApi',
        note: 'Payload is `{ panel, reason }` and is net of its transaction (W1-14).',
    },
    {
        id: 'events.onDidRemovePanel',
        surface: 'events',
        v6: 'onDidRemovePanel',
        karapax: 'onDidRemovePanel',
        on: 'DockApi',
        note: 'Payload is `{ panel, reason }` and is net of its transaction (W1-14).',
    },
    {
        id: 'events.onDidAddGroup',
        surface: 'events',
        v6: 'onDidAddGroup',
        karapax: 'onDidAddGroup',
        on: 'DockApi',
        note: 'Payload is `{ group, reason }` (W1-14).',
    },
    {
        id: 'events.onDidRemoveGroup',
        surface: 'events',
        v6: 'onDidRemoveGroup',
        karapax: 'onDidRemoveGroup',
        on: 'DockApi',
        note: 'Payload is `{ group, reason }` (W1-14).',
    },
    {
        id: 'events.onDidActivePanelChange',
        surface: 'events',
        v6: 'onDidActivePanelChange',
        karapax: 'onDidActivePanelChange',
        on: 'DockApi',
        note: "Payload is `{ panel, origin, reason }`; `origin` is `'user'` or `'api'`.",
    },
    {
        id: 'events.onDidActiveGroupChange',
        surface: 'events',
        v6: 'onDidActiveGroupChange',
        karapax: 'onDidActiveGroupChange',
        on: 'DockApi',
        note: 'Payload is `{ group, reason }` (W1-14).',
    },
    {
        id: 'events.onDidMaximizedGroupChange',
        surface: 'events',
        v6: 'onDidMaximizedGroupChange',
        karapax: 'onDidMaximizedGroupChange',
        on: 'DockApi',
    },
    {
        id: 'events.onDidLayoutChange',
        surface: 'events',
        v6: 'onDidLayoutChange',
        karapax: 'onDidLayoutChange',
        on: 'DockApi',
        note: 'Fires once per transaction, with `{ reason }` (W1-14).',
    },
] as const);

export type ContractId = (typeof CONTRACT)[number]['id'];
