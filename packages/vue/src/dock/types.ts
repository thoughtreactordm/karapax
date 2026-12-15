import type {
    DockApi,
    DockDidDropEvent,
    DockGroupLocation,
    DockGroupPanel,
    DockGroupPanelApi,
    DockHeaderPosition,
    DockOptions,
    DockPanelApi,
    DockWillDropEvent,
    IDockPanel,
    TabLocation,
} from '@karapax/core';
import type { VueComponent } from '../utils';

export interface VueProps {
    components?: Record<string, VueComponent>;
    tabComponents?: Record<string, VueComponent>;
    defaultTabComponent?: string | VueComponent;
    rightHeaderActionsComponent?: string | VueComponent;
    leftHeaderActionsComponent?: string | VueComponent;
    prefixHeaderActionsComponent?: string | VueComponent;
    tabGroupChipComponent?: string | VueComponent;
    groupDragGhostComponent?: string | VueComponent;
}

export interface DockReadyEvent {
    api: DockApi;
}

export type VueEvents = {
    ready: [event: DockReadyEvent];
    didDrop: [event: DockDidDropEvent];
    willDrop: [event: DockWillDropEvent];
};

export type IDockVueProps = DockOptions & VueProps;

/** The `params` prop a panel or tab component receives. */
export interface IGroupPanelBaseProps<
    T extends { [index: string]: any } = any,
> {
    params: T;
    api: DockPanelApi;
    containerApi: DockApi;
}

export type IDockPanelProps<T extends { [index: string]: any } = any> =
    IGroupPanelBaseProps<T>;

export type IDockPanelHeaderProps<
    T extends { [index: string]: any } = any,
> = IGroupPanelBaseProps<T> & { tabLocation: TabLocation };

/** The `params` prop a header actions component receives. */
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
