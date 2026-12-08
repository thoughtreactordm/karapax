import { fireEvent } from '@testing-library/dom';
import type {
    IContentRenderer,
    TabDragEvent,
    GroupDragEvent} from '../../index';
import {
    DockComponent
} from '../../index';

class TestPanel implements IContentRenderer {
    element = document.createElement('div');
    init(): void {
        // noop
    }
    layout(): void {
        // noop
    }
    dispose(): void {
        // noop
    }
}

/**
 * onWillDragPanel / onWillDragGroup are dispatched by AdvancedDnDModule when a
 * tab or the void container starts a drag.
 */
describe('advanced dnd: onWillDrag hooks', () => {
    test('that dragging a tab triggers onWillDragPanel', () => {
        const container = document.createElement('div');
        const dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
        });

        dock.layout(1000, 500);
        dock.addPanel({ id: 'panel_1', component: 'default' });

        const tabDragEvents: TabDragEvent[] = [];
        const groupDragEvents: GroupDragEvent[] = [];

        dock.onWillDragPanel((event) => {
            tabDragEvents.push(event);
        });
        dock.onWillDragGroup((event) => {
            groupDragEvents.push(event);
        });

        const el = dock.element.querySelector('.kx-tab')!;
        expect(el).toBeTruthy();

        fireEvent.dragStart(el);

        expect(tabDragEvents).toHaveLength(1);
        expect(groupDragEvents).toHaveLength(0);

        dock.dispose();
    });

    test('that dragging a group triggers onWillDragGroup', () => {
        const container = document.createElement('div');
        const dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
        });

        dock.layout(1000, 500);
        dock.addPanel({ id: 'panel_1', component: 'default' });

        const tabDragEvents: TabDragEvent[] = [];
        const groupDragEvents: GroupDragEvent[] = [];

        dock.onWillDragPanel((event) => {
            tabDragEvents.push(event);
        });
        dock.onWillDragGroup((event) => {
            groupDragEvents.push(event);
        });

        const el = dock.element.querySelector('.kx-void-container')!;
        expect(el).toBeTruthy();

        fireEvent.dragStart(el);

        expect(tabDragEvents).toHaveLength(0);
        expect(groupDragEvents).toHaveLength(1);

        dock.dispose();
    });
});
