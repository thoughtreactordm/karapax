import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type { IContentRenderer } from '../../dock/types';

/**
 * `data-empty` on a group element: the host's hook for its own empty-group
 * placeholder, since core renders none.
 */

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

const docks: DockComponent[] = [];

function createDock(options: Partial<DockComponentOptions> = {}): DockApi {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(1000, 800);
    docks.push(dock);
    return dock.api;
}

afterEach(() => {
    for (const dock of docks.splice(0)) {
        dock.dispose();
    }
    document.body.innerHTML = '';
});

describe('data-empty on groups', () => {
    test('a group with panels has no data-empty', () => {
        const api = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        api.addPanel({ id: 'b', component: 'default' });

        expect(api.getPanel('a')!.group.element.hasAttribute('data-empty')).toBe(false);
    });

    test('an empty group from addGroup has data-empty until a panel arrives', () => {
        const api = createDock();
        const group = api.addGroup();

        expect(group.element.hasAttribute('data-empty')).toBe(true);

        api.addPanel({ id: 'a', component: 'default', position: { referenceGroup: group } });
        expect(group.element.hasAttribute('data-empty')).toBe(false);
    });

    test("noPanelsOverlay: 'emptyGroup' leaves the last group marked empty", () => {
        const api = createDock({ noPanelsOverlay: 'emptyGroup' });
        api.addPanel({ id: 'a', component: 'default' });
        const group = api.getPanel('a')!.group;

        api.getPanel('a')!.api.close();

        expect(api.groups).toEqual([group]);
        expect(group.element.hasAttribute('data-empty')).toBe(true);
    });

    test('a group stays unmarked while it keeps at least one panel', () => {
        const api = createDock();
        api.addPanel({ id: 'a', component: 'default' });
        api.addPanel({ id: 'b', component: 'default' });
        const group = api.getPanel('a')!.group;

        api.getPanel('a')!.api.close();

        expect(group.element.hasAttribute('data-empty')).toBe(false);
    });

    test("a keyboard split that opens an empty group marks it", () => {
        const api = createDock({ onSplitRequest: () => 'empty' });
        api.addPanel({ id: 'a', component: 'default' });
        const source = api.getPanel('a')!.group;

        expect(api.commands.split('right')).not.toBe(false);

        const created = api.activeGroup!;
        expect(created).not.toBe(source);
        expect(created.element.hasAttribute('data-empty')).toBe(true);
        expect(source.element.hasAttribute('data-empty')).toBe(false);
    });
});
