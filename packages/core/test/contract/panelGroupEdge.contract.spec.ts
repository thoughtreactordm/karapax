import type {
    DockGroupLocation,
    DockGroupPanelApi,
    DockPanelApi,
    DockPanelMoveParams,
    DockPanelRenderer,
    DockEvent,
    GridConstraintChangeEvent,
    Parameters,
    RendererChangedEvent,
    TitleEvent,
} from '../../src/index';
import { fireEvent } from '@testing-library/dom';
import {
    RecordingContent,
    contract,
    disposeDocks,
    leftRail,
    setupDock,
    tabOf,
    twoColumns,
} from './harness';

/**
 * Kleron contract: `panel.api`, `group.api` and the edge-group api
 * (`spec-architecture` section 5).
 */

afterEach(() => {
    disposeDocks();
    vi.restoreAllMocks();
});

describe('panel.api', () => {
    contract('panel.api.id', "is the panel's id", () => {
        const { api } = setupDock();
        const panel = api.addPanel({ id: 'editor', component: 'default' });
        expectTypeOf(panel.api).toExtend<DockPanelApi>();
        expectTypeOf(panel.api.id).toEqualTypeOf<string>();

        expect(panel.api.id).toBe('editor');
    });

    contract('panel.api.title', 'is the title, falling back to the id when none was given', () => {
        const { api } = setupDock();
        const titled = api.addPanel({ id: 't', component: 'default', title: 'Hello' });
        const untitled = api.addPanel({ id: 'u', component: 'default' });
        expectTypeOf(titled.api.title).toEqualTypeOf<string | undefined>();

        expect(titled.api.title).toBe('Hello');
        expect(untitled.api.title).toBe('u');
    });

    contract('panel.api.renderer', 'reports the renderer mode', () => {
        const { api } = setupDock();
        const inline = api.addPanel({ id: 'i', component: 'default' });
        const always = api.addPanel({
            id: 'w',
            component: 'default',
            renderer: 'always',
        });
        expectTypeOf(inline.api.renderer).toEqualTypeOf<DockPanelRenderer>();

        expect(inline.api.renderer).toBe('onlyWhenVisible');
        expect(always.api.renderer).toBe('always');
    });

    contract('panel.api.setActive', 'makes the panel and its group active', () => {
        const { api } = setupDock();
        const { a, a2, b } = twoColumns(api);
        expectTypeOf(a.api.setActive).toEqualTypeOf<() => void>();

        a2.api.setActive();
        expect(api.activePanel).toBe(a2);
        expect(a.group.activePanel).toBe(a2);
        expect(a2.api.isActive).toBe(true);
        expect(a2.api.isVisible).toBe(true);
        expect(b.api.isActive).toBe(false);

        a.api.setActive();
        expect(a2.api.isVisible).toBe(false);
    });

    contract('panel.api.setTitle', 'changes the title, the tab and the saved layout', () => {
        const { api } = setupDock();
        const panel = api.addPanel({ id: 'p', component: 'default', title: 'Old' });
        expectTypeOf(panel.api.setTitle).toEqualTypeOf<(title: string) => void>();

        panel.api.setTitle('New');

        expect(panel.api.title).toBe('New');
        expect(panel.title).toBe('New');
        expect(panel.view.tab.element.textContent).toContain('New');
        expect(api.toJSON().panels.p.title).toBe('New');
    });

    contract('panel.api.onDidTitleChange', 'fires with the new title', () => {
        const { api } = setupDock();
        const panel = api.addPanel({ id: 'p', component: 'default', title: 'Old' });
        expectTypeOf(panel.api.onDidTitleChange).toEqualTypeOf<
            DockEvent<TitleEvent>
        >();

        const seen: string[] = [];
        const sub = panel.api.onDidTitleChange((e) => seen.push(e.title));
        panel.api.setTitle('One');
        panel.api.setTitle('Two');
        sub.dispose();
        panel.api.setTitle('Three');

        expect(seen).toEqual(['One', 'Two']);
    });

    contract('panel.api.updateParameters', 'merges params and passes them to the content', () => {
        const { api } = setupDock();
        const panel = api.addPanel({
            id: 'p',
            component: 'default',
            params: { path: '/a.ts', dirty: false },
        });
        expectTypeOf(panel.api.updateParameters).toEqualTypeOf<
            (parameters: Parameters) => void
        >();
        const content = RecordingContent.created.find((c) => c.id === 'p')!;

        panel.api.updateParameters({ dirty: true });
        expect(panel.params).toEqual({ path: '/a.ts', dirty: true });
        expect(content.params).toEqual({ path: '/a.ts', dirty: true });

        // `undefined` deletes a key; `null` is kept.
        panel.api.updateParameters({ path: undefined, dirty: null });
        expect(panel.params).toEqual({ dirty: null });
        expect(api.toJSON().panels.p.params).toEqual({ dirty: null });
    });

    describe('moveTo', () => {
        contract('panel.api.moveTo', 'moves the panel into another group', () => {
            const { api } = setupDock();
            const { a2, b } = twoColumns(api);
            expectTypeOf(a2.api.moveTo).toEqualTypeOf<
                (options: DockPanelMoveParams) => void
            >();

            a2.api.moveTo({ group: b.group });

            expect(a2.group).toBe(b.group);
            expect(b.group.panels.map((p) => p.id)).toEqual(['b', 'a2']);
            expect(api.activePanel).toBe(a2);
        });

        contract('panel.api.moveTo', 'with a position splits next to the target group', () => {
            const { api } = setupDock();
            const { a, a2 } = twoColumns(api);

            a2.api.moveTo({ group: a.group, position: 'bottom' });

            expect(a2.group).not.toBe(a.group);
            expect(api.groups).toHaveLength(3);
            expect(a.group.panels.map((p) => p.id)).toEqual(['a']);
        });

        contract('panel.api.moveTo', 'with an index reorders within the group', () => {
            const { api } = setupDock();
            const { a, a2 } = twoColumns(api);

            a2.api.moveTo({ group: a.group, index: 0 });

            expect(a.group.panels.map((p) => p.id)).toEqual(['a2', 'a']);
        });

        contract('panel.api.moveTo', 'into an edge rail', () => {
            const { api } = setupDock();
            const { b } = twoColumns(api);
            const rail = leftRail(api);

            b.api.moveTo({ group: api.getPanel('tree')!.group });

            expect(b.group.id).toBe(rail.id);
            expect(b.api.location).toEqual({ type: 'edge', position: 'left' });
        });

        contract('panel.api.moveTo', 'keeps the panel instance and its content', () => {
            const { api } = setupDock();
            const { a2, b } = twoColumns(api);
            const element = a2.view.content.element;

            a2.api.moveTo({ group: b.group });

            expect(api.getPanel('a2')).toBe(a2);
            expect(a2.view.content.element).toBe(element);
            expect(RecordingContent.created.filter((c) => c.id === 'a2')).toHaveLength(1);
        });
    });

    contract('panel.api.close', 'removes the panel', () => {
        const { api } = setupDock();
        const { a, a2 } = twoColumns(api);
        expectTypeOf(a2.api.close).toEqualTypeOf<() => void>();

        a2.api.close();

        expect(api.getPanel('a2')).toBeUndefined();
        expect(a.group.panels.map((p) => p.id)).toEqual(['a']);
        expect(RecordingContent.created.find((c) => c.id === 'a2')?.disposed).toBe(true);
    });

    contract('panel.api.close', "is programmatic: removal events carry reason 'api'", () => {
        const { api } = setupDock();
        const { a2 } = twoColumns(api);
        const reasons: string[] = [];
        api.onDidRemovePanel((e) => reasons.push(e.reason));

        a2.api.close();

        expect(reasons).toEqual(['api']);
    });

    contract('panel.api.close', "inside batch({ reason: 'user' }) it reports a user close (custom tab buttons)", () => {
        const { api } = setupDock();
        const { a2 } = twoColumns(api);
        const reasons: string[] = [];
        api.onDidRemovePanel((e) => reasons.push(e.reason));

        api.batch(() => a2.api.close(), { reason: 'user' });

        expect(reasons).toEqual(['user']);
        expect(api.history.canUndo).toBe(true);
    });

    contract('panel.api.close', "the built-in tab close button reports reason 'user'", () => {
        const { api } = setupDock();
        const { a2 } = twoColumns(api);
        const reasons: string[] = [];
        api.onDidRemovePanel((e) => reasons.push(e.reason));

        const button = tabOf(a2).querySelector<HTMLElement>('.kx-default-tab-action');
        expect(button).not.toBeNull();
        fireEvent.click(button!);

        expect(api.getPanel('a2')).toBeUndefined();
        expect(reasons).toEqual(['user']);
    });

    contract('panel.api.setRenderer', 'switches the renderer and fires onDidRendererChange', () => {
        const { api } = setupDock();
        const panel = api.addPanel({ id: 'p', component: 'default' });
        expectTypeOf(panel.api.setRenderer).toEqualTypeOf<
            (renderer: DockPanelRenderer) => void
        >();
        expectTypeOf(panel.api.onDidRendererChange).toEqualTypeOf<
            DockEvent<RendererChangedEvent>
        >();
        const seen: DockPanelRenderer[] = [];
        panel.api.onDidRendererChange((e) => seen.push(e.renderer));

        panel.api.setRenderer('always');
        expect(panel.api.renderer).toBe('always');
        expect(
            panel.view.content.element.parentElement?.classList.contains(
                'kx-render-overlay'
            )
        ).toBe(true);
        expect(api.toJSON().panels.p.renderer).toBe('always');

        panel.api.setRenderer('onlyWhenVisible');
        expect(panel.api.renderer).toBe('onlyWhenVisible');
        expect(seen).toEqual(['always', 'onlyWhenVisible']);
    });
});

