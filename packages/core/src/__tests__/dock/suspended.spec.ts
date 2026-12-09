import { DockComponent } from '../../dock/dockComponent';
import type { DockComponentOptions } from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';
import { AsapEvent } from '../../events';

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

function createDock(options: Partial<DockComponentOptions> = {}): {
    dock: DockComponent;
    container: HTMLElement;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        ...options,
    });
    return { dock, container };
}

/** onDidLayoutChange is delivered on a microtask. */
const flush = () => Promise.resolve();

describe('suspended', () => {
    let dock: DockComponent;
    let container: HTMLElement;

    afterEach(() => {
        dock?.dispose();
        container?.remove();
    });

    test('is off by default and follows the option', () => {
        ({ dock, container } = createDock());
        expect(dock.suspended).toBe(false);

        dock.updateOptions({ suspended: true });
        expect(dock.suspended).toBe(true);

        dock.updateOptions({ suspended: false });
        expect(dock.suspended).toBe(false);

        dock.updateOptions({ suspended: undefined });
        expect(dock.suspended).toBe(false);
    });

    test('can start suspended', () => {
        ({ dock, container } = createDock({ suspended: true }));
        expect(dock.suspended).toBe(true);
    });

    test('layout() is remembered, not applied, and the last request runs on resume', () => {
        ({ dock, container } = createDock());
        dock.layout(1000, 500);
        dock.addPanel({ id: 'a', component: 'default' });
        const group = dock.getGroupPanel('a')!.group;
        expect(group.api.width).toBe(1000);

        dock.updateOptions({ suspended: true });
        dock.layout(800, 400);
        dock.layout(600, 300);

        expect(group.api.width).toBe(1000);
        expect(group.api.height).toBe(500);

        dock.updateOptions({ suspended: false });

        expect(group.api.width).toBe(600);
        expect(group.api.height).toBe(300);
    });

    test('no onDidLayoutChange while suspended; one coalesced event on resume', async () => {
        ({ dock, container } = createDock());
        dock.layout(1000, 500);
        dock.addPanel({ id: 'a', component: 'default' });
        await flush();

        const listener = vi.fn();
        dock.onDidLayoutChange(listener);

        dock.updateOptions({ suspended: true });
        dock.layout(800, 400);
        dock.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        dock.addPanel({ id: 'c', component: 'default' });
        dock.getGroupPanel('c')!.api.close();
        await flush();
        await flush();

        expect(listener).not.toHaveBeenCalled();

        dock.updateOptions({ suspended: false });
        expect(listener).not.toHaveBeenCalled();
        await flush();

        expect(listener).toHaveBeenCalledTimes(1);
    });

    test('resuming with nothing changed fires nothing', async () => {
        ({ dock, container } = createDock());
        dock.layout(1000, 500);
        dock.addPanel({ id: 'a', component: 'default' });
        await flush();

        const listener = vi.fn();
        dock.onDidLayoutChange(listener);

        dock.updateOptions({ suspended: true });
        await flush();
        dock.updateOptions({ suspended: false });
        await flush();

        expect(listener).not.toHaveBeenCalled();
    });

    test('an event already queued when the dock is suspended is held until resume', async () => {
        ({ dock, container } = createDock());
        dock.layout(1000, 500);
        await flush();
        const listener = vi.fn();
        dock.onDidLayoutChange(listener);

        dock.addPanel({ id: 'a', component: 'default' });
        dock.updateOptions({ suspended: true });
        await flush();
        expect(listener).not.toHaveBeenCalled();

        dock.updateOptions({ suspended: false });
        await flush();
        expect(listener).toHaveBeenCalledTimes(1);
    });

    test('resize observers are disconnected while suspended and reconnected on resume', () => {
        const live = new Set<Element>();
        const observe = vi
            .spyOn(window.ResizeObserver.prototype, 'observe')
            .mockImplementation((el: Element) => void live.add(el));
        const unobserve = vi
            .spyOn(window.ResizeObserver.prototype, 'unobserve')
            .mockImplementation((el: Element) => void live.delete(el));

        try {
            ({ dock, container } = createDock());
            dock.addEdgeGroup('left', { id: 'rail' });
            const shell = dock.rootElement;
            const strip = container.querySelector(
                '[data-testid="kx-edge-group-rail"] .kx-tabs-and-actions-container'
            )!;
            expect(live.has(shell)).toBe(true);
            expect(live.has(strip)).toBe(true);

            dock.updateOptions({ suspended: true });
            expect(live.has(shell)).toBe(false);
            expect(live.has(strip)).toBe(false);

            // A rail added while suspended is not observed either.
            dock.addEdgeGroup('right', { id: 'rail-2' });
            const strip2 = container.querySelector(
                '[data-testid="kx-edge-group-rail-2"] .kx-tabs-and-actions-container'
            )!;
            expect(live.has(strip2)).toBe(false);

            dock.updateOptions({ suspended: false });
            expect(live.has(shell)).toBe(true);
            expect(live.has(strip)).toBe(true);
            expect(live.has(strip2)).toBe(true);
        } finally {
            observe.mockRestore();
            unobserve.mockRestore();
        }
    });

    test('the DOM is left in place, including always-rendered content', () => {
        ({ dock, container } = createDock());
        dock.layout(1000, 500);
        const widget = dock.addPanel({
            id: 'widget',
            component: 'default',
            renderer: 'always',
        });
        const editor = dock.addPanel({ id: 'editor', component: 'default' });
        const widgetParent = widget.view.content.element.parentElement;
        const editorParent = editor.view.content.element.parentElement;
        const before = container.innerHTML;

        dock.updateOptions({ suspended: true });
        expect(container.innerHTML).toBe(before);
        expect(widget.view.content.element.parentElement).toBe(widgetParent);
        expect(editor.view.content.element.parentElement).toBe(editorParent);

        dock.updateOptions({ suspended: false });
        expect(widget.view.content.element.parentElement).toBe(widgetParent);
        expect(editor.view.content.element.parentElement).toBe(editorParent);
    });
});

describe('AsapEvent pause / resume', () => {
    test('coalesces everything fired while paused into one event', async () => {
        const event = new AsapEvent();
        const listener = vi.fn();
        event.onEvent(listener);

        event.pause();
        event.fire();
        event.fire();
        await flush();
        expect(listener).not.toHaveBeenCalled();

        event.resume();
        event.resume();
        await flush();
        expect(listener).toHaveBeenCalledTimes(1);

        event.fire();
        await flush();
        expect(listener).toHaveBeenCalledTimes(2);
        event.dispose();
    });
});
