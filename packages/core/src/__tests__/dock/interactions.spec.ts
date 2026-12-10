import { fireEvent } from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../dnd/dataTransfer';
import { PointerDragController } from '../../dnd/pointer/pointerDragController';
import { DockComponent } from '../../dock/dockComponent';
import type { IDockPanel } from '../../dock/dockPanel';
import type { DockInteractionEvent } from '../../dock/interactions';
import type { DockComponentOptions } from '../../dock/options';
import type { DockPanelGeometryChangeEvent } from '../../dock/panelGeometry';
import type { IContentRenderer } from '../../dock/types';

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** jsdom computes no layout: give chosen elements a rectangle. */
const rects = new Map<Element, Box>();

function setRect(element: Element, box: Box): void {
    rects.set(element, box);
}

function contentOf(panel: IDockPanel): HTMLElement {
    return panel.group.model.contentElement;
}

let dock: DockComponent | undefined;
let container: HTMLElement | undefined;

function createDock(options: Partial<DockComponentOptions> = {}): DockComponent {
    container = document.createElement('div');
    document.body.appendChild(container);
    dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(1000, 500);
    return dock;
}

/** Two side-by-side groups `a` | `b` with rectangles, and an event log. */
function setup(options: Partial<DockComponentOptions> = {}) {
    const dock = createDock(options);
    const a = dock.addPanel({ id: 'a', component: 'default' });
    const b = dock.addPanel({
        id: 'b',
        component: 'default',
        position: { direction: 'right' },
    });
    setRect(contentOf(a), { x: 0, y: 30, width: 500, height: 470 });
    setRect(contentOf(b), { x: 500, y: 30, width: 500, height: 470 });

    const log: string[] = [];
    const starts: DockInteractionEvent[] = [];
    const ends: DockInteractionEvent[] = [];
    dock.onDidStartInteraction((event) => {
        starts.push(event);
        log.push(`start:${event.kind}`);
    });
    dock.onDidEndInteraction((event) => {
        ends.push(event);
        log.push(`end:${event.kind}`);
    });
    return { dock, a, b, log, starts, ends };
}

function tabOf(panel: IDockPanel): HTMLElement {
    const tabs = Array.from(
        panel.group.element.querySelectorAll<HTMLElement>('.kx-tab')
    );
    return tabs[panel.group.panels.indexOf(panel)];
}

function sashOf(dock: DockComponent): HTMLElement {
    return dock.element.querySelector<HTMLElement>('.kx-sash')!;
}

/** A drag event with a chosen related target (jsdom drops it otherwise). */
function dragEvent(
    type: string,
    relatedTarget: EventTarget | null = null
): Event {
    const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        relatedTarget,
    });
    return event;
}

beforeEach(() => {
    rects.clear();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
            const box = rects.get(this) ?? { x: 0, y: 0, width: 0, height: 0 };
            return {
                ...box,
                left: box.x,
                top: box.y,
                right: box.x + box.width,
                bottom: box.y + box.height,
                toJSON: () => box,
            } as DOMRect;
        }
    );
});

