import type { GroupviewPanelState } from './types';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import { DockPanel } from './dockPanel';
import type { DockComponent } from './dockComponent';
import { DockPanelModel } from './dockPanelModel';
import { DockApi } from '../api/component.api';

export interface IPanelDeserializer {
    fromJSON(
        panelData: GroupviewPanelState,
        group: DockGroupPanel
    ): IDockPanel;
}

// @deprecated
interface LegacyState extends GroupviewPanelState {
    view?: {
        tab?: { id: string };
        content: { id: string };
    };
}

export class DefaultDockDeserialzier implements IPanelDeserializer {
    constructor(private readonly accessor: DockComponent) {}

    public fromJSON(
        panelData: GroupviewPanelState,
        group: DockGroupPanel
    ): IDockPanel {
        const panelId = panelData.id;
        const params = panelData.params;
        const title = panelData.title;

        const viewData = (panelData as LegacyState).view!;

        const contentComponent = viewData
            ? viewData.content.id
            : (panelData.contentComponent ?? 'unknown');
        const tabComponent = viewData
            ? viewData.tab?.id
            : panelData.tabComponent;

        const view = new DockPanelModel(
            this.accessor,
            panelId,
            contentComponent,
            tabComponent
        );

        const panel = new DockPanel(
            panelId,
            contentComponent,
            tabComponent,
            this.accessor,
            new DockApi(this.accessor),
            group,
            view,
            {
                renderer: panelData.renderer,
                minimumWidth: panelData.minimumWidth,
                minimumHeight: panelData.minimumHeight,
                maximumWidth: panelData.maximumWidth,
                maximumHeight: panelData.maximumHeight,
                pinned: panelData.pinned === true,
            }
        );

        panel.init({
            title: title ?? panelId,
            params: params ?? {},
        });

        return panel;
    }
}