describe('group.api', () => {
    contract('group.api.id', "is the group's id", () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        expectTypeOf(a.group.api).toExtend<DockGroupPanelApi>();
        expectTypeOf(a.group.api.id).toEqualTypeOf<string>();

        expect(a.group.api.id).toBe(a.group.id);
        expect(api.groups.map((g) => g.api.id)).toContain(a.group.id);
    });

    contract('group.api.location', "is { type: 'grid' } or { type: 'edge', position }", () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        const rail = leftRail(api);
        expectTypeOf(a.group.api.location).toEqualTypeOf<DockGroupLocation>();
        expectTypeOf<DockGroupLocation['type']>().toEqualTypeOf<'grid' | 'edge'>();

        expect(a.group.api.location).toEqual({ type: 'grid' });
        expect(rail.location).toEqual({ type: 'edge', position: 'left' });
    });

    contract('group.api.width', "is the group's laid-out width", () => {
        const { api } = setupDock();
        const { a, b } = twoColumns(api);
        expectTypeOf(a.group.api.width).toEqualTypeOf<number>();

        expect(a.group.api.width).toBeGreaterThan(0);
        expect(a.group.api.width + b.group.api.width).toBe(1000);
    });

    contract('group.api.height', "is the group's laid-out height", () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        expectTypeOf(a.group.api.height).toEqualTypeOf<number>();

        expect(a.group.api.height).toBe(800);
        a.api.moveTo({ group: a.group, position: 'bottom' });
        expect(a.group.api.height).toBeLessThan(800);
    });

    contract('group.api.isActive', 'is true for the active group only', () => {
        const { api } = setupDock();
        const { a, b } = twoColumns(api);
        expectTypeOf(a.group.api.isActive).toEqualTypeOf<boolean>();

        expect(b.group.api.isActive).toBe(true);
        expect(a.group.api.isActive).toBe(false);
        a.api.setActive();
        expect(a.group.api.isActive).toBe(true);
        expect(b.group.api.isActive).toBe(false);
    });

    contract('group.api.setConstraints', 'bounds the size the layout gives the group', () => {
        const { api } = setupDock();
        const { a, b } = twoColumns(api);
        expectTypeOf(a.group.api.setConstraints).parameter(0).toExtend<GridConstraintChangeEvent>();

        a.group.api.setConstraints({ maximumWidth: 200 });
        api.layout(1000, 800, true);
        expect(a.group.maximumWidth).toBe(200);
        expect(a.group.api.width).toBeLessThanOrEqual(200);

        b.group.api.setConstraints({ minimumWidth: 900 });
        a.group.api.setConstraints({ maximumWidth: Number.POSITIVE_INFINITY });
        api.layout(1000, 800, true);
        expect(b.group.minimumWidth).toBe(900);
        expect(b.group.api.width).toBeGreaterThanOrEqual(900);
    });

    contract('group.api.expand', 'expands a collapsed rail; a no-op on a grid group', () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        leftRail(api);
        const railGroup = api.getPanel('tree')!.group;
        expectTypeOf(railGroup.api.expand).toEqualTypeOf<() => void>();

        railGroup.api.collapse();
        expect(railGroup.api.isCollapsed()).toBe(true);
        railGroup.api.expand();
        expect(railGroup.api.isCollapsed()).toBe(false);

        const width = a.group.api.width;
        a.group.api.expand();
        expect(a.group.api.isCollapsed()).toBe(false);
        expect(a.group.api.width).toBe(width);
    });
});

