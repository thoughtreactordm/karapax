import { fireEvent } from '@testing-library/dom';
import { markDragging } from '../../dnd/dragState';
import { PointerDragController } from '../../dnd/pointer/pointerDragController';
import { DockComponent } from '../../dock/dockComponent';
import type { DockComponentOptions } from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(id: string) {
        this.element.className = `content-${id}`;
    }

    init(): void {
        //
    }

    dispose(): void {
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
        createComponent: (o) => new TestContent(o.id),
        ...options,
    });
    dock.layout(1000, 500);
    return { dock, container };
}

function tabOf(dock: DockComponent, panelId: string): HTMLElement {
    const panel = dock.getGroupPanel(panelId)!;
    const tabs = Array.from(
        panel.group.element.querySelectorAll<HTMLElement>('.kx-tab')
    );
    return tabs[panel.group.panels.indexOf(panel)];
}

describe('state attributes', () => {
    let dock: DockComponent;
    let container: HTMLElement;

    afterEach(() => {
        dock?.dispose();
        container?.remove();
    });

    describe('data-active', () => {
        test('follows the active panel on its tab and content element', () => {
            ({ dock, container } = createDock());
            const one = dock.addPanel({ id: 'one', component: 'default' });
            const two = dock.addPanel({ id: 'two', component: 'default' });

            expect(tabOf(dock, 'two').hasAttribute('data-active')).toBe(true);
            expect(tabOf(dock, 'one').hasAttribute('data-active')).toBe(false);
            expect(two.view.content.element.getAttribute('data-active')).toBe(
                ''
            );
            expect(one.view.content.element.hasAttribute('data-active')).toBe(
                false
            );

            one.api.setActive();

            expect(tabOf(dock, 'one').hasAttribute('data-active')).toBe(true);
            expect(tabOf(dock, 'two').hasAttribute('data-active')).toBe(false);
            expect(one.view.content.element.hasAttribute('data-active')).toBe(
                true
            );
            expect(two.view.content.element.hasAttribute('data-active')).toBe(
                false
            );
        });

        test('is cleared from a panel that moves to another group as inactive', () => {
            ({ dock, container } = createDock());
            const one = dock.addPanel({ id: 'one', component: 'default' });
            dock.addPanel({
                id: 'two',
                component: 'default',
                position: { direction: 'right' },
            });
            const three = dock.addPanel({ id: 'three', component: 'default' });
            expect(three.view.content.element.hasAttribute('data-active')).toBe(
                true
            );

            three.api.moveTo({ group: one.group, skipSetActive: true });

            expect(three.group).toBe(one.group);
            expect(three.view.content.element.hasAttribute('data-active')).toBe(
                false
            );
            expect(one.view.content.element.hasAttribute('data-active')).toBe(
                true
            );
        });

        test('follows the active group and replaces the inherited state classes', () => {
            ({ dock, container } = createDock());
            const one = dock.addPanel({ id: 'one', component: 'default' });
            const two = dock.addPanel({
                id: 'two',
                component: 'default',
                position: { direction: 'right' },
            });

            expect(two.group.element.hasAttribute('data-active')).toBe(true);
            expect(one.group.element.hasAttribute('data-active')).toBe(false);

            one.api.setActive();

            expect(one.group.element.hasAttribute('data-active')).toBe(true);
            expect(two.group.element.hasAttribute('data-active')).toBe(false);

            const html = container.innerHTML;
            for (const legacy of [
                'kx-active-tab',
                'kx-inactive-tab',
                'kx-active-group',
                'kx-inactive-group',
                'kx-groupview-header-',
                'kx-edge-collapsed',
            ]) {
                expect(html).not.toContain(legacy);
            }
        });
    });

    describe('data-strip-side', () => {
        test('is set on the group, tab strip and content container, and follows header position', () => {
            ({ dock, container } = createDock());
            const panel = dock.addPanel({ id: 'one', component: 'default' });
            const group = panel.group.element;
            const strip = group.querySelector<HTMLElement>(
                '.kx-tabs-and-actions-container'
            )!;
            const content = group.querySelector<HTMLElement>(
                '.kx-content-container'
            )!;

            for (const element of [group, strip, content]) {
                expect(element.dataset.stripSide).toBe('top');
            }

            for (const side of ['left', 'bottom', 'right', 'top'] as const) {
                panel.group.api.setHeaderPosition(side);
                for (const element of [group, strip, content]) {
                    expect(element.dataset.stripSide).toBe(side);
                }
            }
        });

        test('is mirrored on the render overlay of an always-rendered panel', () => {
            ({ dock, container } = createDock());
            const panel = dock.addPanel({
                id: 'one',
                component: 'default',
                renderer: 'always',
            });
            const overlay = panel.view.content.element.parentElement!;
            expect(overlay.classList.contains('kx-render-overlay')).toBe(true);
            expect(overlay.dataset.stripSide).toBe('top');

            panel.group.api.setHeaderPosition('left');
            expect(overlay.dataset.stripSide).toBe('left');

            // Moving to a group with another strip side re-syncs the overlay.
            const other = dock.addPanel({
                id: 'two',
                component: 'default',
                position: { direction: 'right' },
            });
            other.group.api.setHeaderPosition('bottom');
            panel.api.moveTo({ group: other.group });
            expect(panel.view.content.element.parentElement).toBe(overlay);
            expect(overlay.dataset.stripSide).toBe('bottom');
        });
    });

    describe('data-collapsed', () => {
        test('is toggled on an edge rail by collapse and expand', () => {
            ({ dock, container } = createDock());
            const api = dock.addEdgeGroup('left', {
                id: 'rail',
                collapsed: true,
            });
            const element = container.querySelector<HTMLElement>(
                '[data-testid="kx-edge-group-rail"]'
            )!;
            expect(element.hasAttribute('data-collapsed')).toBe(true);

            api.expand();
            expect(element.hasAttribute('data-collapsed')).toBe(false);

            api.collapse();
            expect(element.getAttribute('data-collapsed')).toBe('');
        });

        test('is absent on a rail that starts expanded', () => {
            ({ dock, container } = createDock());
            dock.addEdgeGroup('right', { id: 'rail' });
            const element = container.querySelector<HTMLElement>(
                '[data-testid="kx-edge-group-rail"]'
            )!;
            expect(element.hasAttribute('data-collapsed')).toBe(false);
        });
    });

    describe('data-spacing', () => {
        test('defaults to flush and follows the spacing option', () => {
            ({ dock, container } = createDock());
            expect(dock.rootElement.dataset.spacing).toBe('flush');

            dock.updateOptions({ spacing: 'spaced' });
            expect(dock.rootElement.dataset.spacing).toBe('spaced');

            dock.updateOptions({ spacing: undefined });
            expect(dock.rootElement.dataset.spacing).toBe('flush');
        });

        test('is applied from the constructor options', () => {
            ({ dock, container } = createDock({ spacing: 'spaced' }));
            expect(dock.rootElement.dataset.spacing).toBe('spaced');
        });
    });

    describe('data-dragging', () => {
        test('marks the dragged tab and the root for an HTML5 drag', () => {
            ({ dock, container } = createDock());
            dock.addPanel({ id: 'one', component: 'default' });
            dock.addPanel({ id: 'two', component: 'default' });
            const tab = tabOf(dock, 'one');
            const other = tabOf(dock, 'two');
            const root = dock.rootElement;

            expect(tab.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-dragging')).toBe(false);

            fireEvent.dragStart(tab);

            expect(tab.getAttribute('data-dragging')).toBe('');
            expect(root.getAttribute('data-dragging')).toBe('');
            expect(other.hasAttribute('data-dragging')).toBe(false);

            fireEvent.dragEnd(tab);

            expect(tab.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-dragging')).toBe(false);
        });

        test('marks the group and the root when the group is dragged by its header', () => {
            ({ dock, container } = createDock());
            const panel = dock.addPanel({ id: 'one', component: 'default' });
            dock.addPanel({
                id: 'two',
                component: 'default',
                position: { direction: 'right' },
            });
            const group = panel.group.element;
            const handle = group.querySelector<HTMLElement>(
                '.kx-void-container'
            )!;
            const root = dock.rootElement;

            fireEvent.dragStart(handle);

            expect(group.hasAttribute('data-dragging')).toBe(true);
            expect(root.hasAttribute('data-dragging')).toBe(true);
            expect(handle.hasAttribute('data-dragging')).toBe(false);

            fireEvent.dragEnd(handle);

            expect(group.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-dragging')).toBe(false);
        });

        test('marks the sash data-dragging and the root data-resizing while a sash is dragged', () => {
            ({ dock, container } = createDock());
            dock.addPanel({ id: 'one', component: 'default' });
            dock.addPanel({
                id: 'two',
                component: 'default',
                position: { direction: 'right' },
            });
            const sash = dock.element.querySelector<HTMLElement>('.kx-sash')!;
            const root = dock.rootElement;
            expect(sash).toBeTruthy();

            fireEvent.pointerDown(sash, { clientX: 500, clientY: 100 });

            expect(sash.getAttribute('data-dragging')).toBe('');
            // A resize is not a drag: the root says which one is going on.
            expect(root.getAttribute('data-resizing')).toBe('');
            expect(root.hasAttribute('data-dragging')).toBe(false);

            fireEvent.pointerUp(document);

            expect(sash.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-resizing')).toBe(false);
        });

        test('pointer drags mark their elements until the drag ends or is cancelled', () => {
            const source = document.createElement('div');
            const root = document.createElement('div');
            const controller = PointerDragController.getInstance();
            const begin = () =>
                controller.beginDrag({
                    pointerEvent: new PointerEvent('pointermove', {
                        pointerId: 7,
                    }),
                    source,
                    dragStateElements: [source, root],
                    getData: () => ({ dispose: () => undefined }),
                });

            begin();
            expect(source.hasAttribute('data-dragging')).toBe(true);
            expect(root.hasAttribute('data-dragging')).toBe(true);

            window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
            expect(source.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-dragging')).toBe(false);

            begin();
            expect(root.hasAttribute('data-dragging')).toBe(true);
            controller.cancel();
            expect(source.hasAttribute('data-dragging')).toBe(false);
            expect(root.hasAttribute('data-dragging')).toBe(false);
        });

        test('overlapping marks clear the attribute only when the last one ends', () => {
            const element = document.createElement('div');
            const first = markDragging(element);
            const second = markDragging(element, undefined, null);

            first.dispose();
            first.dispose();
            expect(element.hasAttribute('data-dragging')).toBe(true);

            second.dispose();
            expect(element.hasAttribute('data-dragging')).toBe(false);
        });
    });
});
