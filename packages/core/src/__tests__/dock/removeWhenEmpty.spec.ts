import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { DockComponentOptions } from '../../dock/options';
import type {
    EdgeGroupOptions,
    EdgeGroupPosition,
} from '../../dock/dockShell';
import type { SerializedDock } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';
import { LocalSelectionTransfer, PanelTransfer } from '../../dnd/dataTransfer';

/**
 * W1-16 / pain point P4: an edge rail goes away when its last panel leaves
 * (`removeWhenEmpty`, on by default), inside the current transaction, and
 * `fromJSON` never brings back an empty rail.
 */

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    init(): void {
        //
    }
}

const WIDTH = 1000;
const HEIGHT = 800;

const docks: DockComponent[] = [];

function createDock(options: Partial<DockComponentOptions> = {}): {
    dock: DockComponent;
    api: DockApi;
} {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        disableAutoResizing: true,
        ...options,
    });
    dock.layout(WIDTH, HEIGHT);
    docks.push(dock);
    return { dock, api: dock.api };
}

afterEach(() => {
    for (const dock of docks.splice(0)) {
        dock.dispose();
    }
    document.body.innerHTML = '';
});

function addRail(
    api: DockApi,
    position: EdgeGroupPosition,
    options: Partial<EdgeGroupOptions> = {},
    panelIds: string[] = [`${position}-panel`]
): void {
    const id = `${position}-rail`;
    api.addEdgeGroup(position, { id, initialSize: 240, ...options });
    for (const panelId of panelIds) {
        api.addPanel({
            id: panelId,
            component: 'default',
            position: { referenceGroup: id, direction: 'within' },
        });
    }
}

/** Every public group/panel removal, as `name:id:reason`. */
function recordRemovals(api: DockApi): string[] {
    const log: string[] = [];
    api.onDidRemoveGroup((e) => log.push(`removeGroup:${e.group.id}:${e.reason}`));
    api.onDidAddGroup((e) => log.push(`addGroup:${e.group.id}:${e.reason}`));
    return log;
}

function sashCount(dock: DockComponent): number {
    return dock.rootElement.querySelectorAll('.kx-sash').length;
}

function railCount(dock: DockComponent): number {
    return dock.rootElement.querySelectorAll('.kx-edge-group').length;
}

/** A dock with one grid panel and nothing else, for comparison. */
function plainGridWidth(options: Partial<DockComponentOptions> = {}): number {
    const { dock, api } = createDock(options);
    api.addPanel({ id: 'main', component: 'default' });
    return dock.width;
}

