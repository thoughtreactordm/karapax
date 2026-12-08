import type { IDockPanelModel } from '../../dock/dockPanelModel';
import type { DockGroupPanel } from '../../dock/dockGroupPanel';
import type {
    TabPartInitParameters,
    IContentRenderer,
    ITabRenderer,
} from '../../dock/types';
import type { PanelUpdateEvent } from '../../panel/types';
import type { TabLocation } from '../../dock/framework';

export class DockPanelModelMock implements IDockPanelModel {
    constructor(
        readonly contentComponent: string,
        readonly content: IContentRenderer,
        readonly tabComponent: string,
        readonly tab: ITabRenderer
    ) {
        //
    }

    createTabRenderer(tabLocation: TabLocation): ITabRenderer {
        return this.tab;
    }

    init(params: TabPartInitParameters): void {
        //
    }

    updateParentGroup(
        group: DockGroupPanel,
        isPanelVisible: boolean
    ): void {
        //
    }

    update(event: PanelUpdateEvent): void {
        //
    }

    setTitle(title: string): void {
        //
    }

    layout(width: number, height: number): void {
        //
    }

    dispose(): void {
        //
    }
}
