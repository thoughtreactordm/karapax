import { afterEach, describe, expect, test } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';

/**
 * W1-19 undo/redo, in a real browser: an iframe reloads whenever it leaves
 * the document or is reparented, which jsdom cannot show. Count real `load`
 * events instead.
 */

let loads = 0;

class Content implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(kind: string) {
        this.element.style.height = '100%';
        if (kind === 'iframe') {
            const frame = document.createElement('iframe');
            frame.addEventListener('load', () => loads++);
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

function createDock(): DockComponent {
    loads = 0;
    host = document.createElement('div');
    host.style.cssText =
        'position:absolute;left:0;top:0;width:800px;height:600px;';
    document.body.appendChild(host);
    dock = new DockComponent(host, {
        createComponent: (o) => new Content(o.name),
    });
    return dock;
}

async function frames(count = 6): Promise<void> {
    for (let i = 0; i < count; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
}

async function untilLoaded(): Promise<void> {
    for (let i = 0; i < 100 && loads === 0; i++) {
        await frames(1);
    }
    await frames();
}

afterEach(() => {
    dock?.dispose();
    host?.remove();
    dock = undefined;
    host = undefined;
});

describe('undo/redo (real iframe)', () => {
    test("undo and redo do not reload a renderer: 'always' iframe that still exists", async () => {
        const d = createDock();
        const api = d.api;
        api.addPanel({ id: 'a', component: 'default' });
        const frame = api.addPanel({
            id: 'frame',
            component: 'iframe',
            renderer: 'always',
            position: { referencePanel: 'a', direction: 'right' },
        });
        api.addPanel({
            id: 'b',
            component: 'default',
            position: { referencePanel: 'a', direction: 'below' },
        });
        await untilLoaded();
        expect(loads).toBe(1);

        const iframe = host!.querySelector('iframe')!;
        const field =
            iframe.contentDocument!.querySelector<HTMLInputElement>('#field')!;
        field.value = 'typed by the user';

        const start = api.toJSON();

        // Step 1: the iframe panel itself moves into another group.
        api.batch(
            () => frame.api.moveTo({ group: api.getPanel('b')!.group }),
            { reason: 'user' }
        );
        await frames();
        // Step 2: other panels are rearranged and one is closed.
        api.batch(
            () => {
                api.getPanel('b')!.api.moveTo({
                    group: api.getPanel('a')!.group,
                    position: 'right',
                });
                api.removePanel(api.getPanel('a')!);
            },
            { reason: 'user' }
        );
        await frames();
        const end = api.toJSON();

        api.history.undo();
        await frames();
        api.history.undo();
        await frames();
        expect(api.toJSON()).toEqual(start);

        api.history.redo();
        await frames();
        api.history.redo();
        await frames();
        expect(api.toJSON()).toEqual(end);

        api.history.undo();
        api.history.undo();
        await frames();
        expect(api.toJSON()).toEqual(start);

        expect(api.getPanel('frame')).toBe(frame);
        expect(loads).toBe(1);
        expect(host!.querySelector('iframe')).toBe(iframe);
        expect(
            iframe.contentDocument!.querySelector<HTMLInputElement>('#field')!
                .value
        ).toBe('typed by the user');

        // And it is still laid out over its own group.
        const overlay = iframe.closest<HTMLElement>('.kx-render-overlay')!;
        const groupRect = frame.group.element.getBoundingClientRect();
        const overlayRect = overlay.getBoundingClientRect();
        expect(overlayRect.width).toBeGreaterThan(0);
        expect(Math.abs(overlayRect.left - groupRect.left)).toBeLessThan(2);
        expect(Math.abs(overlayRect.width - groupRect.width)).toBeLessThan(2);
    });
});
