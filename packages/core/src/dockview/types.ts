import type { DockviewPanelApi } from '../api/dockviewPanelApi';
import type { PanelInitParameters, IPanel } from '../panel/types';
import type { DockviewApi } from '../api/component.api';
import type { Optional } from '../types';
import type { IDockviewGroupPanel } from './dockviewGroupPanel';
import type { DockviewPanelRenderer } from '../overlay/overlayRenderContainer';
import type { TabLocation } from './framework';

export interface HeaderPartInitParameters {
    title: string;
}

export interface GroupPanelPartInitParameters
    extends PanelInitParameters, HeaderPartInitParameters {
    api: DockviewPanelApi;
    containerApi: DockviewApi;
}

type RendererMethodOptionalList =
    | 'dispose'
    | 'update'
    | 'layout'
    | 'toJSON'
    | 'focus';

export interface TabPartInitParameters extends GroupPanelPartInitParameters {
    tabLocation: TabLocation;
}

export interface ITabRenderer extends Optional<
    Omit<IPanel, 'id'>,
    RendererMethodOptionalList
> {
    readonly element: HTMLElement;
    init(parameters: TabPartInitParameters): void;
}

export interface IContentRenderer extends Optional<
    Omit<IPanel, 'id'>,
    RendererMethodOptionalList
> {
    readonly element: HTMLElement;
    init(parameters: GroupPanelPartInitParameters): void;
    onShow?(): void;
    onHide?(): void;
}

// constructors

export interface IGroupPanelInitParameters
    extends PanelInitParameters, HeaderPartInitParameters {
    //
}

export interface GroupviewPanelState {
    id: string;
    contentComponent?: string;
    tabComponent?: string;
    title?: string;
    renderer?: DockviewPanelRenderer;
    params?: { [key: string]: any };
    minimumWidth?: number;
    minimumHeight?: number;
    maximumWidth?: number;
    maximumHeight?: number;
}
