import {
    type DockDidDropEvent,
    type DockOptions,
    type DockReadyEvent,
    type DockWillDropEvent,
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

export type VueEvents = {
    ready: [event: DockReadyEvent];
    didDrop: [event: DockDidDropEvent];
    willDrop: [event: DockWillDropEvent];
};

export type IDockVueProps = DockOptions & VueProps;
