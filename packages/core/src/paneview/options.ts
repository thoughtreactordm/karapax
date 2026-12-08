import type { PaneTransfer } from '../dnd/dataTransfer';
import type { Position } from '../dnd/droptarget';
import type { CreateComponentOptions } from '../dockview/options';
import type { IAcceptableEvent } from '../events';
import { AcceptableEvent } from '../events';
import type { IPanePart, IPaneviewPanel } from './paneviewPanel';

export interface PaneviewOptions {
    disableAutoResizing?: boolean;
    disableDnd?: boolean;
    className?: string;
}

export interface PaneviewFrameworkOptions {
    createComponent: (options: CreateComponentOptions) => IPanePart;
    createHeaderComponent?: (
        options: CreateComponentOptions
    ) => IPanePart | undefined;
}

export type PaneviewComponentOptions = PaneviewOptions &
    PaneviewFrameworkOptions;

export const PROPERTY_KEYS_PANEVIEW: (keyof PaneviewOptions)[] = (() => {
    /**
     * by readong the keys from an empty value object TypeScript will error
     * when we add or remove new properties to `DockviewOptions`
     */
    const properties: Record<keyof PaneviewOptions, undefined> = {
        disableAutoResizing: undefined,
        disableDnd: undefined,
        className: undefined,
    };

    return Object.keys(properties) as (keyof PaneviewOptions)[];
})();

export interface PaneviewDndOverlayEvent extends IAcceptableEvent {
    /** Narrow with `instanceof DragEvent` before reading `dataTransfer`. */
    nativeEvent: DragEvent | PointerEvent;
    position: Position;
    panel: IPaneviewPanel;
    getData: () => PaneTransfer | undefined;
}

export class PaneviewUnhandledDragOverEvent
    extends AcceptableEvent
    implements PaneviewDndOverlayEvent
{
    constructor(
        readonly nativeEvent: DragEvent | PointerEvent,
        readonly position: Position,
        readonly getData: () => PaneTransfer | undefined,
        readonly panel: IPaneviewPanel
    ) {
        super();
    }
}
