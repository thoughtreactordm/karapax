/**
 * Renderer contracts for the dock's pluggable DOM parts. Each renderer owns
 * an `element` that the dock mounts; how that element gets its content is
 * up to the host.
 */
import type { DockApi } from '../api/component.api';
import type { DockGroupPanelApi } from '../api/dockGroupPanelApi';
import type { IDockGroupPanel } from './dockGroupPanel';
import type { ITabGroup } from './tabGroup';

export type TabLocation = 'header' | 'headerOverflow';

/** What a header actions renderer receives in `init`. */
export interface HeaderActionsInitParameters {
    api: DockGroupPanelApi;
    containerApi: DockApi;
    group: IDockGroupPanel;
}

export interface ITabGroupChipRenderer {
    readonly element: HTMLElement;
    init(params: { tabGroup: ITabGroup; api: DockApi }): void;
    update?(params: { tabGroup: ITabGroup }): void;
    dispose(): void;
}

export interface IGroupDragGhostRenderer {
    readonly element: HTMLElement;
    init(params: { group: IDockGroupPanel; api: DockApi }): void;
    dispose?(): void;
}
