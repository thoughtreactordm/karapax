import {
    directionToPosition,
    positionToDirection,
} from '../../src/index';
import type {
    AddGroupOptions,
    AddPanelOptions,
    Direction,
    DockApi,
    DockClearOptions,
    DockGroupPanel,
    DockGroupPanelApi,
    DockPanelRenderer,
    EdgeGroupOptions,
    EdgeGroupPosition,
    IDockPanel,
    MovementOptions,
    Parameters,
    Position,
    SerializedDock,
} from '../../src/index';
import {
    RecordingContent,
    contract,
    disposeDocks,
    leftRail,
    setupDock,
    twoColumns,
} from './harness';

/**
 * Kleron contract: core API (`spec-architecture` section 5). Each test pins
 * the Karapax name, signature and behaviour Kleron's layout layer relies on.
 */

afterEach(() => {
    disposeDocks();
    vi.restoreAllMocks();
});

function ids(list: ReadonlyArray<{ id: string }>): string[] {
    return list.map((item) => item.id);
}

describe('core API', () => {
    contract('core.panels', 'lists every panel, in every group and rail', () => {
        const { api } = setupDock();
        expectTypeOf(api.panels).toEqualTypeOf<IDockPanel[]>();

        expect(api.panels).toEqual([]);
        twoColumns(api);
        leftRail(api);

        expect(ids(api.panels).sort()).toEqual(['a', 'a2', 'b', 'tree']);
    });

    contract('core.groups', 'lists grid groups and edge rails', () => {
        const { api } = setupDock();
        expectTypeOf(api.groups).toEqualTypeOf<DockGroupPanel[]>();

        const { a, b } = twoColumns(api);
        const rail = leftRail(api);

        expect(ids(api.groups).sort()).toEqual(
            [a.group.id, b.group.id, rail.id].sort()
        );
    });

    contract('core.activePanel', 'is the most recently activated panel', () => {
        const { api } = setupDock();
        expectTypeOf(api.activePanel).toEqualTypeOf<IDockPanel | undefined>();

        expect(api.activePanel).toBeUndefined();
        const { a, b } = twoColumns(api);
        expect(api.activePanel).toBe(b);

        a.api.setActive();
        expect(api.activePanel).toBe(a);
    });

    contract('core.activeGroup', "is the active panel's group", () => {
        const { api } = setupDock();
        expectTypeOf(api.activeGroup).toEqualTypeOf<DockGroupPanel | undefined>();

        expect(api.activeGroup).toBeUndefined();
        const { a, b } = twoColumns(api);
        expect(api.activeGroup).toBe(b.group);

        a.api.setActive();
        expect(api.activeGroup).toBe(a.group);
    });

    contract('core.getPanel', 'finds a panel by id, or returns undefined', () => {
        const { api } = setupDock();
        expectTypeOf(api.getPanel).toEqualTypeOf<
            (id: string) => IDockPanel | undefined
        >();

        const { a2 } = twoColumns(api);
        expect(api.getPanel('a2')).toBe(a2);
        expect(api.getPanel('missing')).toBeUndefined();
    });

    describe('addPanel', () => {
        contract('core.addPanel', 'creates a panel with id, title and params', () => {
            const { api } = setupDock();
            // Generic over the params type; defaults to `Parameters`.
            expectTypeOf(api.addPanel<Parameters>)
                .parameter(0)
                .toEqualTypeOf<AddPanelOptions<Parameters>>();
            expectTypeOf(api.addPanel<{ path: string }>)
                .parameter(0)
                .toEqualTypeOf<AddPanelOptions<{ path: string }>>();
            expectTypeOf(api.addPanel).returns.toEqualTypeOf<IDockPanel>();

            const panel = api.addPanel({
                id: 'editor',
                component: 'default',
                title: 'Editor',
                params: { path: '/a.ts' },
            });

            expect(panel.id).toBe('editor');
            expect(panel.api.title).toBe('Editor');
            expect(panel.params).toEqual({ path: '/a.ts' });
            const content = RecordingContent.created.find((c) => c.id === 'editor');
            expect(content?.params).toEqual({ path: '/a.ts' });
            expect(panel.group.api.location).toEqual({ type: 'grid' });
        });

        contract('core.addPanel', 'places a panel relative to another panel or group', () => {
            const { api } = setupDock();
            const a = api.addPanel({ id: 'a', component: 'default' });
            const within = api.addPanel({
                id: 'within',
                component: 'default',
                position: { referencePanel: 'a', direction: 'within' },
            });
            const right = api.addPanel({
                id: 'right',
                component: 'default',
                position: { referenceGroup: a.group, direction: 'right' },
            });

            expect(within.group).toBe(a.group);
            expect(right.group).not.toBe(a.group);
            expect(api.groups).toHaveLength(2);
        });

        contract('core.addPanel', 'can add a panel without activating it', () => {
            const { api } = setupDock();
            const a = api.addPanel({ id: 'a', component: 'default' });
            api.addPanel({
                id: 'b',
                component: 'default',
                position: { referencePanel: 'a', direction: 'within' },
                inactive: true,
            });

            expect(api.activePanel).toBe(a);
        });

        contract('core.addPanel', "renderer: 'always' keeps the content mounted while its tab is hidden", () => {
            const { api } = setupDock();
            expectTypeOf<AddPanelOptions['renderer']>().toEqualTypeOf<
                DockPanelRenderer | undefined
            >();

            const widget = api.addPanel({
                id: 'widget',
                component: 'default',
                renderer: 'always',
            });
            const element = widget.view.content.element;
            const overlay = element.parentElement;
            expect(widget.api.renderer).toBe('always');
            expect(overlay?.classList.contains('kx-render-overlay')).toBe(true);

            // Another tab covers it: same element, still in the document.
            api.addPanel({
                id: 'other',
                component: 'default',
                position: { referencePanel: 'widget', direction: 'within' },
            });
            expect(widget.api.isVisible).toBe(false);
            expect(widget.view.content.element).toBe(element);
            expect(element.isConnected).toBe(true);
            expect(element.parentElement).toBe(overlay);

            // Back again: not recreated.
            widget.api.setActive();
            expect(widget.api.isVisible).toBe(true);
            expect(widget.view.content.element).toBe(element);
            expect(
                RecordingContent.created.filter((c) => c.id === 'widget')
            ).toHaveLength(1);
        });

        contract('core.addPanel', "renderer defaults to 'onlyWhenVisible'", () => {
            const { api } = setupDock();
            const panel = api.addPanel({ id: 'p', component: 'default' });
            expect(panel.api.renderer).toBe('onlyWhenVisible');
        });

        contract('core.addPanel', 'throws on a duplicate id', () => {
            const { api } = setupDock();
            api.addPanel({ id: 'p', component: 'default' });
            expect(() =>
                api.addPanel({ id: 'p', component: 'default' })
            ).toThrow();
        });
    });

    contract('core.removePanel', 'removes and disposes the panel; an emptied group goes too', () => {
        const { api } = setupDock();
        expectTypeOf(api.removePanel).toEqualTypeOf<(panel: IDockPanel) => void>();

        const { a, a2, b } = twoColumns(api);
        api.removePanel(a2);
        expect(api.getPanel('a2')).toBeUndefined();
        expect(RecordingContent.created.find((c) => c.id === 'a2')?.disposed).toBe(true);
        expect(api.groups).toHaveLength(2);

        api.removePanel(b);
        expect(ids(api.panels)).toEqual(['a']);
        expect(api.groups).toEqual([a.group]);
    });

    contract('core.addGroup', 'adds an empty group, optionally relative to another', () => {
        const { api } = setupDock();
        expectTypeOf(api.addGroup)
            .parameter(0)
            .toEqualTypeOf<AddGroupOptions | undefined>();
        expectTypeOf(api.addGroup).returns.toEqualTypeOf<DockGroupPanel>();

        const first = api.addGroup();
        expect(api.groups).toEqual([first]);
        expect(first.panels).toEqual([]);

        const second = api.addGroup({ referenceGroup: first, direction: 'below' });
        expect(api.groups).toHaveLength(2);
        expect(second.api.location).toEqual({ type: 'grid' });

        const panel = api.addPanel({
            id: 'p',
            component: 'default',
            position: { referenceGroup: second, direction: 'within' },
        });
        expect(panel.group).toBe(second);
    });

    describe('edge groups', () => {
        contract('core.addEdgeGroup', 'adds a rail at a side and returns its api', () => {
            const { api } = setupDock();
            expectTypeOf(api.addEdgeGroup).toEqualTypeOf<
                (
                    position: EdgeGroupPosition,
                    options: EdgeGroupOptions
                ) => DockGroupPanelApi
            >();

            const rail = api.addEdgeGroup('left', { id: 'left-rail', initialSize: 240 });
            expect(rail.id).toBe('left-rail');
            expect(rail.location).toEqual({ type: 'edge', position: 'left' });

            const panel = api.addPanel({
                id: 'tree',
                component: 'default',
                position: { referenceGroup: rail.id, direction: 'within' },
            });
            expect(panel.group.api.location).toEqual({
                type: 'edge',
                position: 'left',
            });
        });

        contract('core.addEdgeGroup', 'throws if the side already has a rail', () => {
            const { api } = setupDock();
            api.addEdgeGroup('right', { id: 'r1' });
            expect(() => api.addEdgeGroup('right', { id: 'r2' })).toThrow();
        });

        contract('core.addEdgeGroup', 'can start collapsed', () => {
            const { api } = setupDock();
            const rail = api.addEdgeGroup('bottom', {
                id: 'bottom-rail',
                collapsed: true,
            });
            expect(rail.isCollapsed()).toBe(true);
        });

        contract('core.getEdgeGroup', 'returns the rail api for a side, or undefined', () => {
            const { api } = setupDock();
            expectTypeOf(api.getEdgeGroup).toEqualTypeOf<
                (position: EdgeGroupPosition) => DockGroupPanelApi | undefined
            >();

            expect(api.getEdgeGroup('left')).toBeUndefined();
            leftRail(api);
            expect(api.getEdgeGroup('left')?.id).toBe('left-rail');
            expect(api.getEdgeGroup('right')).toBeUndefined();
        });

        contract('core.removeEdgeGroup', 'removes the rail and disposes its panels', () => {
            const { api } = setupDock();
            expectTypeOf(api.removeEdgeGroup).toEqualTypeOf<
                (position: EdgeGroupPosition) => void
            >();

            leftRail(api);
            api.removeEdgeGroup('left');

            expect(api.getEdgeGroup('left')).toBeUndefined();
            expect(api.getPanel('tree')).toBeUndefined();
            expect(RecordingContent.created.find((c) => c.id === 'tree')?.disposed).toBe(true);
        });

        contract('core.removeEdgeGroup', 'throws when the side has no rail', () => {
            const { api } = setupDock();
            expect(() => api.removeEdgeGroup('top')).toThrow();
        });
    });

    describe('maximized groups', () => {
        contract('core.hasMaximizedGroup', 'is false until a group is maximized', () => {
            const { api } = setupDock();
            expectTypeOf(api.hasMaximizedGroup).toEqualTypeOf<() => boolean>();

            twoColumns(api);
            expect(api.hasMaximizedGroup()).toBe(false);
        });

        contract('core.maximizeGroup', "maximizes the panel's group", () => {
            const { api } = setupDock();
            expectTypeOf(api.maximizeGroup).toEqualTypeOf<
                (panel: IDockPanel) => void
            >();

            const { a, b } = twoColumns(api);
            api.maximizeGroup(a);

            expect(api.hasMaximizedGroup()).toBe(true);
            expect(a.group.api.isMaximized()).toBe(true);
            expect(b.group.api.isMaximized()).toBe(false);
        });

        contract('core.exitMaximizedGroup', 'restores the layout', () => {
            const { api } = setupDock();
            expectTypeOf(api.exitMaximizedGroup).toEqualTypeOf<() => void>();

            const { a } = twoColumns(api);
            const before = a.group.api.width;
            api.maximizeGroup(a);
            api.exitMaximizedGroup();

            expect(api.hasMaximizedGroup()).toBe(false);
            expect(a.group.api.isMaximized()).toBe(false);
            expect(a.group.api.width).toBe(before);
        });

        contract('core.hasMaximizedGroup', 'is a no-op to exit when nothing is maximized', () => {
            const { api } = setupDock();
            twoColumns(api);
            expect(() => api.exitMaximizedGroup()).not.toThrow();
            expect(api.hasMaximizedGroup()).toBe(false);
        });
    });

    describe('moveToNext / moveToPrevious', () => {
        function threeColumns(api: DockApi) {
            const a = api.addPanel({ id: 'a', component: 'default' });
            const b = api.addPanel({
                id: 'b',
                component: 'default',
                position: { referencePanel: 'a', direction: 'right' },
            });
            const c = api.addPanel({
                id: 'c',
                component: 'default',
                position: { referencePanel: 'b', direction: 'right' },
            });
            a.api.setActive();
            return { a, b, c };
        }

        contract('core.moveToNext', 'activates the next group', () => {
            const { api } = setupDock();
            expectTypeOf(api.moveToNext)
                .parameter(0)
                .toEqualTypeOf<MovementOptions | undefined>();

            const { b, c } = threeColumns(api);
            api.moveToNext();
            expect(api.activeGroup).toBe(b.group);
            api.moveToNext();
            expect(api.activeGroup).toBe(c.group);
        });

        contract('core.moveToNext', 'with includePanel walks the tabs of the group first', () => {
            const { api } = setupDock();
            const { a, a2, b } = twoColumns(api);
            a.api.setActive();

            api.moveToNext({ includePanel: true });
            expect(api.activePanel).toBe(a2);
            api.moveToNext({ includePanel: true });
            expect(api.activePanel).toBe(b);
        });

        contract('core.moveToPrevious', 'activates the previous group', () => {
            const { api } = setupDock();
            expectTypeOf(api.moveToPrevious)
                .parameter(0)
                .toEqualTypeOf<MovementOptions | undefined>();

            const { a, b, c } = threeColumns(api);
            c.api.setActive();
            api.moveToPrevious();
            expect(api.activeGroup).toBe(b.group);
            api.moveToPrevious();
            expect(api.activeGroup).toBe(a.group);
        });
    });

    contract('core.clear', 'removes every panel, group and rail', () => {
        const { api } = setupDock();
        expectTypeOf(api.clear)
            .parameter(0)
            .toEqualTypeOf<DockClearOptions | undefined>();

        twoColumns(api);
        leftRail(api);
        api.clear();

        expect(api.panels).toEqual([]);
        expect(api.groups).toEqual([]);
        expect(api.activePanel).toBeUndefined();
        expect(api.getEdgeGroup('left')).toBeUndefined();
        expect(RecordingContent.created.every((c) => c.disposed)).toBe(true);
    });

    describe('serialization', () => {
        contract('core.toJSON', 'captures grid, panels, active group and rails', () => {
            const { api } = setupDock();
            expectTypeOf(api.toJSON).toEqualTypeOf<() => SerializedDock>();

            const { a, b } = twoColumns(api);
            leftRail(api);
            a.api.setActive();
            b.api.setTitle('Renamed');

            const json = api.toJSON();
            expect(Object.keys(json.panels).sort()).toEqual(['a', 'a2', 'b', 'tree']);
            expect(json.panels.b.title).toBe('Renamed');
            expect(json.activeGroup).toBe(a.group.id);
            expect(json.grid.width).toBeGreaterThan(0);
            expect(json.grid.height).toBe(800);
            expect(json.edgeGroups?.left).toBeDefined();
            // Plain data: survives a JSON round trip unchanged.
            expect(JSON.parse(JSON.stringify(json))).toEqual(json);
        });

        contract('core.fromJSON', 'restores the same layout in another dock', () => {
            const { api: source } = setupDock();
            const { a } = twoColumns(source);
            leftRail(source);
            source.addPanel({
                id: 'widget',
                component: 'default',
                renderer: 'always',
                params: { url: 'https://example.test' },
                position: { referencePanel: 'b', direction: 'within' },
            });
            a.api.setActive();
            const json = source.toJSON();

            const { api } = setupDock();
            expectTypeOf(api.fromJSON)
                .parameter(0)
                .toEqualTypeOf<SerializedDock>();
            api.fromJSON(json);

            expect(ids(api.panels).sort()).toEqual(['a', 'a2', 'b', 'tree', 'widget']);
            expect(api.groups).toHaveLength(source.groups.length);
            expect(api.activePanel?.id).toBe('a');
            expect(api.getPanel('b')?.api.title).toBe('B');
            expect(api.getPanel('widget')?.api.renderer).toBe('always');
            expect(api.getPanel('widget')?.params).toEqual({
                url: 'https://example.test',
            });
            expect(api.getEdgeGroup('left')?.id).toBe('left-rail');
            expect(api.getPanel('tree')?.group.api.location).toEqual({
                type: 'edge',
                position: 'left',
            });
            expect(api.toJSON()).toEqual(json);
        });

        contract('core.fromJSON', 'replaces what was there before', () => {
            const { api: source } = setupDock();
            source.addPanel({ id: 'only', component: 'default' });
            const json = source.toJSON();

            const { api } = setupDock();
            twoColumns(api);
            leftRail(api);
            api.fromJSON(json);

            expect(ids(api.panels)).toEqual(['only']);
            expect(api.getEdgeGroup('left')).toBeUndefined();
        });
    });

    contract('core.positionToDirection', 'maps a drop position to an addPanel direction', () => {
        expectTypeOf(positionToDirection).toEqualTypeOf<
            (position: Position) => Direction
        >();

        expect(positionToDirection('top')).toBe('above');
        expect(positionToDirection('bottom')).toBe('below');
        expect(positionToDirection('left')).toBe('left');
        expect(positionToDirection('right')).toBe('right');
        expect(positionToDirection('center')).toBe('within');

        const positions: Position[] = ['top', 'bottom', 'left', 'right', 'center'];
        for (const position of positions) {
            expect(directionToPosition(positionToDirection(position))).toBe(position);
        }
    });

    contract('core.positionToDirection', 'output feeds addPanel', () => {
        const { api } = setupDock();
        const a = api.addPanel({ id: 'a', component: 'default' });
        const below = api.addPanel({
            id: 'below',
            component: 'default',
            position: {
                referencePanel: a,
                direction: positionToDirection('bottom'),
            },
        });
        expect(below.group).not.toBe(a.group);
        expect(below.group.api.location).toEqual({ type: 'grid' });
    });
});
