import { fireEvent } from '@testing-library/dom';
import { createDock } from '../../src/index';
import type {
    DockApi,
    DockComponentOptions,
    DockGroupPanel,
    GroupPanelPartInitParameters,
    IContentRenderer,
    IDockPanel,
    PanelUpdateEvent,
    Parameters,
} from '../../src/index';
import type { ContractId } from './checklist';

/**
 * Shared setup for the Kleron contract suite (W1-25). Everything here goes
 * through the public entry point (`src/index`), the same surface Kleron's
 * layout layer imports.
 */

export const WIDTH = 1000;
export const HEIGHT = 800;

/**
 * Register a contract test. The title starts with the checklist id, and the
 * meta-test (`checklist.contract.spec.ts`) checks every checklist id is used
 * by at least one `contract(...)` call.
 */
export function contract(
    id: ContractId,
    title: string,
    fn: () => void | Promise<void>
): void {
    test(`${id}: ${title}`, fn);
}

/** Content renderer that records what the dock tells it. */
export class RecordingContent implements IContentRenderer {
    static readonly created: RecordingContent[] = [];

    readonly element = document.createElement('div');
    readonly updates: Parameters[] = [];
    params: Parameters | undefined;
    disposed = false;

    constructor(readonly id: string) {
        this.element.dataset.contentFor = id;
        RecordingContent.created.push(this);
    }

    init(parameters: GroupPanelPartInitParameters): void {
        this.params = parameters.params;
    }

    update(event: PanelUpdateEvent): void {
        this.updates.push(event.params);
        this.params = event.params;
    }

    dispose(): void {
        this.disposed = true;
    }
}

const live: Array<{ api: DockApi; container: HTMLElement }> = [];

export function setupDock(options: Partial<DockComponentOptions> = {}): {
    api: DockApi;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const api = createDock(container, {
        createComponent: (opts) => new RecordingContent(opts.id),
        disableAutoResizing: true,
        ...options,
    });
    api.layout(WIDTH, HEIGHT);
    live.push({ api, container });
    return { api, container };
}

export function disposeDocks(): void {
    for (const { api } of live.splice(0)) {
        api.dispose();
    }
    RecordingContent.created.length = 0;
    document.body.innerHTML = '';
}

/** Two groups side by side: `a` (with a and a2) | `b`. */
export function twoColumns(api: DockApi): {
    a: IDockPanel;
    a2: IDockPanel;
    b: IDockPanel;
} {
    const a = api.addPanel({ id: 'a', component: 'default', title: 'A' });
    const a2 = api.addPanel({
        id: 'a2',
        component: 'default',
        title: 'A2',
        position: { referencePanel: 'a', direction: 'within' },
    });
    const b = api.addPanel({
        id: 'b',
        component: 'default',
        title: 'B',
        position: { referencePanel: 'a', direction: 'right' },
    });
    return { a, a2, b };
}

/** A left edge rail holding one panel. */
export function leftRail(api: DockApi, panelId = 'tree') {
    const rail = api.addEdgeGroup('left', { id: 'left-rail', initialSize: 240 });
    api.addPanel({
        id: panelId,
        component: 'default',
        position: { referenceGroup: rail.id, direction: 'within' },
    });
    return rail;
}

/** The group's content element, the drop target for drags over a panel. */
export function contentOf(group: DockGroupPanel): HTMLElement {
    const element = group.element.querySelector<HTMLElement>(
        '.kx-content-container'
    );
    if (!element) {
        throw new Error('group has no content container');
    }
    return element;
}

export function tabOf(panel: IDockPanel): HTMLElement {
    const tab = panel.view.tab.element.closest<HTMLElement>('.kx-tab');
    if (!tab) {
        throw new Error(`panel ${panel.id} has no tab`);
    }
    return tab;
}

/**
 * Give `element` a 100 x 100 box at the origin, which jsdom lacks, so the
 * drop target can work out which region a point is in.
 */
export function giveBox(element: HTMLElement): void {
    vi.spyOn(element, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(element, 'offsetHeight', 'get').mockReturnValue(100);
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        right: 100,
        bottom: 100,
        width: 100,
        height: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
    });
}

/**
 * A drag from outside the dock (no dock panel data, as with a custom MIME
 * type or a file) entering `element` and moving to a point in its box.
 */
export function externalDragOver(
    element: HTMLElement,
    point: { clientX: number; clientY: number }
): Event {
    fireEvent.dragEnter(element);
    const event = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clientX', { get: () => point.clientX });
    Object.defineProperty(event, 'clientY', { get: () => point.clientY });
    fireEvent(element, event);
    return event;
}

/** Point in each region of a 100 x 100 box (the inherited overlay model). */
export const REGION = {
    left: { clientX: 5, clientY: 50 },
    center: { clientX: 50, clientY: 50 },
} as const;
