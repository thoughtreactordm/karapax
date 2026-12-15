import { afterEach, describe, expect, test } from 'vitest';
import '../../../structure.css';
import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';

/**
 * W1-14 rollback, in a real browser: an iframe reloads whenever it leaves the
 * document or is reparented, which jsdom cannot show. Count real `load`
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

describe('batch rollback (real iframe)', () => {
    test("a failed batch does not reload a renderer: 'always' iframe", async () => {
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

        // State inside the iframe document is lost on a reload.
        const iframe = host!.querySelector('iframe')!;
        const field =
            iframe.contentDocument!.querySelector<HTMLInputElement>('#field')!;
        field.value = 'typed by the user';

        const before = JSON.stringify(api.toJSON());

        // Moved to another group, then the batch fails.
        expect(() =>
            api.batch(() => {
                frame.api.moveTo({ group: api.getPanel('b')!.group });
                api.removePanel(api.getPanel('a')!);
                throw new Error('boom');
            })
        ).toThrow('boom');
        await frames();

        // Removed outright (its whole group goes), then the batch fails.
        expect(() =>
            api.batch(() => {
                api.clear();
                throw new Error('boom');
            })
        ).toThrow('boom');
        await frames();

        expect(JSON.stringify(api.toJSON())).toBe(before);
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
    });
});
