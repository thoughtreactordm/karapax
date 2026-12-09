import type { DockApi } from '../api/component.api';
import type {
    DockPanelApi} from '../api/dockPanelApi';
import {
    DockPanelApiImpl,
} from '../api/dockPanelApi';
import type { GroupviewPanelState, IGroupPanelInitParameters } from './types';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable } from '../lifecycle';
import type { IPanel, PanelUpdateEvent, Parameters } from '../panel/types';
import type { IDockPanelModel } from './dockPanelModel';
import type { DockComponent } from './dockComponent';
import type { DockPanelRenderer } from '../overlay/overlayRenderContainer';
import { WillFocusEvent } from '../api/panelApi';
import type { Constraints } from '../gridview/gridviewPanel';

export interface IDockPanel extends IDisposable, IPanel {
    readonly view: IDockPanelModel;
    readonly group: DockGroupPanel;
    readonly api: DockPanelApi;
    readonly title: string | undefined;
    readonly params: Parameters | undefined;
    /** Whether the tab is pinned (see `api.setPinned`). */
    readonly pinned: boolean;
    readonly minimumWidth?: number;
    readonly minimumHeight?: number;
    readonly maximumWidth?: number;
    readonly maximumHeight?: number;
    updateParentGroup(
        group: DockGroupPanel,
        options?: { skipSetActive?: boolean }
    ): void;
    updateFromStateModel(state: GroupviewPanelState): void;
    /**
     * Set the pin flag only. The group model owns the tab order and calls
     * this; use `api.setPinned` to pin a tab.
     */
    setPinnedFlag(pinned: boolean): void;
    init(params: IGroupPanelInitParameters): void;
    toJSON(): GroupviewPanelState;
    setTitle(title: string): void;
    update(event: PanelUpdateEvent): void;
    runEvents(): void;
}

