import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';

/**
 * Pain point P2: restoring a layout that holds an inactive
 * `renderer: 'always'` panel must not detach the group's visible panel, and
 * always-rendered content must never be reparented (an iframe would reload).
 */

const created = new Map<string, TestContent>();

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');
    /** Every parent this element has been attached to, in order. */
    readonly parents: (Node | null)[] = [];

    constructor(readonly id: string) {
        this.element.className = `content-${id}`;
        created.set(id, this);
    }

    init(): void {
        //
    }

    dispose(): void {
        //
    }
}

function createDock(): { dock: DockComponent; container: HTMLElement } {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = new DockComponent(container, {
        createComponent: (o) => new TestContent(o.id),
    });
    dock.layout(1000, 500);
    return { dock, container };
}

function contentContainerOf(dock: DockComponent, panelId: string): HTMLElement {
    return dock
        .getGroupPanel(panelId)!
        .group.element.querySelector<HTMLElement>('.kx-content-container')!;
}

/** Inline (`onlyWhenVisible`) content is visible when it sits in its group's content container. */
function expectInlineVisible(dock: DockComponent, panelId: string): void {
    const panel = dock.getGroupPanel(panelId)!;
    expect(panel.api.renderer).toBe('onlyWhenVisible');
    expect(panel.view.content.element.parentElement).toBe(
        contentContainerOf(dock, panelId)
    );
    expect(panel.view.content.element.isConnected).toBe(true);
}

function expectInOverlay(dock: DockComponent, panelId: string): HTMLElement {
    const panel = dock.getGroupPanel(panelId)!;
    const overlay = panel.view.content.element.parentElement!;
    expect(overlay?.classList.contains('kx-render-overlay')).toBe(true);
    expect(overlay.isConnected).toBe(true);
    return overlay;
}

/** Record every (re)parenting of always-rendered content created from now on. */
function trackParenting(): { stop: () => void } {
    const original = Node.prototype.appendChild;
    const spy = vi
        .spyOn(Node.prototype, 'appendChild')
        .mockImplementation(function <T extends Node>(this: Node, child: T): T {
            for (const content of created.values()) {
                if ((content.element as Node) === child) {
                    content.parents.push(this);
                }
            }
            return original.call(this, child) as T;
        });
    return {
        stop: () => spy.mockRestore(),
    };
}

