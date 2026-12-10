import { afterEach, describe, expect, test } from 'vitest';
import { commands } from 'vitest/browser';
import '../../../structure.css';
import type { RealMouseStep } from '../../../vitest.browser.config';
import type { DockDidDropEvent } from '../../dock/dockGroupPanelModel';
import { DockComponent } from '../../dock/dockComponent';
import type { IDockPanel } from '../../dock/dockPanel';
import type { DockInteractionEvent } from '../../dock/interactions';
import type { DockComponentOptions, DockDndOverlayEvent } from '../../dock/options';
import type { DockPanelGeometryChangeEvent } from '../../dock/panelGeometry';
import type { IContentRenderer } from '../../dock/types';

declare module 'vitest/browser' {
    interface BrowserCommands {
        realMouse: (steps: RealMouseStep[]) => Promise<void>;
    }
}

const WIDTH = 900;
const HEIGHT = 600;
const LEFT = 20;
const TOP = 30;
const TERMINAL_TAB = 'application/x-kleron-terminal-tab';

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(id: string) {
        this.element.style.cssText = 'height:100%;background:white;';
        this.element.dataset.content = id;
        if (id.startsWith('frame')) {
            const iframe = document.createElement('iframe');
            iframe.style.cssText = 'display:block;width:100%;height:100%;border:0;';
            iframe.srcdoc = '<body style="margin:0;height:100vh;background:#eef"></body>';
            this.element.appendChild(iframe);
        }
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

function createDock(options: Partial<DockComponentOptions> = {}): DockComponent {
    host = document.createElement('div');
    host.style.cssText = `position:absolute;left:${LEFT}px;top:${TOP}px;width:${WIDTH}px;height:${HEIGHT}px;`;
    document.body.appendChild(host);
    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.id),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    return dock;
}

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

function contentOf(panel: IDockPanel): HTMLElement {
    return panel.group.model.contentElement;
}

