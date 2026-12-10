import type { Event } from '../events';
import { Emitter } from '../events';
import type { GridviewPanelApi } from './gridviewPanelApi';
import { GridviewPanelApiImpl } from './gridviewPanelApi';
import type { DockGroupPanel } from '../dock/dockGroupPanel';
import { CompositeDisposable, MutableDisposable } from '../lifecycle';
import type { DockPanel } from '../dock/dockPanel';
import type { DockComponent } from '../dock/dockComponent';
import type { DockPanelRenderer } from '../overlay/overlayRenderContainer';
import type {
    DockGroupMoveParams,
    DockGroupPanelLocationChangeEvent,
} from './dockGroupPanelApi';
import type { DockGroupLocation } from '../dock/dockGroupPanelModel';

export interface TitleEvent {
    readonly title: string;
}

export interface RendererChangedEvent {
    readonly renderer: DockPanelRenderer;
}

export interface ActiveGroupEvent {
    readonly isActive: boolean;
}

export interface GroupChangedEvent {
    // empty
}

export interface PinnedChangeEvent {
    readonly isPinned: boolean;
}

export type DockPanelMoveParams = DockGroupMoveParams;

export interface DockPanelApi extends Omit<
    GridviewPanelApi,
    // omit properties that do not make sense here
    'setVisible' | 'onDidConstraintsChange'
> {
    /**
     * The id of the tab component renderer
     *
     * Undefined if no custom tab renderer is provided
     */
    readonly tabComponent: string | undefined;
    readonly group: DockGroupPanel;
    readonly isGroupActive: boolean;
    readonly renderer: DockPanelRenderer;
    readonly title: string | undefined;
    readonly onDidActiveGroupChange: Event<ActiveGroupEvent>;
    readonly onDidGroupChange: Event<GroupChangedEvent>;
    readonly onDidTitleChange: Event<TitleEvent>;
    readonly onDidRendererChange: Event<RendererChangedEvent>;
    readonly location: DockGroupLocation;
    readonly onDidLocationChange: Event<DockGroupPanelLocationChangeEvent>;
    /**
     * Whether the tab is pinned. Pinned tabs lead their group's tab strip,
     * outside any tab group, and are skipped by `closeOthers()`.
     */
    readonly isPinned: boolean;
    /** Fires when the panel is pinned or unpinned. */
    readonly onDidPinnedChange: Event<PinnedChangeEvent>;
    /**
     * Pin or unpin the tab. Pinning takes it out of its tab group and puts it
     * at the end of the pinned section; unpinning makes it a loose tab right
     * after the pinned section. Runs as one layout transaction and is saved
     * by `toJSON()`.
     */
    setPinned(pinned: boolean): void;
    close(): void;
    /** Close the other panels of this panel's group, except pinned ones. */
    closeOthers(): void;
    setTitle(title: string): void;
    setRenderer(renderer: DockPanelRenderer): void;
    moveTo(options: DockPanelMoveParams): void;
    maximize(): void;
    isMaximized(): boolean;
    exitMaximized(): void;
    /**
     * If you require the Window object
     */
    getWindow(): Window;
}

