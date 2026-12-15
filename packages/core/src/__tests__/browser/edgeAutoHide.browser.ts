import { afterEach, describe, expect, test } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type { EdgeGroupAutoHide, EdgeGroupPosition } from '../../dock/dockShell';
import { EDGE_DRAG_REVEAL_DELAY } from '../../dock/edgeAutoHide';
import type { DockGroupPanelApi } from '../../api/dockGroupPanelApi';
import type { IContentRenderer } from '../../dock/types';

const POSITIONS: EdgeGroupPosition[] = ['left', 'right', 'top', 'bottom'];
const WIDTH = 900;
const HEIGHT = 600;
const LEFT = 20;
const TOP = 30;
const RAIL_SIZE = 240;
const CLOSE_DELAY = 80;

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(id: string) {
        this.element.style.height = '100%';
        this.element.style.background = 'white';
        this.element.dataset.content = id;
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

function createDock(): DockComponent {
    host = document.createElement('div');
    host.style.cssText = `position:absolute;left:${LEFT}px;top:${TOP}px;width:${WIDTH}px;height:${HEIGHT}px;`;
    document.body.appendChild(host);

    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.id),
        disableAutoResizing: true,
    });
    dock.layout(WIDTH, HEIGHT);
    dock.addPanel({ id: 'main', component: 'default' });
    return dock;
}

function addRail(
    position: EdgeGroupPosition,
    autoHide: EdgeGroupAutoHide,
    renderer?: 'always'
): { rail: DockGroupPanelApi; element: HTMLElement } {
    const id = `${position}-rail`;
    const rail = dock!.addEdgeGroup(position, {
        id,
        initialSize: RAIL_SIZE,
        autoHide,
    });
    dock!.addPanel({
        id: `${position}-panel`,
        component: 'default',
        renderer,
        position: { referenceGroup: id, direction: 'within' },
    });
    const element = dock!.rootElement.querySelector<HTMLElement>(
        `[data-testid="kx-edge-group-${id}"]`
    )!;
    return { rail, element };
}

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function strip(element: HTMLElement): HTMLElement {
    return element.querySelector<HTMLElement>('.kx-tabs-and-actions-container')!;
}

function hover(target: Element): void {
    target.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
}

function mainGroup(): HTMLElement {
    return dock!.getGroupPanel('main')!.group.element;
}

function rectOf(element: Element): number[] {
    const { left, top, width, height } = element.getBoundingClientRect();
    return [left, top, width, height].map((n) => Math.round(n));
}

function intersects(a: DOMRect, b: DOMRect): boolean {
    return (
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    );
}

/** Where the open rail should sit: its open size, against its own edge. */
function expectedOpenRect(position: EdgeGroupPosition): number[] {
    switch (position) {
        case 'left':
            return [LEFT, TOP, RAIL_SIZE, HEIGHT];
        case 'right':
            return [LEFT + WIDTH - RAIL_SIZE, TOP, RAIL_SIZE, HEIGHT];
        case 'top':
            return [LEFT, TOP, WIDTH, RAIL_SIZE];
        case 'bottom':
            return [LEFT, TOP + HEIGHT - RAIL_SIZE, WIDTH, RAIL_SIZE];
    }
}

