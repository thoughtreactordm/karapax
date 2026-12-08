import type { Position, WillShowOverlayEvent } from '../dnd/droptarget';
import type { PanelTransfer } from '../dnd/dataTransfer';
import type { DockApi } from '../api/component.api';
import type { IDockPanel } from './dockPanel';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockEvent } from '../events';
import type { ITabGroup } from './tabGroup';

export type DockGroupDropLocation =
    | 'tab'
    | 'header_space'
    | 'content'
    | 'edge';

export interface DockWillShowOverlayLocationEventOptions {
    readonly kind: DockGroupDropLocation;
    readonly panel: IDockPanel | undefined;
    readonly api: DockApi;
    readonly group: DockGroupPanel | undefined;
    getData: () => PanelTransfer | undefined;
}

export interface DockTabGroupChangeEvent {
    readonly tabGroup: ITabGroup;
}

export interface DockTabGroupPanelChangeEvent {
    readonly tabGroup: ITabGroup;
    readonly panelId: string;
}

export type DockTabGroupCollapsedChangeEvent = DockTabGroupChangeEvent;

export class DockWillShowOverlayLocationEvent implements IDockEvent {
    get kind(): DockGroupDropLocation {
        return this.options.kind;
    }

    /** Narrow with `instanceof DragEvent` before reading `dataTransfer`. */
    get nativeEvent(): DragEvent | PointerEvent {
        return this.event.nativeEvent;
    }

    get position(): Position {
        return this.event.position;
    }

    get defaultPrevented(): boolean {
        return this.event.defaultPrevented;
    }

    get panel(): IDockPanel | undefined {
        return this.options.panel;
    }

    get api(): DockApi {
        return this.options.api;
    }

    get group(): DockGroupPanel | undefined {
        return this.options.group;
    }

    preventDefault(): void {
        this.event.preventDefault();
    }

    getData(): PanelTransfer | undefined {
        return this.options.getData();
    }

    constructor(
        private readonly event: WillShowOverlayEvent,
        readonly options: DockWillShowOverlayLocationEventOptions
    ) {}
}