export class DockPanelApiImpl
    extends GridviewPanelApiImpl
    implements DockPanelApi
{
    private _group: DockGroupPanel;
    private readonly _tabComponent: string | undefined;

    readonly _onDidTitleChange = new Emitter<TitleEvent>();
    readonly onDidTitleChange = this._onDidTitleChange.event;

    private readonly _onDidActiveGroupChange = new Emitter<ActiveGroupEvent>();
    readonly onDidActiveGroupChange = this._onDidActiveGroupChange.event;

    private readonly _onDidGroupChange = new Emitter<GroupChangedEvent>();
    readonly onDidGroupChange = this._onDidGroupChange.event;

    readonly _onDidRendererChange = new Emitter<RendererChangedEvent>();
    readonly onDidRendererChange = this._onDidRendererChange.event;

    readonly _onDidPinnedChange = new Emitter<PinnedChangeEvent>();
    readonly onDidPinnedChange: Event<PinnedChangeEvent> =
        this._onDidPinnedChange.event;

    private readonly _onDidLocationChange =
        new Emitter<DockGroupPanelLocationChangeEvent>();
    readonly onDidLocationChange: Event<DockGroupPanelLocationChangeEvent> =
        this._onDidLocationChange.event;

    private readonly groupEventsDisposable = new MutableDisposable();

    get location(): DockGroupLocation {
        return this.group.api.location;
    }

    get title(): string | undefined {
        return this.panel.title;
    }

    get isGroupActive(): boolean {
        return this.group.isActive;
    }

    get renderer(): DockPanelRenderer {
        return this.panel.renderer;
    }

    get isPinned(): boolean {
        return this.panel.pinned;
    }

    set group(value: DockGroupPanel) {
        const oldGroup = this._group;

        if (this._group !== value) {
            this._group = value;

            this._onDidGroupChange.fire({});

            this.setupGroupEventListeners(oldGroup);

            this._onDidLocationChange.fire({
                location: this.group.api.location,
            });
        }
    }

    get group(): DockGroupPanel {
        return this._group;
    }

    get tabComponent(): string | undefined {
        return this._tabComponent;
    }

    constructor(
        private readonly panel: DockPanel,
        group: DockGroupPanel,
        private readonly accessor: DockComponent,
        component: string,
        tabComponent?: string
    ) {
        super(panel.id, component);

        this._tabComponent = tabComponent;

        this.initialize(panel);

        this._group = group;
        this.setupGroupEventListeners();

        this.addDisposables(
            this.groupEventsDisposable,
            this._onDidRendererChange,
            this._onDidPinnedChange,
            this._onDidTitleChange,
            this._onDidGroupChange,
            this._onDidActiveGroupChange,
            this._onDidLocationChange
        );
    }

    getWindow(): Window {
        return this.group.api.getWindow();
    }

    override setActive(): void {
        // A bare `panel.api.setActive()` from application code is a
        // programmatic activation. Tag it `'api'` so `onDidActivePanelChange`
        // reports the correct origin; user-gesture call sites that route
        // through here wrap the call in `withOrigin('user')` first, which wins.
        this.accessor.withOrigin('api', () => super.setActive());
    }

    moveTo(options: DockPanelMoveParams): void {
        this.accessor.withOrigin('api', () =>
            this.accessor.moveGroupOrPanel({
                from: { groupId: this._group.id, panelId: this.panel.id },
                to: {
                    group: options.group ?? this._group,
                    position: options.group
                        ? (options.position ?? 'center')
                        : 'center',
                    index: options.index,
                },
                skipSetActive: options.skipSetActive,
            })
        );
    }

    setTitle(title: string): void {
        this.panel.setTitle(title);
    }

    setRenderer(renderer: DockPanelRenderer): void {
        this.panel.setRenderer(renderer);
    }

    setPinned(pinned: boolean): void {
        this.accessor.withOrigin('api', () =>
            this.group.model.setPanelPinned(this.panel, pinned)
        );
    }

    close(): void {
        // Programmatic, like the other api methods. The built-in close
        // controls report `'user'` by wrapping this call (see DefaultTab).
        this.accessor.withOrigin('api', () =>
            this.group.model.closePanel(this.panel)
        );
    }

    closeOthers(): void {
        this.accessor.withOrigin('api', () =>
            this.group.model.closeOthers(this.panel)
        );
    }

    maximize(): void {
        this.group.api.maximize();
    }

    isMaximized(): boolean {
        return this.group.api.isMaximized();
    }

    exitMaximized(): void {
        this.group.api.exitMaximized();
    }

    private setupGroupEventListeners(previousGroup?: DockGroupPanel) {
        let _trackGroupActive = previousGroup?.isActive ?? false; // prevent duplicate events with same state

        this.groupEventsDisposable.value = new CompositeDisposable(
            this.group.api.onDidVisibilityChange((event) => {
                const hasBecomeHidden = !event.isVisible && this.isVisible;
                const hasBecomeVisible = event.isVisible && !this.isVisible;

                const isActivePanel = this.group.model.isPanelActive(
                    this.panel
                );

                if (hasBecomeHidden || (hasBecomeVisible && isActivePanel)) {
                    this._onDidVisibilityChange.fire(event);
                }
            }),
            this.group.api.onDidLocationChange((event) => {
                if (this.group !== this.panel.group) {
                    return;
                }
                this._onDidLocationChange.fire(event);
            }),
            this.group.api.onDidActiveChange(() => {
                if (this.group !== this.panel.group) {
                    return;
                }

                if (_trackGroupActive !== this.isGroupActive) {
                    _trackGroupActive = this.isGroupActive;
                    this._onDidActiveGroupChange.fire({
                        isActive: this.isGroupActive,
                    });
                }
            })
        );
    }
}