describe('removeWhenEmpty (default)', () => {
    test('moving the last panel out removes the rail', () => {
        const { dock, api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        const log = recordRemovals(api);
        const moves: string[] = [];
        api.onDidMovePanel((e) => moves.push(e.reason));

        api.getPanel('left-panel')!.api.moveTo({
            group: api.getPanel('main')!.group,
        });

        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(dock.groups.map((g) => g.id)).not.toContain('left-rail');
        // Same transaction as the move, so the same reason.
        expect(moves).toHaveLength(1);
        expect(log).toEqual([`removeGroup:left-rail:${moves[0]}`]);
        expect(railCount(dock)).toBe(0);
        expect(sashCount(dock)).toBe(0);
        expect(dock.width).toBe(plainGridWidth());
    });

    test('closing the last panel removes the rail; closing one of two does not', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'right', {}, ['a', 'b']);
        const log = recordRemovals(api);

        api.getPanel('a')!.api.close();
        expect(api.getEdgeGroup('right')).toBeDefined();
        expect(log).toEqual([]);

        api.removePanel(api.getPanel('b')!);
        expect(api.getEdgeGroup('right')).toBeUndefined();
        expect(log).toEqual(['removeGroup:right-rail:api']);
    });

    test('inside a batch the removal fires once, at commit, with the batch reason', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'bottom');
        const log = recordRemovals(api);

        api.batch(
            () => {
                api.getPanel('bottom-panel')!.api.close();
                // Still inside the batch: the rail waits, empty, until the
                // batch ends, so it can still be refilled.
                expect(log).toEqual([]);
                expect(api.getEdgeGroup('bottom')).toBeDefined();
                expect(api.getPanel('bottom-panel')).toBeUndefined();
            },
            { reason: 'host:tidy' }
        );

        expect(api.getEdgeGroup('bottom')).toBeUndefined();
        expect(log).toEqual(['removeGroup:bottom-rail:host:tidy']);
    });

    test('a rail emptied and refilled in the same batch is kept, with no events', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        const rail = api.getEdgeGroup('left');
        const log = recordRemovals(api);

        api.batch(() => {
            api.getPanel('left-panel')!.api.close();
            api.addPanel({
                id: 'replacement',
                component: 'default',
                position: { referenceGroup: 'left-rail', direction: 'within' },
            });
        });

        expect(api.getEdgeGroup('left')).toBe(rail);
        expect(log).toEqual([]);
    });

    test('a freshly added rail is not removed for having no panels yet', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        api.addEdgeGroup('top', { id: 'top-rail' });
        expect(api.getEdgeGroup('top')).toBeDefined();
    });

    test('a batch that empties a rail and then throws puts the rail back', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        const before = JSON.stringify(api.toJSON());
        const log = recordRemovals(api);

        expect(() =>
            api.batch(() => {
                api.getPanel('left-panel')!.api.moveTo({
                    group: api.getPanel('main')!.group,
                });
                throw new Error('boom');
            })
        ).toThrow('boom');

        expect(log).toEqual([]);
        expect(api.getEdgeGroup('left')?.id).toBe('left-rail');
        expect(api.getPanel('left-panel')?.group.id).toBe('left-rail');
        expect(JSON.stringify(api.toJSON())).toBe(before);
    });

    test('clear() removes rails that remove themselves when empty', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        addRail(api, 'right', { removeWhenEmpty: false });
        const log = recordRemovals(api);

        api.clear();

        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(api.getEdgeGroup('right')).toBeDefined();
        expect(log.filter((e) => e.includes('rail'))).toEqual([
            'removeGroup:left-rail:clear',
        ]);
    });
});

describe('rails that are kept when empty', () => {
    test('removeWhenEmpty: false keeps the rail, collapsed', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left', { removeWhenEmpty: false });
        const log = recordRemovals(api);

        api.getPanel('left-panel')!.api.close();

        const rail = api.getEdgeGroup('left');
        expect(rail).toBeDefined();
        expect(rail!.isCollapsed()).toBe(true);
        expect(log).toEqual([]);
        expect(api.toJSON().edgeGroups?.left?.removeWhenEmpty).toBe(false);
    });

    test('a rail in a protected zone is kept even without opting out', () => {
        const { api } = createDock({ zones: { tools: { protected: true } } });
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'right', { zone: 'tools' });
        const log = recordRemovals(api);

        api.getPanel('right-panel')!.api.close();

        expect(api.getEdgeGroup('right')).toBeDefined();
        expect(log).toEqual([]);
        expect(api.toJSON().edgeGroups?.right?.zone).toBe('tools');
    });

    test('a zone without protected does not keep the rail', () => {
        const { api } = createDock({ zones: { tools: {} } });
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'right', { zone: 'tools' });

        api.getPanel('right-panel')!.api.close();

        expect(api.getEdgeGroup('right')).toBeUndefined();
    });

    test('opted-out and protected rails both survive a round trip while empty', () => {
        const zones = { tools: { protected: true } };
        const source = createDock({ zones });
        source.api.addPanel({ id: 'main', component: 'default' });
        addRail(source.api, 'left', { removeWhenEmpty: false });
        addRail(source.api, 'right', { zone: 'tools' });
        source.api.getPanel('left-panel')!.api.close();
        source.api.getPanel('right-panel')!.api.close();
        const json = source.api.toJSON();

        const { api } = createDock({ zones });
        api.fromJSON(json);

        expect(api.getEdgeGroup('left')?.id).toBe('left-rail');
        expect(api.getEdgeGroup('right')?.id).toBe('right-rail');
        expect(api.toJSON()).toEqual(json);
    });

    test('a protected rail keeps its zone through a restore that does not mention it', () => {
        const { api } = createDock({ zones: { tools: { protected: true } } });
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'right', { zone: 'tools' });
        const json = api.toJSON();
        delete json.edgeGroups!.right!.zone;
        (json.edgeGroups!.right!.group as { views: string[] }).views = [];

        api.fromJSON(json);

        expect(api.getEdgeGroup('right')).toBeDefined();
        expect(api.toJSON().edgeGroups?.right?.zone).toBe('tools');
    });
});

