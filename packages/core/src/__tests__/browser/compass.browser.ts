import { afterEach, describe, expect, test } from 'vitest';
import { commands } from 'vitest/browser';
import '../../../structure.css';
import type { RealMouseStep } from '../../../vitest.browser.config';
import { DockComponent } from '../../dock/dockComponent';
import type { IDockPanel } from '../../dock/dockPanel';
import type { DockComponentOptions } from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';
import { LocalSelectionTransfer, PanelTransfer } from '../../dnd/dataTransfer';

declare module 'vitest/browser' {
    interface BrowserCommands {
        realMouse: (steps: RealMouseStep[]) => Promise<void>;
    }
}

/**
 * W1-22 drop compass against real layout: structure.css puts the zones
 * where hit-testing expects them, the root's edge targets are the topmost
 * element over a group, and a real pointer drag lands on the zone under it.
 */

const WIDTH = 900;
const HEIGHT = 600;
const LEFT = 20;
const TOP = 30;

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(id: string) {
        this.element.style.cssText = 'height:100%;background:white;';
        this.element.dataset.content = id;
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

afterEach(async () => {
    await commands.realMouse([{ type: 'up' }]);
    LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

function createDock(options: Partial<DockComponentOptions> = {}): DockComponent {
    host = document.createElement('div');
    host.style.cssText = `position:absolute;left:${LEFT}px;top:${TOP}px;width:${WIDTH}px;height:${HEIGHT}px;`;
    document.body.appendChild(host);
    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.id),
        disableAutoResizing: true,
        dropOverlay: 'compass',
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    return dock;
}

/** a | b (b, b2) */
function twoColumns(d: DockComponent): { a: IDockPanel; b2: IDockPanel } {
    const a = d.addPanel({ id: 'a', component: 'default' });
    d.addPanel({
        id: 'b',
        component: 'default',
        position: { direction: 'right' },
    });
    const b2 = d.addPanel({
        id: 'b2',
        component: 'default',
        position: { referencePanel: 'b', direction: 'within' },
    });
    return { a, b2 };
}

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

function centre(element: Element): { x: number; y: number } {
    const r = element.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function zone(container: Element, position: string): HTMLElement {
    return container.querySelector<HTMLElement>(
        `:scope > .kx-compass > [data-compass-zone='${position}']`
    )!;
}

function dispatchDragOver(target: Element, at: { x: number; y: number }): void {
    for (const type of ['dragenter', 'dragover']) {
        target.dispatchEvent(
            new DragEvent(type, {
                bubbles: true,
                cancelable: true,
                clientX: at.x,
                clientY: at.y,
                dataTransfer: new DataTransfer(),
            })
        );
    }
}

describe('compass geometry (structure.css)', () => {
    test('group zones are 32px, centred, 4px apart; root targets sit 8px in from each edge', async () => {
        const d = createDock();
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;

        LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
            [new PanelTransfer(d.id, d.getGroupPanel('b2')!.group.id, 'b2')],
            PanelTransfer.prototype
        );
        dispatchDragOver(content, centre(content));

        const c = centre(content);
        const middle = zone(content, 'center').getBoundingClientRect();
        expect(middle.width).toBe(32);
        expect(middle.height).toBe(32);
        expect(centre(zone(content, 'center')).x).toBeCloseTo(c.x, 0);
        expect(centre(zone(content, 'center')).y).toBeCloseTo(c.y, 0);
        const left = zone(content, 'left').getBoundingClientRect();
        expect(middle.left - left.right).toBeCloseTo(4, 0);
        const top = zone(content, 'top').getBoundingClientRect();
        expect(middle.top - top.bottom).toBeCloseTo(4, 0);

        const root = d.element;
        const box = root.getBoundingClientRect();
        expect(zone(root, 'center')).toBeNull();
        expect(zone(root, 'left').getBoundingClientRect().left - box.left).toBeCloseTo(8, 0);
        expect(box.right - zone(root, 'right').getBoundingClientRect().right).toBeCloseTo(8, 0);
        expect(zone(root, 'top').getBoundingClientRect().top - box.top).toBeCloseTo(8, 0);
        expect(box.bottom - zone(root, 'bottom').getBoundingClientRect().bottom).toBeCloseTo(8, 0);

        // Every zone is the topmost element at its centre: the root's edge
        // targets above the group they cover, the group's own above its content.
        for (const position of ['left', 'right', 'top', 'bottom']) {
            const el = zone(root, position);
            const at = centre(el);
            expect(document.elementFromPoint(at.x, at.y)).toBe(el);
        }
        for (const position of ['center', 'left', 'right', 'top', 'bottom']) {
            const el = zone(content, position);
            const at = centre(el);
            expect(document.elementFromPoint(at.x, at.y)).toBe(el);
        }
    });
});

describe('real pointer drag', () => {
    async function dragTab(
        d: DockComponent,
        panelId: string,
        to: () => { x: number; y: number },
        via: { x: number; y: number }
    ): Promise<void> {
        const tab = d.getGroupPanel(panelId)!.view.tab.element;
        const start = centre(tab);
        await commands.realMouse([
            { type: 'move', x: start.x, y: start.y },
            { type: 'down' },
            { type: 'move', x: start.x + 20, y: start.y + 20, steps: 4 },
            { type: 'move', x: via.x, y: via.y, steps: 8 },
        ]);
        const end = to();
        await commands.realMouse([
            { type: 'move', x: end.x, y: end.y, steps: 6 },
            { type: 'up' },
        ]);
        await settle();
    }

    function columnsOf(d: DockComponent): string[][] {
        return [...d.groups]
            .filter((g) => g.api.location.type === 'grid')
            .sort(
                (x, y) =>
                    x.element.getBoundingClientRect().left -
                    y.element.getBoundingClientRect().left
            )
            .map((g) => g.panels.map((p) => p.id));
    }

    test('dropping on a group edge zone splits beside it', async () => {
        const d = createDock({ dndStrategy: 'pointer' });
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;

        await dragTab(
            d,
            'b2',
            () => centre(zone(content, 'left')),
            centre(content)
        );

        expect(columnsOf(d)).toEqual([['b2'], ['a'], ['b']]);
        expect(d.element.querySelector('.kx-compass')).toBeNull();
    });

    test('dropping on a root edge target docks beside the whole layout', async () => {
        const d = createDock({ dndStrategy: 'pointer' });
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;

        await dragTab(
            d,
            'b2',
            () => centre(zone(d.element, 'left')),
            centre(content)
        );

        expect(columnsOf(d)).toEqual([['b2'], ['a'], ['b']]);
        // Docked at the root: a full-height column, not a split of a's.
        const docked = d.getGroupPanel('b2')!.group.element.getBoundingClientRect();
        expect(docked.height).toBeCloseTo(HEIGHT, 0);
        expect(d.element.querySelector('.kx-compass')).toBeNull();
    });

    test('an HTML5 mouse drag (dndStrategy auto) lands on the zone under it', async () => {
        const d = createDock();
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;

        await dragTab(
            d,
            'b2',
            () => centre(zone(content, 'top')),
            centre(content)
        );

        const group = d.getGroupPanel('b2')!.group;
        expect(group).not.toBe(a.group);
        const placed = group.element.getBoundingClientRect();
        const below = a.group.element.getBoundingClientRect();
        expect(placed.bottom).toBeLessThanOrEqual(below.top + 1);
        expect(d.element.querySelector('.kx-compass')).toBeNull();
    });

    test('an HTML5 mouse drag onto a root edge target docks beside the layout', async () => {
        const d = createDock();
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;

        await dragTab(
            d,
            'b2',
            () => centre(zone(d.element, 'right')),
            centre(content)
        );

        expect(columnsOf(d)).toEqual([['a'], ['b'], ['b2']]);
        expect(d.element.querySelector('.kx-compass')).toBeNull();
    });

    test('releasing off every zone moves nothing', async () => {
        const d = createDock({ dndStrategy: 'pointer' });
        const { a } = twoColumns(d);
        await settle();
        const content = a.group.model.contentElement;
        const r = content.getBoundingClientRect();

        await dragTab(
            d,
            'b2',
            () => ({ x: r.left + 60, y: r.top + 60 }),
            centre(content)
        );

        expect(columnsOf(d)).toEqual([['a'], ['b', 'b2']]);
        expect(d.element.querySelector('.kx-compass')).toBeNull();
    });
});