afterEach(() => {
    dock?.dispose();
    container?.remove();
    dock = undefined;
    container = undefined;
    LocalSelectionTransfer.getInstance().clearData(PanelTransfer.prototype);
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('interaction events', () => {
    describe('sash', () => {
        test.each([
            ['pointerup', () => fireEvent.pointerUp(document)],
            ['pointercancel', () => fireEvent.pointerCancel(document)],
            ['contextmenu', () => fireEvent.contextMenu(document)],
            ['window blur', () => fireEvent.blur(window)],
        ])('ends exactly once on %s', (_, finish) => {
            const { dock, log } = setup();
            const root = dock.rootElement;

            fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });
            expect(log).toEqual(['start:sash']);
            expect(root.hasAttribute('data-resizing')).toBe(true);
            expect(root.hasAttribute('data-dragging')).toBe(false);

            finish();
            expect(log).toEqual(['start:sash', 'end:sash']);
            expect(root.hasAttribute('data-resizing')).toBe(false);

            // Later endings don't end it again.
            fireEvent.pointerUp(document);
            fireEvent.blur(window);
            expect(log).toEqual(['start:sash', 'end:sash']);
        });

        test('ends when the dock is disposed mid-drag', () => {
            const { dock, log } = setup();
            fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });

            dock.dispose();
            fireEvent.pointerUp(document);

            expect(log).toEqual(['start:sash', 'end:sash']);
        });

        test('lists the visible panels in the resized split with their rectangles', () => {
            const { dock, a, b, starts, ends } = setup();
            fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });

            expect(starts[0].affected).toEqual([
                { panel: a, rect: { x: 0, y: 30, width: 500, height: 470 } },
                { panel: b, rect: { x: 500, y: 30, width: 500, height: 470 } },
            ]);

            setRect(contentOf(a), { x: 0, y: 30, width: 600, height: 470 });
            fireEvent.pointerUp(document);
            expect(ends[0].affected[0].rect.width).toBe(600);
        });

        test('a sash in a nested split lists only the panels inside it', () => {
            const { dock, a, b, starts } = setup();
            const c = dock.addPanel({
                id: 'c',
                component: 'default',
                position: { referencePanel: 'b', direction: 'below' },
            });
            setRect(contentOf(c), { x: 500, y: 300, width: 500, height: 200 });

            const inner = c.group.element
                .closest('.kx-split-view-container')!
                .querySelector<HTMLElement>(':scope > .kx-sash-container > .kx-sash')!;
            fireEvent.pointerDown(inner, { clientX: 700, clientY: 280 });

            const panels = starts[0].affected.map((entry) => entry.panel);
            expect(panels).toEqual([b, c]);
            expect(panels).not.toContain(a);
        });
    });

    describe('panel and group drags (HTML5)', () => {
        test('a tab drag starts a panel-drag with every visible panel', () => {
            const { dock, a, b, starts } = setup();

            fireEvent.dragStart(tabOf(a));

            expect(starts).toHaveLength(1);
            expect(starts[0].kind).toBe('panel-drag');
            expect(starts[0].affected.map((entry) => entry.panel)).toEqual([
                a,
                b,
            ]);
            expect(dock.rootElement.hasAttribute('data-dragging')).toBe(true);
        });

        test('a header drag starts a group-drag', () => {
            const { a, starts } = setup();
            const header = a.group.element.querySelector<HTMLElement>(
                '.kx-void-container'
            )!;

            fireEvent.dragStart(header);

            expect(starts.map((event) => event.kind)).toEqual(['group-drag']);
        });

        test.each([
            // Escape, a drop outside the window and a dragend without a drop
            // all reach the page as a dragend on the source.
            ['dragend on the source (Escape, drop outside, no drop)', (tab: HTMLElement) => {
                fireEvent.dragEnd(tab);
            }],
            ['window blur', () => {
                fireEvent.blur(window);
            }],
        ])('ends exactly once on %s', (_, finish) => {
            const { dock, a, log } = setup();
            const tab = tabOf(a);
            fireEvent.dragStart(tab);

            finish(tab);
            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);

            fireEvent.dragEnd(tab);
            fireEvent.blur(window);
            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);
            // The tab's own drag source keeps the root marked until the
            // browser's dragend, so after a blur it clears there.
            expect(dock.rootElement.hasAttribute('data-dragging')).toBe(false);
        });

        test('a drop ends it after the drop handlers ran, once', async () => {
            const { b, a, log } = setup();
            const tab = tabOf(a);
            fireEvent.dragStart(tab);

            fireEvent.drop(contentOf(b));
            expect(log).toEqual(['start:panel-drag']);

            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);

            fireEvent.dragEnd(tab);
            expect(log).toHaveLength(2);
        });

        test('a dragend on a source the drop moved out of the document still ends it', () => {
            const { a, log } = setup();
            const tab = tabOf(a);
            fireEvent.dragStart(tab);

            tab.remove();
            fireEvent.dragEnd(tab);

            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);
        });

        test('ends when the dock is disposed mid-drag', () => {
            const { dock, a, log } = setup();
            fireEvent.dragStart(tabOf(a));

            dock.dispose();

            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);
        });

        test('a cancelled dragstart starts nothing', () => {
            const { dock, a, starts } = setup();
            dock.onWillDragPanel((event) => event.nativeEvent.preventDefault());

            fireEvent.dragStart(tabOf(a));

            expect(starts).toHaveLength(0);
        });
    });

    describe('external drags', () => {
        test('start on the first dragenter and end when the drag leaves the dock', () => {
            const { dock, a, b, log } = setup();
            const outside = document.createElement('div');
            document.body.appendChild(outside);

            fireEvent(contentOf(a), dragEvent('dragenter'));
            expect(log).toEqual(['start:external-drag']);
            expect(dock.rootElement.hasAttribute('data-dragging')).toBe(true);

            // Moving on inside the dock: enter fires before leave.
            fireEvent(contentOf(b), dragEvent('dragenter'));
            fireEvent(contentOf(a), dragEvent('dragleave', contentOf(b)));
            expect(log).toEqual(['start:external-drag']);

            fireEvent(outside, dragEvent('dragenter'));
            fireEvent(contentOf(b), dragEvent('dragleave', outside));
            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
            expect(dock.rootElement.hasAttribute('data-dragging')).toBe(false);
            outside.remove();
        });

        test('a dragleave whose related target is outside the dock ends it', () => {
            const { a, log } = setup();
            const outside = document.createElement('div');
            fireEvent(contentOf(a), dragEvent('dragenter'));

            fireEvent(contentOf(a), dragEvent('dragleave', outside));

            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
        });

        test('without a related target, a newer dragenter inside keeps it going', () => {
            const { a, b, log } = setup();
            fireEvent(contentOf(a), dragEvent('dragenter'));
            fireEvent(contentOf(b), dragEvent('dragenter'));
            fireEvent(contentOf(a), dragEvent('dragleave'));

            expect(log).toEqual(['start:external-drag']);
        });

        test('leaving the window or Escape (dragleave with no newer dragenter) ends it', () => {
            const { a, log } = setup();
            fireEvent(contentOf(a), dragEvent('dragenter'));
            fireEvent(contentOf(a), dragEvent('dragleave'));

            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
        });

        test.each([
            ['window blur', () => fireEvent.blur(window)],
            ['a pointer move with no button held', () =>
                fireEvent.pointerMove(document, { buttons: 0 })],
            ['a pointerdown', () => fireEvent.pointerDown(document.body)],
        ])('ends exactly once on %s', (_, finish) => {
            const { a, log } = setup();
            fireEvent(contentOf(a), dragEvent('dragenter'));

            finish();
            expect(log).toEqual(['start:external-drag', 'end:external-drag']);

            fireEvent.blur(window);
            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
        });

        test('a drop ends it once the drop is handled', async () => {
            const { a, log } = setup();
            fireEvent(contentOf(a), dragEvent('dragenter'));
            fireEvent.drop(contentOf(a));

            await new Promise((resolve) => setTimeout(resolve, 0));
            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
        });

        test('a drag of this dock’s own tab is not external', () => {
            const { a, b, log } = setup();
            fireEvent.dragStart(tabOf(a));
            fireEvent(contentOf(b), dragEvent('dragenter'));

            expect(log).toEqual(['start:panel-drag']);
        });

        test('ends when the dock is disposed mid-drag', () => {
            const { dock, a, log } = setup();
            fireEvent(contentOf(a), dragEvent('dragenter'));
            dock.dispose();

            expect(log).toEqual(['start:external-drag', 'end:external-drag']);
        });
    });

    describe('pointer-backend drags', () => {
        function beginPointerDrag(panel: IDockPanel): void {
            PointerDragController.getInstance().beginDrag({
                pointerEvent: new PointerEvent('pointermove', { pointerId: 3 }),
                source: tabOf(panel),
                getData: () => {
                    LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
                        [new PanelTransfer(dock!.id, panel.group.id, panel.id)],
                        PanelTransfer.prototype
                    );
                    return { dispose: () => undefined };
                },
            });
        }

        test.each([
            ['pointerup', () =>
                fireEvent(window, new PointerEvent('pointerup', { pointerId: 3 }))],
            ['pointercancel', () =>
                fireEvent(window, new PointerEvent('pointercancel', { pointerId: 3 }))],
            ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
            ['window blur', () => fireEvent.blur(window)],
            ['dock disposed', () => dock!.dispose()],
        ])('end exactly once on %s', (_, finish) => {
            const { a, log } = setup();
            beginPointerDrag(a);
            expect(log).toEqual(['start:panel-drag']);

            finish();
            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);
            expect(PointerDragController.getInstance().active).toBeUndefined();

            fireEvent.blur(window);
            fireEvent(window, new PointerEvent('pointerup', { pointerId: 3 }));
            expect(log).toEqual(['start:panel-drag', 'end:panel-drag']);
        });

        test('a pointer drag from another dock is not this dock’s', () => {
            const { log } = setup();
            const other = document.createElement('div');
            document.body.appendChild(other);
            PointerDragController.getInstance().beginDrag({
                pointerEvent: new PointerEvent('pointermove', { pointerId: 4 }),
                source: other,
                getData: () => ({ dispose: () => undefined }),
            });

            expect(log).toEqual([]);
            other.remove();
        });
    });

    describe('iframeShield', () => {
        test('off by default: nothing covers the content', () => {
            const { dock } = setup();
            fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });

            expect(dock.rootElement.querySelector('.kx-iframe-shield')).toBeNull();
            fireEvent.pointerUp(document);
        });

        test('covers every panel content area during an interaction', () => {
            const { dock, a, b } = setup({ iframeShield: true });

            fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });
            for (const panel of [a, b]) {
                const shield = contentOf(panel).querySelector(
                    ':scope > .kx-iframe-shield'
                );
                expect(shield).not.toBeNull();
            }

            fireEvent.pointerUp(document);
            expect(dock.rootElement.querySelector('.kx-iframe-shield')).toBeNull();
        });

        test('covers renderer: always panels too, and follows updateOptions', () => {
            const { dock } = setup();
            const always = dock.addPanel({
                id: 'always',
                component: 'default',
                renderer: 'always',
            });
            dock.updateOptions({ iframeShield: true });

            fireEvent.dragStart(tabOf(dock.getGroupPanel('a')!));
            const overlay = always.view.content.element.parentElement!;
            expect(overlay.classList.contains('kx-render-overlay')).toBe(true);
            expect(overlay.querySelector(':scope > .kx-iframe-shield')).not.toBeNull();
            fireEvent.blur(window);
            expect(dock.rootElement.querySelector('.kx-iframe-shield')).toBeNull();
        });
    });
});