export class DockPanel
    extends CompositeDisposable
    implements IDockPanel
{
    readonly api: DockPanelApiImpl;

    private _group: DockGroupPanel;
    private _params?: Parameters;
    private _title: string | undefined;
    private _renderer: DockPanelRenderer | undefined;
    private _pinned: boolean;

    private _minimumWidth: number | undefined;
    private _minimumHeight: number | undefined;
    private _maximumWidth: number | undefined;
    private _maximumHeight: number | undefined;

    get params(): Parameters | undefined {
        return this._params;
    }

    get title(): string | undefined {
        return this._title;
    }

    get pinned(): boolean {
        return this._pinned;
    }

    get group(): DockGroupPanel {
        return this._group;
    }

    get renderer(): DockPanelRenderer {
        return this._renderer ?? this.accessor.renderer;
    }

    get minimumWidth(): number | undefined {
        return this._minimumWidth;
    }

    get minimumHeight(): number | undefined {
        return this._minimumHeight;
    }

    get maximumWidth(): number | undefined {
        return this._maximumWidth;
    }

    get maximumHeight(): number | undefined {
        return this._maximumHeight;
    }

    constructor(
        public readonly id: string,
        component: string,
        tabComponent: string | undefined,
        private readonly accessor: DockComponent,
        private readonly containerApi: DockApi,
        group: DockGroupPanel,
        readonly view: IDockPanelModel,
        options: { renderer?: DockPanelRenderer; pinned?: boolean } &
            Partial<Constraints>
    ) {
        super();
        this._renderer = options.renderer;
        this._pinned = !!options.pinned;
        this._group = group;
        this._minimumWidth = options.minimumWidth;
        this._minimumHeight = options.minimumHeight;
        this._maximumWidth = options.maximumWidth;
        this._maximumHeight = options.maximumHeight;

        this.api = new DockPanelApiImpl(
            this,
            this._group,
            accessor,
            component,
            tabComponent
        );

        this.addDisposables(
            this.api.onActiveChange(() => {
                accessor.setActivePanel(this);
            }),
            this.api.onDidSizeChange((event) => {
                // forward the resize event to the group since if you want to resize a panel
                // you are actually just resizing the panels parent which is the group
                this.group.api.setSize(event);
            }),
            this.api.onDidRendererChange(() => {
                this.group.model.rerender(this);
            })
        );
    }

    public init(params: IGroupPanelInitParameters): void {
        this._params = params.params;

        this.view.init({
            ...params,
            api: this.api,
            containerApi: this.containerApi,
        });

        this.setTitle(params.title);
    }

    focus(): void {
        const event = new WillFocusEvent();
        this.api._onWillFocus.fire(event);

        if (event.defaultPrevented) {
            return;
        }

        if (!this.api.isActive) {
            this.api.setActive();
        }
    }

    public toJSON(): GroupviewPanelState {
        return <GroupviewPanelState>{
            id: this.id,
            contentComponent: this.view.contentComponent,
            tabComponent: this.view.tabComponent,
            params:
                Object.keys(this._params || {}).length > 0
                    ? this._params
                    : undefined,
            title: this.title,
            renderer: this._renderer,
            minimumHeight: this._minimumHeight,
            maximumHeight: this._maximumHeight,
            minimumWidth: this._minimumWidth,
            maximumWidth: this._maximumWidth,
            pinned: this._pinned || undefined,
        };
    }

    setPinnedFlag(pinned: boolean): void {
        if (this._pinned === pinned) {
            return;
        }
        this._pinned = pinned;
        this.api._onDidPinnedChange.fire({ isPinned: pinned });
    }

    setTitle(title: string): void {
        const didTitleChange = title !== this.title;

        if (didTitleChange) {
            this._title = title;
            // keep the view-model's cached init params in sync so that tab
            // renderers constructed lazily (e.g. the header overflow
            // dropdown via createTabRenderer) see the updated title
            // (#914).
            this.view.setTitle(title);
            this.api._onDidTitleChange.fire({ title });
        }
    }

    setRenderer(renderer: DockPanelRenderer): void {
        const didChange = renderer !== this.renderer;

        if (didChange) {
            this._renderer = renderer;
            this.api._onDidRendererChange.fire({
                renderer: renderer,
            });
        }
    }

    public update(event: PanelUpdateEvent): void {
        // merge the new parameters with the existing parameters
        this._params = {
            ...this._params,
            ...event.params,
        };

        /**
         * delete new keys that have a value of undefined,
         * allow values of null
         */
        for (const key of Object.keys(event.params)) {
            if (event.params[key] === undefined) {
                delete this._params[key];
            }
        }

        // update the view with the updated props
        this.view.update({
            params: this._params,
        });
    }

    updateFromStateModel(state: GroupviewPanelState): void {
        this._maximumHeight = state.maximumHeight;
        this._minimumHeight = state.minimumHeight;
        this._maximumWidth = state.maximumWidth;
        this._minimumWidth = state.minimumWidth;

        this.update({ params: state.params ?? {} });
        this.setTitle(state.title ?? this.id);
        this.setRenderer(state.renderer ?? this.accessor.renderer);
        // Applied before the restore re-opens the panel, which places it.
        this.setPinnedFlag(!!state.pinned);

        // state.contentComponent;
        // state.tabComponent;
    }

    public updateParentGroup(
        group: DockGroupPanel,
        options?: { skipSetActive?: boolean }
    ): void {
        this._group = group;
        this.api.group = this._group;

        const isPanelVisible = this._group.model.isPanelActive(this);
        const isActive = this.group.api.isActive && isPanelVisible;

        if (!options?.skipSetActive) {
            if (this.api.isActive !== isActive) {
                this.api._onDidActiveChange.fire({
                    isActive: this.group.api.isActive && isPanelVisible,
                });
            }
        }

        if (this.api.isVisible !== isPanelVisible) {
            this.api._onDidVisibilityChange.fire({
                isVisible: isPanelVisible,
            });
        }
    }

    runEvents(): void {
        const isPanelVisible = this._group.model.isPanelActive(this);

        const isActive = this.group.api.isActive && isPanelVisible;

        if (this.api.isActive !== isActive) {
            this.api._onDidActiveChange.fire({
                isActive: this.group.api.isActive && isPanelVisible,
            });
        }

        if (this.api.isVisible !== isPanelVisible) {
            this.api._onDidVisibilityChange.fire({
                isVisible: isPanelVisible,
            });
        }
    }

    public layout(width: number, height: number): void {
        // TODO: Can we somehow do height without header height or indicate what the header height is?
        this.api._onDidDimensionChange.fire({
            width,
            height: height,
        });

        this.view.layout(width, height);
    }

    public override dispose(): void {
        this.api.dispose();
        this.view.dispose();
    }
}