describe('fromJSON', () => {
    /** A layout whose rail held a panel that was then moved out. */
    function emptiedRailLayout(
        options: Partial<DockComponentOptions> = {}
    ): SerializedDock {
        const { api } = createDock(options);
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left', { autoHide: true });
        addRail(api, 'top');
        api.getPanel('left-panel')!.api.moveTo({
            group: api.getPanel('main')!.group,
        });
        return api.toJSON();
    }

    test.each([
        ['flush', {}],
        ['spaced', { spacing: 'spaced' }],
    ] as const)(
        'round trip (%s): an emptied rail restores with no rail, sash or gap',
        (_name, options) => {
            const json = emptiedRailLayout(options);
            expect(json.edgeGroups?.left).toBeUndefined();

            const { dock, api } = createDock(options);
            api.fromJSON(json);

            expect(api.getEdgeGroup('left')).toBeUndefined();
            expect(api.getEdgeGroup('top')).toBeDefined();
            expect(railCount(dock)).toBe(1);
            // One sash: the top rail's.
            expect(sashCount(dock)).toBe(1);

            // Without the top rail as well, the grid fills the dock exactly
            // as if no rail had ever been there.
            api.getPanel('top-panel')!.api.close();
            expect(railCount(dock)).toBe(0);
            expect(sashCount(dock)).toBe(0);
            expect(dock.width).toBe(plainGridWidth(options));
        }
    );

    test('skips a rail that is empty in the snapshot', () => {
        const { api: sourceApi } = createDock();
        sourceApi.addPanel({ id: 'main', component: 'default' });
        sourceApi.addEdgeGroup('bottom', { id: 'bottom-rail' });
        const json = sourceApi.toJSON();
        expect(json.edgeGroups?.bottom).toBeDefined();

        const { dock, api } = createDock();
        const log = recordRemovals(api);
        api.fromJSON(json);

        expect(api.getEdgeGroup('bottom')).toBeUndefined();
        expect(railCount(dock)).toBe(0);
        expect(log.filter((e) => e.includes('bottom'))).toEqual([]);
    });

    test('skips a rail whose panels are all missing from the snapshot', () => {
        const { api: sourceApi } = createDock();
        sourceApi.addPanel({ id: 'main', component: 'default' });
        addRail(sourceApi, 'bottom');
        const json = sourceApi.toJSON();
        delete json.panels['bottom-panel'];

        const { api } = createDock();
        api.fromJSON(json);

        expect(api.getEdgeGroup('bottom')).toBeUndefined();
    });

    test('creates a rail that is empty in the snapshot when it opted out', () => {
        const { api: sourceApi } = createDock();
        sourceApi.addPanel({ id: 'main', component: 'default' });
        sourceApi.addEdgeGroup('bottom', {
            id: 'bottom-rail',
            removeWhenEmpty: false,
        });
        const json = sourceApi.toJSON();

        const { api } = createDock();
        api.fromJSON(json);

        expect(api.getEdgeGroup('bottom')?.id).toBe('bottom-rail');
    });

    test('never creates a rail the snapshot does not contain', () => {
        const json = emptiedRailLayout();
        const { api } = createDock();
        api.fromJSON(json);
        api.fromJSON(json);
        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(api.getEdgeGroup('right')).toBeUndefined();
        expect(api.getEdgeGroup('bottom')).toBeUndefined();
    });

    test('removes an empty rail the host added before restoring, with reason restore', () => {
        const json = emptiedRailLayout();
        const { api } = createDock();
        api.addEdgeGroup('right', { id: 'host-right' });
        api.addEdgeGroup('bottom', { id: 'host-bottom', removeWhenEmpty: false });
        const log = recordRemovals(api);

        api.fromJSON(json);

        expect(api.getEdgeGroup('right')).toBeUndefined();
        expect(api.getEdgeGroup('bottom')?.id).toBe('host-bottom');
        expect(log.filter((e) => e.startsWith('removeGroup:host'))).toEqual([
            'removeGroup:host-right:restore',
        ]);
    });

    test('restoring a layout over a dock with the same rail keeps it only if the snapshot has panels in it', () => {
        const { api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        const withPanel = api.toJSON();
        const empty = JSON.parse(JSON.stringify(withPanel)) as SerializedDock;
        (empty.edgeGroups!.left!.group as { views: string[] }).views = [];
        delete empty.panels['left-panel'];

        api.fromJSON(withPanel);
        expect(api.getEdgeGroup('left')).toBeDefined();
        expect(api.getPanel('left-panel')?.group.id).toBe('left-rail');

        const log = recordRemovals(api);
        api.fromJSON(empty);
        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(
            log.filter((e) => e.startsWith('removeGroup:left-rail'))
        ).toEqual(['removeGroup:left-rail:restore']);
    });
});

describe('dropping on the edge of a removed rail', () => {
    function dropOnRootEdge(
        dock: DockComponent,
        position: EdgeGroupPosition,
        groupId: string,
        panelId: string | null
    ): void {
        LocalSelectionTransfer.getInstance<PanelTransfer>().setData(
            [new PanelTransfer(dock.id, groupId, panelId)],
            PanelTransfer.prototype
        );
        try {
            const target = (dock as any)._rootDropTargetService._html5Target;
            target._onDrop.fire({ position, nativeEvent: new Event('drop') });
        } finally {
            LocalSelectionTransfer.getInstance().clearData(
                PanelTransfer.prototype
            );
        }
    }

    test('recreates the rail with its previous options', () => {
        const { dock, api } = createDock({
            zones: { tools: {} },
        });
        api.addPanel({ id: 'main', component: 'default' });
        api.addPanel({
            id: 'other',
            component: 'default',
            position: { referencePanel: 'main', direction: 'right' },
        });
        addRail(api, 'left', {
            autoHide: { reveal: 'push', closeDelay: 300 },
            zone: 'tools',
            initialSize: 310,
        });
        api.getPanel('left-panel')!.api.moveTo({
            group: api.getPanel('main')!.group,
        });
        expect(api.getEdgeGroup('left')).toBeUndefined();
        const log = recordRemovals(api);

        dropOnRootEdge(dock, 'left', api.getPanel('other')!.group.id, 'other');

        const rail = api.getEdgeGroup('left');
        expect(rail?.id).toBe('left-rail');
        expect(rail?.autoHide).toEqual({
            reveal: 'push',
            openDelay: 0,
            closeDelay: 300,
        });
        expect(api.getPanel('other')?.group.id).toBe('left-rail');
        const saved = api.toJSON().edgeGroups?.left;
        expect(saved?.size).toBe(310);
        expect(saved?.zone).toBe('tools');
        // A drop is a gesture: the recreated rail is reported as such.
        expect(log).toContain('addGroup:left-rail:user');
    });

    test('without a removed rail there, the drop splits the grid as before', () => {
        const { dock, api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        api.addPanel({
            id: 'other',
            component: 'default',
            position: { referencePanel: 'main', direction: 'right' },
        });

        dropOnRootEdge(dock, 'left', api.getPanel('other')!.group.id, 'other');

        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(api.getPanel('other')?.group.api.location.type).toBe('grid');
    });

    test('a rail removed on purpose with removeEdgeGroup is not brought back', () => {
        const { dock, api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        api.addPanel({
            id: 'other',
            component: 'default',
            position: { referencePanel: 'main', direction: 'right' },
        });
        addRail(api, 'left');
        api.getPanel('left-panel')!.api.close();
        // Removed for being empty, then recreated and removed explicitly.
        api.addEdgeGroup('left', { id: 'again' });
        api.removeEdgeGroup('left');

        dropOnRootEdge(dock, 'left', api.getPanel('other')!.group.id, 'other');

        expect(api.getEdgeGroup('left')).toBeUndefined();
    });

    test('the dragged panel\'s source rail is removed in the same drop', () => {
        const { dock, api } = createDock();
        api.addPanel({ id: 'main', component: 'default' });
        addRail(api, 'left');
        addRail(api, 'right');
        api.getPanel('left-panel')!.api.close();
        const log = recordRemovals(api);

        dropOnRootEdge(dock, 'left', 'right-rail', 'right-panel');

        expect(api.getEdgeGroup('left')?.id).toBe('left-rail');
        expect(api.getEdgeGroup('right')).toBeUndefined();
        expect(api.getPanel('right-panel')?.group.id).toBe('left-rail');
        expect(log.filter((e) => e.startsWith('removeGroup'))).toEqual([
            'removeGroup:right-rail:user',
        ]);
    });
});
