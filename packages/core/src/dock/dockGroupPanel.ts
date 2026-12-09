import type { IFrameworkPart } from '../panel/types';
import type { DockComponent } from '../dock/dockComponent';
import type {
    GroupOptions,
    IDockGroupPanelModel,
    IHeader} from './dockGroupPanelModel';
import {
    DockGroupPanelModel
} from './dockGroupPanelModel';
import type {
    IGridviewPanel,
    Constraints} from '../gridview/gridviewPanel';
import {
    GridviewPanel
} from '../gridview/gridviewPanel';
import type { IDockPanel } from '../dock/dockPanel';
import type {
    DockGroupPanelApi} from '../api/dockGroupPanelApi';
import {
    DockGroupPanelApiImpl,
} from '../api/dockGroupPanelApi';

const MINIMUM_DOCK_GROUP_PANEL_WIDTH = 100;
const MINIMUM_DOCK_GROUP_PANEL_HEIGHT = 100;

export interface IDockGroupPanel extends IGridviewPanel<DockGroupPanelApi> {
    model: IDockGroupPanelModel;
    readonly size: number;
    readonly panels: IDockPanel[];
    readonly activePanel: IDockPanel | undefined;
}

export class DockGroupPanel
    extends GridviewPanel<DockGroupPanelApiImpl>
    implements IDockGroupPanel
{
    private readonly _model: DockGroupPanelModel;

    // Track explicitly set constraints to override panel constraints
    private readonly _explicitConstraints: Partial<Constraints> = {};

    // Pinned size while a sash drag is in progress (`lock.resize`).
    private _frozenSize: { width: number; height: number } | undefined;

    /**
     * Pin min and max to the given size, so sash drags leave the group
     * alone; `undefined` releases it. Set by the dock for the length of a
     * sash gesture.
     */
    setFrozenSize(size: { width: number; height: number } | undefined): void {
        this._frozenSize = size;
    }

    override get minimumWidth(): number {
        if (this._frozenSize) {
            return this._frozenSize.width;
        }
        // Check for explicitly set group constraint first
        if (typeof this._explicitConstraints.minimumWidth === 'number') {
            return this._explicitConstraints.minimumWidth;
        }

        const activePanelMinimumWidth = this.activePanel?.minimumWidth;
        if (typeof activePanelMinimumWidth === 'number') {
            return activePanelMinimumWidth;
        }
        return super.__minimumWidth();
    }

    override get minimumHeight(): number {
        if (this._frozenSize) {
            return this._frozenSize.height;
        }
        // Check for explicitly set group constraint first
        if (typeof this._explicitConstraints.minimumHeight === 'number') {
            return this._explicitConstraints.minimumHeight;
        }

        const activePanelMinimumHeight = this.activePanel?.minimumHeight;
        if (typeof activePanelMinimumHeight === 'number') {
            return activePanelMinimumHeight;
        }
        return super.__minimumHeight();
    }

    override get maximumWidth(): number {
        if (this._frozenSize) {
            return this._frozenSize.width;
        }
        // Check for explicitly set group constraint first
        if (typeof this._explicitConstraints.maximumWidth === 'number') {
            return this._explicitConstraints.maximumWidth;
        }

        const activePanelMaximumWidth = this.activePanel?.maximumWidth;
        if (typeof activePanelMaximumWidth === 'number') {
            return activePanelMaximumWidth;
        }
        return super.__maximumWidth();
    }

    override get maximumHeight(): number {
        if (this._frozenSize) {
            return this._frozenSize.height;
        }
        // Check for explicitly set group constraint first
        if (typeof this._explicitConstraints.maximumHeight === 'number') {
            return this._explicitConstraints.maximumHeight;
        }

        const activePanelMaximumHeight = this.activePanel?.maximumHeight;
        if (typeof activePanelMaximumHeight === 'number') {
            return activePanelMaximumHeight;
        }
        return super.__maximumHeight();
    }

    get panels(): IDockPanel[] {
        return this._model.panels;
    }

    get activePanel(): IDockPanel | undefined {
        return this._model.activePanel;
    }

    get size(): number {
        return this._model.size;
    }

    get model(): DockGroupPanelModel {
        return this._model;
    }

    get header(): IHeader {
        return this._model.header;
    }

    constructor(
        accessor: DockComponent,
        id: string,
        options: GroupOptions
    ) {
        super(
            id,
            'groupview_default',
            {
                minimumHeight:
                    options.constraints?.minimumHeight ??
                    MINIMUM_DOCK_GROUP_PANEL_HEIGHT,
                minimumWidth:
                    options.constraints?.minimumWidth ??
                    MINIMUM_DOCK_GROUP_PANEL_WIDTH,
                maximumHeight: options.constraints?.maximumHeight,
                maximumWidth: options.constraints?.maximumWidth,
            },
            new DockGroupPanelApiImpl(id, accessor)
        );

        this.api.initialize(this); // cannot use 'this' after after 'super' call

        this._model = new DockGroupPanelModel(
            this.element,
            accessor,
            id,
            options,
            this
        );

        this.addDisposables(
            this.model.onDidActivePanelChange((event) => {
                this.api._onDidActivePanelChange.fire(event);
            }),
            this.api.onDidConstraintsChangeInternal((event: any) => {
                // Track explicitly set constraints to override panel constraints
                // Extract numeric values from functions or values
                if (event.minimumWidth !== undefined) {
                    this._explicitConstraints.minimumWidth =
                        typeof event.minimumWidth === 'function'
                            ? event.minimumWidth()
                            : event.minimumWidth;
                }
                if (event.minimumHeight !== undefined) {
                    this._explicitConstraints.minimumHeight =
                        typeof event.minimumHeight === 'function'
                            ? event.minimumHeight()
                            : event.minimumHeight;
                }
                if (event.maximumWidth !== undefined) {
                    this._explicitConstraints.maximumWidth =
                        typeof event.maximumWidth === 'function'
                            ? event.maximumWidth()
                            : event.maximumWidth;
                }
                if (event.maximumHeight !== undefined) {
                    this._explicitConstraints.maximumHeight =
                        typeof event.maximumHeight === 'function'
                            ? event.maximumHeight()
                            : event.maximumHeight;
                }
            })
        );
    }

    override focus(): void {
        if (!this.api.isActive) {
            this.api.setActive();
        }
        super.focus();
    }

    initialize(): void {
        this._model.initialize();
    }

    override setActive(isActive: boolean): void {
        super.setActive(isActive);
        this.model.setActive(isActive);
    }

    override layout(width: number, height: number) {
        super.layout(width, height);
        this.model.layout(width, height);
    }

    getComponent(): IFrameworkPart {
        return this._model;
    }

    override toJSON(): any {
        return this.model.toJSON();
    }
}