describe('edgeApi', () => {
    contract('edgeApi.id', 'is the id given to addEdgeGroup, and the group id', () => {
        const { api } = setupDock();
        const rail = leftRail(api);
        expectTypeOf(rail.id).toEqualTypeOf<string>();

        expect(rail.id).toBe('left-rail');
        expect(api.getEdgeGroup('left')!.id).toBe('left-rail');
        expect(api.getPanel('tree')!.group.id).toBe('left-rail');
    });

    contract('edgeApi.isCollapsed', 'is a method reporting the collapsed state', () => {
        const { api } = setupDock();
        const rail = leftRail(api);
        expectTypeOf(rail.isCollapsed).toEqualTypeOf<() => boolean>();

        expect(rail.isCollapsed()).toBe(false);
        rail.collapse();
        expect(rail.isCollapsed()).toBe(true);
        expect(api.getEdgeGroup('left')!.isCollapsed()).toBe(true);
    });

    contract('edgeApi.collapse', 'collapses the rail, saved in toJSON', () => {
        const { api } = setupDock();
        const rail = leftRail(api);
        expectTypeOf(rail.collapse).toEqualTypeOf<() => void>();
        const seen: boolean[] = [];
        rail.onDidCollapsedChange((e) => seen.push(e.isCollapsed));

        rail.collapse();
        rail.collapse();

        expect(rail.isCollapsed()).toBe(true);
        expect(seen).toEqual([true]);
        expect(api.toJSON().edgeGroups?.left?.collapsed).toBe(true);
        // The panel survives collapsing.
        expect(api.getPanel('tree')).toBeDefined();
    });

    contract('edgeApi.expand', 'expands the rail', () => {
        const { api } = setupDock();
        const rail = api.addEdgeGroup('right', { id: 'right-rail', collapsed: true });
        api.addPanel({
            id: 'chat',
            component: 'default',
            position: { referenceGroup: rail.id, direction: 'within' },
        });
        expectTypeOf(rail.expand).toEqualTypeOf<() => void>();
        const seen: boolean[] = [];
        rail.onDidCollapsedChange((e) => seen.push(e.isCollapsed));

        rail.expand();

        expect(rail.isCollapsed()).toBe(false);
        expect(seen).toEqual([false]);
        expect(api.toJSON().edgeGroups?.right?.collapsed).toBeFalsy();
    });

    contract('edgeApi.collapse', 'collapse and expand survive a fromJSON round trip', () => {
        const { api: source } = setupDock();
        leftRail(source).collapse();
        const json = source.toJSON();

        const { api } = setupDock();
        api.fromJSON(json);

        expect(api.getEdgeGroup('left')!.isCollapsed()).toBe(true);
        api.getEdgeGroup('left')!.expand();
        expect(api.getEdgeGroup('left')!.isCollapsed()).toBe(false);
    });
});