afterEach(() => {
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

describe('auto-hide rail geometry', () => {
    test.each(POSITIONS)(
        'an overlay reveal of the %s rail floats over the grid without moving it',
        async (position) => {
            createDock();
            const { rail, element } = addRail(position, {
                closeDelay: CLOSE_DELAY,
            });
            await settle();

            const collapsedRail = rectOf(element);
            const gridBefore = rectOf(mainGroup());
            const contentBefore = rectOf(
                dock!.getGroupPanel('main')!.view.content.element
            );

            hover(strip(element));
            await settle();

            expect(rail.isCollapsed()).toBe(false);
            expect(rectOf(mainGroup())).toEqual(gridBefore);
            expect(
                rectOf(dock!.getGroupPanel('main')!.view.content.element)
            ).toEqual(contentBefore);
            expect(rectOf(element)).toEqual(expectedOpenRect(position));

            // What W1-21 will report as coveredBy: the rail's rectangle, and
            // it really does cover part of the main panel.
            const [covering] = dock!.overlayEdgeGroups;
            expect(covering.position).toBe(position);
            expect(rectOf(element)).toEqual(
                [covering.rect.left, covering.rect.top, covering.rect.width, covering.rect.height].map(Math.round)
            );
            const mainRect = mainGroup().getBoundingClientRect();
            expect(intersects(covering.rect, mainRect)).toBe(true);

            // The rail's own content is what is on top there.
            const railContent = element.querySelector('.kx-content-container')!;
            const c = railContent.getBoundingClientRect();
            expect(c.width * c.height).toBeGreaterThan(0);
            const top = document.elementFromPoint(
                c.left + c.width / 2,
                c.top + c.height / 2
            )!;
            expect(element.contains(top)).toBe(true);

            hover(mainGroup());
            await wait(CLOSE_DELAY + 40);
            await settle();
            expect(rail.isCollapsed()).toBe(true);
            expect(rectOf(element)).toEqual(collapsedRail);
            expect(rectOf(mainGroup())).toEqual(gridBefore);
            expect(dock!.overlayEdgeGroups).toEqual([]);
        }
    );

    test.each(POSITIONS)(
        'a push reveal of the %s rail shrinks the grid instead of covering it',
        async (position) => {
            createDock();
            const { rail, element } = addRail(position, {
                reveal: 'push',
                closeDelay: CLOSE_DELAY,
            });
            await settle();
            const gridBefore = rectOf(mainGroup());

            hover(strip(element));
            await settle();

            expect(rail.isCollapsed()).toBe(false);
            expect(rectOf(element)).toEqual(expectedOpenRect(position));
            expect(rectOf(mainGroup())).not.toEqual(gridBefore);
            expect(
                intersects(
                    element.getBoundingClientRect(),
                    mainGroup().getBoundingClientRect()
                )
            ).toBe(false);
            expect(dock!.overlayEdgeGroups).toEqual([]);

            hover(mainGroup());
            await wait(CLOSE_DELAY + 40);
            await settle();
            expect(rectOf(mainGroup())).toEqual(gridBefore);
        }
    );

    test("a renderer: 'always' panel in an overlay rail is drawn above the rail", async () => {
        createDock();
        const { element } = addRail('left', true, 'always');
        await settle();

        hover(strip(element));
        await settle();

        const panel = dock!.getGroupPanel('left-panel')!;
        const overlay = panel.view.content.element.parentElement!;
        const content = element.querySelector('.kx-content-container')!;
        expect(overlay.classList.contains('kx-render-overlay')).toBe(true);
        expect(overlay.dataset.reveal).toBe('overlay');
        expect(rectOf(overlay)).toEqual(rectOf(content));

        const c = content.getBoundingClientRect();
        const top = document.elementFromPoint(
            c.left + c.width / 2,
            c.top + c.height / 2
        )!;
        expect(panel.view.content.element.contains(top)).toBe(true);
    });
});

describe('auto-hide rails and sash drags', () => {
    const init = { bubbles: true, pointerId: 1, isPrimary: true };

    test('dragging a grid sash across a collapsed rail resizes the grid and never reveals the rail', async () => {
        createDock();
        dock!.addPanel({
            id: 'second',
            component: 'default',
            position: { direction: 'right' },
        });
        const { rail, element } = addRail('left', { closeDelay: CLOSE_DELAY });
        await settle();

        const gridSash = dock!.element.querySelector<HTMLElement>('.kx-sash')!;
        const s = gridSash.getBoundingClientRect();
        const before = rectOf(mainGroup());

        gridSash.dispatchEvent(
            new PointerEvent('pointerdown', { ...init, clientX: s.left, clientY: 300 })
        );
        document.dispatchEvent(
            new PointerEvent('pointermove', { ...init, clientX: s.left - 150, clientY: 300 })
        );
        // The pointer overshoots onto the rail and comes back.
        hover(strip(element));
        await wait(50);
        expect(rail.isCollapsed()).toBe(true);
        hover(mainGroup());
        document.dispatchEvent(
            new PointerEvent('pointerup', { ...init, clientX: s.left - 150, clientY: 300 })
        );
        await settle();

        expect(rail.isCollapsed()).toBe(true);
        expect(rectOf(mainGroup())[2]).toBe(before[2] - 150);
    });

    test('resizing a revealed push rail by its sash keeps it open and the new size sticks', async () => {
        createDock();
        const { rail, element } = addRail('left', {
            reveal: 'push',
            closeDelay: CLOSE_DELAY,
        });
        await settle();

        hover(strip(element));
        await settle();
        expect(rectOf(element)[2]).toBe(RAIL_SIZE);

        const sash = dock!.rootElement.querySelector<HTMLElement>('.kx-sash')!;
        const s = sash.getBoundingClientRect();
        hover(sash);
        sash.dispatchEvent(
            new PointerEvent('pointerdown', { ...init, clientX: s.left, clientY: 300 })
        );
        document.dispatchEvent(
            new PointerEvent('pointermove', { ...init, clientX: s.left + 100, clientY: 300 })
        );
        // Mid-drag the pointer is over the grid, well past closeDelay.
        hover(mainGroup());
        await wait(CLOSE_DELAY * 3);
        expect(rail.isCollapsed()).toBe(false);
        expect(rectOf(element)[2]).toBe(RAIL_SIZE + 100);

        document.dispatchEvent(
            new PointerEvent('pointerup', { ...init, clientX: s.left + 100, clientY: 300 })
        );
        await wait(CLOSE_DELAY + 40);
        expect(rail.isCollapsed()).toBe(true);

        hover(strip(element));
        await settle();
        expect(rectOf(element)[2]).toBe(RAIL_SIZE + 100);
    });
});

describe('dropping into an auto-hide rail', () => {
    function dragEvent(type: string, x: number, y: number, dataTransfer: DataTransfer): DragEvent {
        return new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            dataTransfer,
        });
    }

    test.each(['overlay', 'push'] as const)(
        'a tab dragged over a collapsed %s rail reveals it after 400 ms, drops into it, and it collapses again',
        async (reveal) => {
            createDock();
            dock!.addPanel({ id: 'traveller', component: 'default' });
            const { rail, element } = addRail('left', {
                reveal,
                closeDelay: CLOSE_DELAY,
            });
            await settle();

            const tab = [...mainGroup().querySelectorAll<HTMLElement>('.kx-tab')].find(
                (t) => t.textContent?.includes('traveller')
            )!;
            const dataTransfer = new DataTransfer();
            const t = tab.getBoundingClientRect();
            tab.dispatchEvent(dragEvent('dragstart', t.left + 5, t.top + 5, dataTransfer));

            const railStrip = strip(element);
            const r = railStrip.getBoundingClientRect();
            const overStrip = () =>
                railStrip.dispatchEvent(
                    dragEvent('dragover', r.left + r.width / 2, r.top + r.height / 2, dataTransfer)
                );

            overStrip();
            await wait(EDGE_DRAG_REVEAL_DELAY - 150);
            expect(rail.isCollapsed()).toBe(true);
            overStrip();
            await wait(200);
            await settle();
            expect(rail.isCollapsed()).toBe(false);

            // Now the rail's content area exists and takes the drop.
            const content = element.querySelector<HTMLElement>('.kx-content-container')!;
            const c = content.getBoundingClientRect();
            expect(c.width).toBeGreaterThan(100);
            const x = c.left + c.width / 2;
            const y = c.top + c.height / 2;
            content.dispatchEvent(dragEvent('dragenter', x, y, dataTransfer));
            content.dispatchEvent(dragEvent('dragover', x, y, dataTransfer));
            await wait(CLOSE_DELAY * 2);
            expect(rail.isCollapsed()).toBe(false);

            const target = document.elementFromPoint(x, y)!;
            target.dispatchEvent(dragEvent('dragover', x, y, dataTransfer));
            target.dispatchEvent(dragEvent('drop', x, y, dataTransfer));
            tab.dispatchEvent(dragEvent('dragend', x, y, dataTransfer));

            const moved = dock!.getGroupPanel('traveller')!;
            expect(moved.group.api.location).toEqual({
                type: 'edge',
                position: 'left',
            });
            expect(rail.isCollapsed()).toBe(false);

            await wait(CLOSE_DELAY + 40);
            expect(rail.isCollapsed()).toBe(true);
            expect(dock!.getGroupPanel('traveller')!.group.id).toBe('left-rail');
        }
    );
});