describe('panel geometry event', () => {
    beforeEach(() => {
        vi.useFakeTimers({
            toFake: ['requestAnimationFrame', 'cancelAnimationFrame'],
        });
    });

    function frame(): void {
        vi.advanceTimersToNextFrame();
    }

    function track(dock: DockComponent): DockPanelGeometryChangeEvent[] {
        const events: DockPanelGeometryChangeEvent[] = [];
        dock.onDidPanelGeometryChange((event) => events.push(event));
        return events;
    }

    test('the first listener gets every panel once', () => {
        const { dock, a, b } = setup();
        const events = track(dock);
        frame();

        expect(events).toEqual([
            {
                panel: a,
                rect: { x: 0, y: 30, width: 500, height: 470 },
                visible: true,
                coveredBy: [],
            },
            {
                panel: b,
                rect: { x: 500, y: 30, width: 500, height: 470 },
                visible: true,
                coveredBy: [],
            },
        ]);
    });

    test('a layout pass that changes nothing reports nothing', () => {
        const { dock } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        dock.layout(1000, 500);
        frame();

        expect(events).toEqual([]);
    });

    test('a panel that moves without resizing is reported, alone, with its new rect', () => {
        const { dock, b } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        setRect(contentOf(b), { x: 300, y: 30, width: 500, height: 470 });
        dock.layout(1000, 500);
        frame();

        expect(events).toEqual([
            {
                panel: b,
                rect: { x: 300, y: 30, width: 500, height: 470 },
                visible: true,
                coveredBy: [],
            },
        ]);
    });

    test('at most once per frame per panel, however many passes ran', () => {
        const { dock, b } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        for (let x = 400; x > 100; x -= 100) {
            setRect(contentOf(b), { x, y: 30, width: 500, height: 470 });
            dock.layout(1000, 500);
        }
        frame();

        expect(events).toHaveLength(1);
        expect(events[0].rect.x).toBe(200);
    });

    test('a tab switch reports the hidden and the shown panel', () => {
        const { dock, a } = setup();
        const c = dock.addPanel({
            id: 'c',
            component: 'default',
            position: { referencePanel: 'a' },
        });
        const events = track(dock);
        frame();
        events.length = 0;

        a.api.setActive();
        frame();

        const byPanel = new Map(events.map((event) => [event.panel, event]));
        expect(events).toHaveLength(2);
        expect(byPanel.get(a)?.visible).toBe(true);
        expect(byPanel.get(c)?.visible).toBe(false);
    });

    test('a sash drag reports each frame for the panels that move', () => {
        const { dock, b } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        fireEvent.pointerDown(sashOf(dock), { clientX: 500, clientY: 100 });
        setRect(contentOf(b), { x: 520, y: 30, width: 480, height: 470 });
        fireEvent.pointerMove(document, { clientX: 520, clientY: 100 });
        frame();
        setRect(contentOf(b), { x: 540, y: 30, width: 460, height: 470 });
        fireEvent.pointerMove(document, { clientX: 540, clientY: 100 });
        frame();
        fireEvent.pointerUp(document);
        frame();

        expect(events.map((event) => event.rect.x)).toEqual([520, 540]);
    });

    test('not while suspended; one catch-up event per changed panel on resume', () => {
        const { dock, a, b } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        dock.updateOptions({ suspended: true });
        setRect(contentOf(b), { x: 600, y: 30, width: 400, height: 470 });
        dock.layout(1000, 500);
        frame();
        setRect(contentOf(b), { x: 650, y: 30, width: 350, height: 470 });
        dock.layout(1000, 500);
        frame();
        expect(events).toEqual([]);

        dock.updateOptions({ suspended: false });
        frame();

        expect(events).toHaveLength(1);
        expect(events[0].panel).toBe(b);
        expect(events[0].rect.x).toBe(650);
        expect(events.some((event) => event.panel === a)).toBe(false);
    });

    test('coveredBy lists overlay-revealed rails over the panel, not over the rail’s own panels', () => {
        const { dock, a, b } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        const railRect = new DOMRect(0, 0, 300, 500);
        vi.spyOn(dock, 'overlayEdgeGroups', 'get').mockReturnValue([
            { position: 'left', group: b.group, rect: railRect },
        ]);
        dock.layout(1000, 500);
        frame();

        expect(events).toEqual([
            {
                panel: a,
                rect: { x: 0, y: 30, width: 500, height: 470 },
                visible: true,
                coveredBy: [
                    {
                        kind: 'edge-rail',
                        position: 'left',
                        rect: { x: 0, y: 0, width: 300, height: 500 },
                    },
                ],
            },
        ]);
    });

    test('a removed panel stops being tracked; an added one is reported', () => {
        const { dock, a } = setup();
        const events = track(dock);
        frame();
        events.length = 0;

        dock.removePanel(a);
        const d = dock.addPanel({
            id: 'd',
            component: 'default',
            position: { direction: 'left' },
        });
        setRect(contentOf(d), { x: 0, y: 30, width: 300, height: 470 });
        frame();

        expect(events.map((event) => event.panel)).toEqual([d]);
    });
});
