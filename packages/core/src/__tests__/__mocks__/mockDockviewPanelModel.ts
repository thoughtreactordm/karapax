import type { IDockviewPanelModel } from '../../dockview/dockviewPanelModel';
import type { DockviewGroupPanel } from '../../dockview/dockviewGroupPanel';
import type {
    TabPartInitParameters,
    IContentRenderer,
    ITabRenderer,
} from '../../dockview/types';
import type { PanelUpdateEvent } from '../../panel/types';
import type { TabLocation } from '../../dockview/framework';

export class DockviewPanelModelMock implements IDockviewPanelModel {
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
        group: DockviewGroupPanel,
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