describe("fromJSON with renderer: 'always' panels (P2)", () => {
    let dock: DockComponent;
    let container: HTMLElement;

    beforeEach(() => {
        created.clear();
    });

    afterEach(() => {
        dock?.dispose();
        container?.remove();
    });

    test('an inactive always panel does not detach the visible panel on restore', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'widget', component: 'default', renderer: 'always' });
        dock.addPanel({ id: 'editor', component: 'default' });
        expect(dock.activePanel?.id).toBe('editor');
        expectInlineVisible(dock, 'editor');

        const state = dock.toJSON();
        dock.fromJSON(state);

        expect(dock.getGroupPanel('editor')!.group.activePanel?.id).toBe(
            'editor'
        );
        expectInlineVisible(dock, 'editor');
        expectInOverlay(dock, 'widget');
        expect(dock.getGroupPanel('widget')!.api.isVisible).toBe(false);
    });

    test('the visible panel stays attached whichever side of it the always panel is on', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'editor', component: 'default' });
        dock.addPanel({ id: 'widget', component: 'default', renderer: 'always' });
        dock.getGroupPanel('editor')!.api.setActive();
        expectInlineVisible(dock, 'editor');

        dock.fromJSON(dock.toJSON());

        expectInlineVisible(dock, 'editor');
        expectInOverlay(dock, 'widget');
    });

    test('restoring into a fresh dock keeps the visible panel attached', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'widget', component: 'default', renderer: 'always' });
        dock.addPanel({ id: 'editor', component: 'default' });
        const state = dock.toJSON();
        dock.dispose();
        container.remove();

        ({ dock, container } = createDock());
        dock.fromJSON(state);

        expectInlineVisible(dock, 'editor');
        expectInOverlay(dock, 'widget');
    });

    test('an active always panel is restored visible in its overlay', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'editor', component: 'default' });
        dock.addPanel({ id: 'widget', component: 'default', renderer: 'always' });
        expect(dock.activePanel?.id).toBe('widget');

        dock.fromJSON(dock.toJSON());

        expect(dock.getGroupPanel('widget')!.group.activePanel?.id).toBe(
            'widget'
        );
        expectInOverlay(dock, 'widget');
        expect(dock.getGroupPanel('widget')!.api.isVisible).toBe(true);
        // The inactive inline panel is not mounted.
        expect(
            dock.getGroupPanel('editor')!.view.content.element.isConnected
        ).toBe(false);
        expect(contentContainerOf(dock, 'editor').children.length).toBe(0);
    });

    test('several always panels in one group each keep their own overlay', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'w1', component: 'default', renderer: 'always' });
        dock.addPanel({ id: 'w2', component: 'default', renderer: 'always' });
        dock.addPanel({ id: 'editor', component: 'default' });
        dock.addPanel({ id: 'w3', component: 'default', renderer: 'always' });
        dock.getGroupPanel('editor')!.api.setActive();

        dock.fromJSON(dock.toJSON());

        expectInlineVisible(dock, 'editor');
        const overlays = ['w1', 'w2', 'w3'].map((id) =>
            expectInOverlay(dock, id)
        );
        expect(new Set(overlays).size).toBe(3);
        for (const id of ['w1', 'w2', 'w3']) {
            expect(dock.getGroupPanel(id)!.api.isVisible).toBe(false);
        }

        // Activating one of them hides the inline panel and shows only it.
        dock.getGroupPanel('w2')!.api.setActive();
        expect(dock.getGroupPanel('w2')!.api.isVisible).toBe(true);
        expect(
            dock.getGroupPanel('editor')!.view.content.element.isConnected
        ).toBe(false);

        // And going back re-attaches the inline panel.
        dock.getGroupPanel('editor')!.api.setActive();
        expectInlineVisible(dock, 'editor');
    });

    test('an always panel in an edge group restores without detaching the visible panel', () => {
        ({ dock, container } = createDock());
        dock.addEdgeGroup('left', { id: 'rail', initialSize: 200 });
        dock.addPanel({ id: 'main', component: 'default' });
        dock.addPanel({
            id: 'widget',
            component: 'default',
            renderer: 'always',
            position: { referenceGroup: 'rail', direction: 'within' },
        });
        dock.addPanel({
            id: 'tree',
            component: 'default',
            position: { referenceGroup: 'rail', direction: 'within' },
        });
        expect(dock.getGroupPanel('tree')!.group.activePanel?.id).toBe('tree');

        dock.fromJSON(dock.toJSON());

        expect(dock.getGroupPanel('tree')!.group.api.location.type).toBe(
            'edge'
        );
        expectInlineVisible(dock, 'tree');
        expectInlineVisible(dock, 'main');
        expectInOverlay(dock, 'widget');
    });

    test('changing the renderer of an inactive panel leaves the visible panel attached', () => {
        ({ dock, container } = createDock());
        const widget = dock.addPanel({ id: 'widget', component: 'default' });
        dock.addPanel({ id: 'editor', component: 'default' });
        expectInlineVisible(dock, 'editor');

        widget.api.setRenderer('always');
        expectInlineVisible(dock, 'editor');
        expectInOverlay(dock, 'widget');

        widget.api.setRenderer('onlyWhenVisible');
        expectInlineVisible(dock, 'editor');
        expect(widget.view.content.element.isConnected).toBe(false);
        expect(container.querySelector('.kx-render-overlay')).toBeNull();
    });

    test('always-rendered content is attached exactly once during restore', () => {
        ({ dock, container } = createDock());
        dock.addPanel({ id: 'w1', component: 'default', renderer: 'always' });
        dock.addPanel({ id: 'editor', component: 'default' });
        dock.addPanel({ id: 'w2', component: 'default', renderer: 'always' });
        const state = dock.toJSON();

        created.clear();
        const tracking = trackParenting();
        try {
            dock.fromJSON(state);
        } finally {
            tracking.stop();
        }

        for (const id of ['w1', 'w2']) {
            const content = created.get(id)!;
            expect(content, id).toBeDefined();
            // One attach, into its overlay: an iframe inside would load once.
            expect(content.parents.length, id).toBe(1);
            expect(
                (content.parents[0] as HTMLElement).classList.contains(
                    'kx-render-overlay'
                )
            ).toBe(true);
            expect(content.element.parentElement).toBe(content.parents[0]);
        }
    });
});