function center(element: Element): { x: number; y: number } {
    const r = element.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function trackGeometry(target: DockComponent): DockPanelGeometryChangeEvent[] {
    const events: DockPanelGeometryChangeEvent[] = [];
    target.onDidPanelGeometryChange((event) => events.push(event));
    return events;
}

afterEach(async () => {
    // Never leave the real mouse button held for the next test.
    await commands.realMouse([{ type: 'up' }]);
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

describe('iframe shield', () => {
    test('a sash drag over an iframe panel keeps tracking the pointer', async () => {
        const d = createDock({ iframeShield: true });
        const framed = d.addPanel({ id: 'frame-a', component: 'default' });
        const other = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        await settle();
        const iframe = contentOf(framed).querySelector('iframe')!;
        await new Promise<void>((resolve) => {
            if (iframe.contentDocument?.readyState === 'complete') {
                resolve();
            } else {
                iframe.addEventListener('load', () => resolve(), { once: true });
            }
        });

        const kinds: string[] = [];
        d.onDidStartInteraction((e) => kinds.push(`start:${e.kind}`));
        d.onDidEndInteraction((e) => kinds.push(`end:${e.kind}`));

        const sash = d.element.querySelector<HTMLElement>('.kx-sash')!;
        const start = center(sash);
        const before = contentOf(other).getBoundingClientRect().width;
        // Drag 250px left: the pointer travels over the iframe.
        const endX = start.x - 250;

        await commands.realMouse([
            { type: 'move', x: start.x, y: start.y },
            { type: 'down' },
            { type: 'move', x: start.x - 120, y: start.y, steps: 6 },
        ]);

        // Mid-drag the sash is under the pointer, and anywhere over the
        // iframe the pointer would hit the shield, not the frame.
        expect(d.rootElement.hasAttribute('data-resizing')).toBe(true);
        expect(Math.abs(center(sash).x - (start.x - 120))).toBeLessThan(2);
        const hit = document.elementFromPoint(
            center(iframe).x,
            center(iframe).y
        );
        expect(hit?.classList.contains('kx-iframe-shield')).toBe(true);
        expect(contentOf(framed).contains(hit)).toBe(true);

        await commands.realMouse([
            { type: 'move', x: endX, y: start.y, steps: 6 },
            { type: 'up' },
        ]);
        await settle();

        const after = contentOf(other).getBoundingClientRect().width;
        expect(Math.abs(after - before - 250)).toBeLessThan(2);
        expect(kinds).toEqual(['start:sash', 'end:sash']);
        expect(d.rootElement.querySelector('.kx-iframe-shield')).toBeNull();
        expect(d.rootElement.hasAttribute('data-resizing')).toBe(false);
    });
});

describe('panel geometry event', () => {
    test('a panel moved by a closed sibling, without resizing, is reported with its new rect', async () => {
        const d = createDock();
        const a = d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        d.addPanel({
            id: 'c',
            component: 'default',
            position: { direction: 'right' },
        });
        b.group.api.setConstraints({ minimumWidth: 200, maximumWidth: 200 });
        d.layout(WIDTH, HEIGHT);
        await settle();

        const events = trackGeometry(d);
        await settle();
        events.length = 0;
        const before = contentOf(b).getBoundingClientRect();

        d.removePanel(a);
        await settle();

        const moved = events.filter((event) => event.panel === b);
        expect(moved).toHaveLength(1);
        expect(moved[0].visible).toBe(true);
        expect(moved[0].rect.width).toBeCloseTo(before.width, 0);
        expect(moved[0].rect.x).toBeLessThan(before.left - 50);
        expect(moved[0].rect.x).toBeCloseTo(
            contentOf(b).getBoundingClientRect().left,
            0
        );
    });

    test('a panel moved by a rail expanding (push) is reported', async () => {
        const d = createDock();
        d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        b.group.api.setConstraints({ minimumWidth: 200, maximumWidth: 200 });
        const rail = d.addEdgeGroup('right', {
            id: 'right-rail',
            initialSize: 240,
            collapsed: true,
        });
        d.addPanel({
            id: 'rail-panel',
            component: 'default',
            position: { referenceGroup: 'right-rail', direction: 'within' },
        });
        await settle();

        const events = trackGeometry(d);
        await settle();
        events.length = 0;
        const before = contentOf(b).getBoundingClientRect();

        rail.expand();
        await settle();

        const moved = events.filter((event) => event.panel === b);
        expect(moved).toHaveLength(1);
        expect(moved[0].rect.width).toBeCloseTo(before.width, 0);
        expect(moved[0].rect.x).toBeLessThan(before.left - 100);
        const shown = events.find((e) => e.panel.id === 'rail-panel');
        expect(shown?.visible).toBe(true);
    });

    test('a layout pass that changes nothing reports nothing', async () => {
        const d = createDock();
        d.addPanel({ id: 'a', component: 'default' });
        d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        const events = trackGeometry(d);
        await settle();
        expect(events).toHaveLength(2);
        events.length = 0;

        d.layout(WIDTH, HEIGHT);
        window.dispatchEvent(new Event('resize'));
        await settle();

        expect(events).toEqual([]);
    });

    test('an overlay-revealed rail is reported in coveredBy of the panels under it', async () => {
        const d = createDock();
        const main = d.addPanel({ id: 'main', component: 'default' });
        const rail = d.addEdgeGroup('left', {
            id: 'left-rail',
            initialSize: 240,
            autoHide: { reveal: 'overlay' },
        });
        d.addPanel({
            id: 'rail-panel',
            component: 'default',
            position: { referenceGroup: 'left-rail', direction: 'within' },
        });
        await settle();
        const events = trackGeometry(d);
        await settle();
        events.length = 0;

        rail.expand();
        await settle();

        const covered = events.filter((event) => event.panel === main);
        expect(covered).toHaveLength(1);
        expect(covered[0].coveredBy).toHaveLength(1);
        expect(covered[0].coveredBy[0].kind).toBe('edge-rail');
        expect(covered[0].coveredBy[0].position).toBe('left');
        expect(covered[0].coveredBy[0].rect.width).toBeCloseTo(240, 0);
        const shown = events.find((e) => e.panel.id === 'rail-panel');
        expect(shown?.coveredBy).toEqual([]);
    });
});

describe('custom MIME drags', () => {
    function fire(
        target: Element,
        type: string,
        dataTransfer: DataTransfer,
        at: { x: number; y: number }
    ): DragEvent {
        const event = new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer,
            clientX: at.x,
            clientY: at.y,
        });
        target.dispatchEvent(event);
        return event;
    }

    test('a foreign drag with a registered MIME type shows overlays and delivers its payload in onDidDrop', async () => {
        const d = createDock();
        d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        await settle();

        // The host "registers" its MIME type by accepting it.
        const unhandled: DockDndOverlayEvent[] = [];
        d.onUnhandledDragOver((event) => {
            unhandled.push(event);
            const native = event.nativeEvent;
            if (
                native instanceof DragEvent &&
                native.dataTransfer?.types.includes(TERMINAL_TAB)
            ) {
                event.accept();
            }
        });
        const drops: DockDidDropEvent[] = [];
        let payload: string | undefined;
        d.onDidDrop((event) => {
            drops.push(event);
            const native = event.nativeEvent as DragEvent;
            payload = native.dataTransfer?.getData(TERMINAL_TAB);
        });
        const interactions: DockInteractionEvent[] = [];
        d.onDidStartInteraction((e) => interactions.push(e));
        d.onDidEndInteraction((e) => interactions.push(e));

        const transfer = new DataTransfer();
        transfer.setData(TERMINAL_TAB, JSON.stringify({ terminal: 7 }));
        const target = contentOf(b);
        const at = center(target);

        fire(target, 'dragenter', transfer, at);
        fire(target, 'dragover', transfer, at);

        expect(unhandled.length).toBeGreaterThan(0);
        expect(interactions.map((e) => e.kind)).toEqual(['external-drag']);
        expect(d.rootElement.hasAttribute('data-dragging')).toBe(true);
        const overlay = target.querySelector('.kx-drop-target-selection');
        expect(overlay).not.toBeNull();

        fire(target, 'drop', transfer, at);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(drops).toHaveLength(1);
        expect(drops[0].group).toBe(b.group);
        expect(drops[0].position).toBe('center');
        expect(JSON.parse(payload!)).toEqual({ terminal: 7 });
        expect(interactions.map((e) => e.kind)).toEqual([
            'external-drag',
            'external-drag',
        ]);
        expect(target.querySelector('.kx-drop-target-selection')).toBeNull();
        expect(d.rootElement.hasAttribute('data-dragging')).toBe(false);
    });

    test('with iframeShield on, a drag over the shield still reaches the drop target', async () => {
        const d = createDock({ iframeShield: true });
        const a = d.addPanel({ id: 'frame-a', component: 'default' });
        await settle();
        d.onUnhandledDragOver((event) => event.accept());
        const drops: DockDidDropEvent[] = [];
        d.onDidDrop((event) => drops.push(event));

        const transfer = new DataTransfer();
        transfer.setData(TERMINAL_TAB, '{}');
        const target = contentOf(a);
        fire(target, 'dragenter', transfer, center(target));

        // The browser now hit-tests the shield, not the iframe.
        const shield = document.elementFromPoint(
            center(target).x,
            center(target).y
        )!;
        expect(shield.classList.contains('kx-iframe-shield')).toBe(true);
        fire(shield, 'dragover', transfer, center(target));
        expect(target.querySelector('.kx-drop-target-selection')).not.toBeNull();
        fire(shield, 'drop', transfer, center(target));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(drops).toHaveLength(1);
        expect(drops[0].group).toBe(a.group);
        expect(target.querySelector('.kx-iframe-shield')).toBeNull();
    });

    test('a foreign drag with an unregistered MIME type shows no overlay', async () => {
        const d = createDock();
        const a = d.addPanel({ id: 'a', component: 'default' });
        await settle();
        d.onUnhandledDragOver((event) => {
            const native = event.nativeEvent as DragEvent;
            if (native.dataTransfer?.types.includes(TERMINAL_TAB)) {
                event.accept();
            }
        });

        const transfer = new DataTransfer();
        transfer.setData('text/plain', 'hello');
        const target = contentOf(a);
        fire(target, 'dragenter', transfer, center(target));
        fire(target, 'dragover', transfer, center(target));

        expect(target.querySelector('.kx-drop-target-selection')).toBeNull();
        fire(target, 'dragleave', transfer, center(target));
    });
});
