import type { DockApi } from '../api/component.api';
import type { DockGroupPanelApi } from '../api/dockGroupPanelApi';
import type { DockPanelApi } from '../api/dockPanelApi';
import type { PanelParameters } from '../framwork';
import type { DockGroupPanel, IDockGroupPanel } from './dockGroupPanel';
import type { DockGroupLocation } from './dockGroupPanelModel';
import type { IDockPanel } from './dockPanel';
import type { DockHeaderPosition } from './options';
import type { ITabGroup } from './tabGroup';

export interface IGroupPanelBaseProps<
    T extends { [index: string]: any } = any,
> extends PanelParameters<T> {
    api: DockPanelApi;
    containerApi: DockApi;
}

export type TabLocation = 'header' | 'headerOverflow';

export type IDockPanelHeaderProps<
    T extends { [index: string]: any } = any,
> = IGroupPanelBaseProps<T> & { tabLocation: TabLocation };

export type IDockPanelProps<T extends { [index: string]: any } = any> =
    IGroupPanelBaseProps<T>;

export interface IDockHeaderActionsProps {
    api: DockGroupPanelApi;
    containerApi: DockApi;
    panels: IDockPanel[];
    activePanel: IDockPanel | undefined;
    isGroupActive: boolean;
    group: DockGroupPanel;
    headerPosition: DockHeaderPosition;
    location?: DockGroupLocation;
}

export interface IGroupHeaderProps {
    api: DockGroupPanelApi;
    containerApi: DockApi;
    group: IDockGroupPanel;
}

export interface DockReadyEvent {
    api: DockApi;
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
