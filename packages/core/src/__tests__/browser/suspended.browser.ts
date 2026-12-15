import { afterEach, describe, expect, test, vi } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(kind: string) {
        this.element.style.height = '100%';
        if (kind === 'iframe') {
            const frame = document.createElement('iframe');
            frame.srcdoc = '<!doctype html><body><input id="field"></body>';
            frame.style.cssText = 'width:100%;height:100%;border:0';
            this.element.appendChild(frame);
        }
    }

    init(): void {
        //
    }
}

let host: HTMLElement | undefined;
let dock: DockComponent | undefined;

function createDock(options: { suspended?: boolean } = {}): DockComponent {
    host = document.createElement('div');
    host.style.cssText =
        'position:absolute;left:0;top:0;width:800px;height:600px;';
    document.body.appendChild(host);
    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.name),
        ...options,
    });
    return dock;
}

async function frames(count = 4): Promise<void> {
    for (let i = 0; i < count; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

afterEach(() => {
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

describe('suspended (real ResizeObserver)', () => {
    test('a suspended dock ignores size changes and catches up once on resume', async () => {
        const d = createDock();
        const panel = d.addPanel({ id: 'a', component: 'default' });
        d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        await frames();
        expect(panel.group.api.height).toBe(600);
        const widthBefore = panel.group.api.width;
        expect(widthBefore).toBe(400);

        const layoutChanges = vi.fn();
        d.onDidLayoutChange(layoutChanges);
        const dimensionChanges = vi.fn();
        panel.api.onDidDimensionsChange(dimensionChanges);

        d.updateOptions({ suspended: true });
        host!.style.width = '1000px';
        await frames();
        host!.style.height = '400px';
        await frames();

        // No work was done for either resize.
        expect(panel.group.api.width).toBe(widthBefore);
        expect(panel.group.api.height).toBe(600);
        expect(dimensionChanges).not.toHaveBeenCalled();
        expect(layoutChanges).not.toHaveBeenCalled();

        d.updateOptions({ suspended: false });

        // One synchronous layout pass at the current size...
        expect(panel.group.api.width).toBe(500);
        expect(panel.group.api.height).toBe(400);
        expect(dimensionChanges).toHaveBeenCalledTimes(1);

        // ...and one coalesced event; the reconnected observer adds nothing.
        await frames();
        expect(layoutChanges).toHaveBeenCalledTimes(1);
        expect(dimensionChanges).toHaveBeenCalledTimes(1);

        // The observer is live again.
        host!.style.width = '800px';
        await frames();
        expect(panel.group.api.width).toBe(400);
    });

    test('a dock that starts suspended takes its first size from the observer, then ignores resizes', async () => {
        // No layout() call: a host relying on auto-resizing.
        const d = createDock({ suspended: true });
        await frames();
        const a = d.addPanel({ id: 'a', component: 'default' });
        const b = d.addPanel({
            id: 'b',
            component: 'default',
            position: { direction: 'right' },
        });
        // Split at the measured size, not the empty grid's 100x100 minimum.
        expect(a.group.api.width).toBe(400);
        expect(b.group.api.width).toBe(400);
        expect(a.group.api.height).toBe(600);

        // That first size was the exception: later resizes wait.
        host!.style.width = '1000px';
        await frames();
        expect(a.group.api.width).toBe(400);

        d.updateOptions({ suspended: false });
        expect(a.group.api.width).toBe(500);
        expect(b.group.api.width).toBe(500);
    });

    test('resuming at an unchanged size does no layout and fires nothing', async () => {
        const d = createDock();
        const panel = d.addPanel({ id: 'a', component: 'default' });
        await frames();

        const layoutChanges = vi.fn();
        d.onDidLayoutChange(layoutChanges);
        const dimensionChanges = vi.fn();
        panel.api.onDidDimensionsChange(dimensionChanges);

        d.updateOptions({ suspended: true });
        await frames();
        d.updateOptions({ suspended: false });
        await frames();

        expect(dimensionChanges).not.toHaveBeenCalled();
        expect(layoutChanges).not.toHaveBeenCalled();
    });

    test.each(['always', 'onlyWhenVisible'] as const)(
        'an iframe panel (renderer: %s) keeps its document across suspend and resume',
        async (renderer) => {
            const d = createDock();
            const panel = d.addPanel({
                id: 'frame',
                component: 'iframe',
                renderer,
            });
            const frame = panel.view.content.element.querySelector('iframe')!;
            await new Promise((resolve) =>
                frame.addEventListener('load', resolve, { once: true })
            );
            const loads = vi.fn();
            frame.addEventListener('load', loads);

            const doc = frame.contentDocument!;
            const field = doc.getElementById('field') as HTMLInputElement;
            field.value = 'typed before suspend';

            d.updateOptions({ suspended: true });
            host!.style.width = '500px';
            await frames();
            d.updateOptions({ suspended: false });
            await frames();

            expect(loads).not.toHaveBeenCalled();
            expect(frame.contentDocument).toBe(doc);
            expect(
                (frame.contentDocument!.getElementById('field') as HTMLInputElement)
                    .value
            ).toBe('typed before suspend');
            expect(frame.isConnected).toBe(true);
        }
    );
});
