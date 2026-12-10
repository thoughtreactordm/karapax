import { fireEvent } from '@testing-library/dom';
import type {
    DockActiveGroupChangeEvent,
    DockApi,
    DockDidActivePanelChangeEvent,
    DockDidDropEvent,
    DockDidMaximizedGroupChangeEvent,
    DockDndOverlayEvent,
    DockEvent,
    DockGroupEvent,
    DockInteractionEvent,
    DockPanelEvent,
    DockWillShowOverlayLocationEvent,
    GroupDragEvent,
    LayoutChangeEvent,
    TabDragEvent,
} from '../../src/index';
import {
    REGION,
    contentOf,
    contract,
    disposeDocks,
    externalDragOver,
    giveBox,
    setupDock,
    tabOf,
    twoColumns,
} from './harness';

/**
 * Kleron contract: dock events (`spec-architecture` section 5). Structural
 * events are transactional (W1-14): delivered once the layout is final, net
 * of their transaction, each with a `reason`.
 */

afterEach(() => {
    disposeDocks();
    vi.restoreAllMocks();
});

function interactions(api: DockApi): DockInteractionEvent[] {
    const starts: DockInteractionEvent[] = [];
    api.onDidStartInteraction((e) => starts.push(e));
    return starts;
}

describe('drag events', () => {
    contract('events.onWillDragPanel', 'fires with the panel when its tab starts a drag', () => {
        const { api } = setupDock();
        const { a2 } = twoColumns(api);
        expectTypeOf(api.onWillDragPanel).toEqualTypeOf<DockEvent<TabDragEvent>>();

        const seen: TabDragEvent[] = [];
        api.onWillDragPanel((e) => seen.push(e));
        const groupDrags: GroupDragEvent[] = [];
        api.onWillDragGroup((e) => groupDrags.push(e));

        fireEvent.dragStart(tabOf(a2));

        expect(seen).toHaveLength(1);
        expect(seen[0].panel).toBe(a2);
        expect(seen[0].nativeEvent.type).toBe('dragstart');
        expect(groupDrags).toHaveLength(0);
    });

    contract('events.onWillDragPanel', 'nativeEvent.preventDefault() cancels the drag', () => {
        const { api } = setupDock();
        const { a2 } = twoColumns(api);
        const starts = interactions(api);
        api.onWillDragPanel((e) => e.nativeEvent.preventDefault());

        fireEvent.dragStart(tabOf(a2));

        expect(starts).toHaveLength(0);
    });

    contract('events.onWillDragGroup', 'fires with the group when its header starts a drag', () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        expectTypeOf(api.onWillDragGroup).toEqualTypeOf<DockEvent<GroupDragEvent>>();

        const seen: GroupDragEvent[] = [];
        api.onWillDragGroup((e) => seen.push(e));
        const panelDrags: TabDragEvent[] = [];
        api.onWillDragPanel((e) => panelDrags.push(e));

        const header = a.group.element.querySelector<HTMLElement>('.kx-void-container');
        expect(header).not.toBeNull();
        fireEvent.dragStart(header!);

        expect(seen).toHaveLength(1);
        expect(seen[0].group).toBe(a.group);
        expect(panelDrags).toHaveLength(0);
    });

    contract('events.onWillDragGroup', 'nativeEvent.preventDefault() cancels the drag', () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        const starts = interactions(api);
        api.onWillDragGroup((e) => e.nativeEvent.preventDefault());

        fireEvent.dragStart(a.group.element.querySelector<HTMLElement>('.kx-void-container')!);

        expect(starts).toHaveLength(0);
    });
});

describe('external drags', () => {
    function setup() {
        const { api } = setupDock();
        const panels = twoColumns(api);
        const target = contentOf(panels.b.group);
        giveBox(target);
        return { api, ...panels, target };
    }

    function dropzones(element: HTMLElement): number {
        return element.querySelectorAll('.kx-drop-target-dropzone').length;
    }

    contract('events.onUnhandledDragOver', 'fires for a foreign drag over a group', () => {
        const { api, b, target } = setup();
        expectTypeOf(api.onUnhandledDragOver).toEqualTypeOf<
            DockEvent<DockDndOverlayEvent>
        >();

        const seen: DockDndOverlayEvent[] = [];
        api.onUnhandledDragOver((e) => seen.push(e));
        const native = externalDragOver(target, REGION.left);

        expect(seen.length).toBeGreaterThan(0);
        const event = seen[seen.length - 1];
        expect(event.nativeEvent).toBe(native);
        expect(event.target).toBe('content');
        expect(event.position).toBe('left');
        expect(event.group).toBe(b.group);
        expect(event.getData()).toBeUndefined();
    });

    contract('events.onUnhandledDragOver', 'no overlay unless accept() is called', () => {
        const { api, target } = setup();

        externalDragOver(target, REGION.left);
        expect(dropzones(target)).toBe(0);
        fireEvent.dragEnd(target);

        api.onUnhandledDragOver((e) => e.accept());
        externalDragOver(target, REGION.left);
        expect(dropzones(target)).toBe(1);
    });

    contract('events.onUnhandledDragOver', 'the 6.x name onUnhandledDragOverEvent is gone (no alias)', () => {
        const { api } = setupDock();
        expect('onUnhandledDragOverEvent' in api).toBe(false);
        expect(
            (api as unknown as Record<string, unknown>).onUnhandledDragOverEvent
        ).toBeUndefined();
    });

    contract('events.onWillShowOverlay', 'fires before a drop overlay shows, with kind and position', () => {
        const { api, b, target } = setup();
        expectTypeOf(api.onWillShowOverlay).toEqualTypeOf<
            DockEvent<DockWillShowOverlayLocationEvent>
        >();
        api.onUnhandledDragOver((e) => e.accept());

        const seen: DockWillShowOverlayLocationEvent[] = [];
        api.onWillShowOverlay((e) => seen.push(e));
        externalDragOver(target, REGION.left);

        expect(seen.length).toBeGreaterThan(0);
        const event = seen[seen.length - 1];
        expect(event.kind).toBe('content');
        expect(event.position).toBe('left');
        expect(event.group).toBe(b.group);
        // A DockApi over the same dock (not necessarily the same wrapper).
        expect(event.api.getPanel('b')).toBe(b);
        expect(dropzones(target)).toBe(1);
    });

    contract('events.onWillShowOverlay', 'preventDefault() hides the overlay and stops the drop', () => {
        const { api, target } = setup();
        api.onUnhandledDragOver((e) => e.accept());
        api.onWillShowOverlay((e) => e.preventDefault());
        const drops: DockDidDropEvent[] = [];
        api.onDidDrop((e) => drops.push(e));

        externalDragOver(target, REGION.left);
        expect(dropzones(target)).toBe(0);
        fireEvent.drop(target);

        expect(drops).toHaveLength(0);
    });

    contract('events.onDidDrop', 'delivers an accepted foreign drop with group and position', () => {
        const { api, b, target } = setup();
        expectTypeOf(api.onDidDrop).toEqualTypeOf<DockEvent<DockDidDropEvent>>();
        api.onUnhandledDragOver((e) => e.accept());

        const drops: DockDidDropEvent[] = [];
        api.onDidDrop((e) => drops.push(e));
        externalDragOver(target, REGION.left);
        fireEvent.drop(target);

        expect(drops).toHaveLength(1);
        const [drop] = drops;
        expect(drop.group).toBe(b.group);
        expect(drop.position).toBe('left');
        expect(drop.api.getPanel('b')).toBe(b);
        expect(drop.getData()).toBeUndefined();
        expect(drop.nativeEvent.type).toBe('drop');
        // The host decides what a foreign drop does; the layout is unchanged.
        expect(api.panels).toHaveLength(3);
    });

    contract('events.onDidDrop', 'the host can turn a drop into a panel at the drop position', () => {
        const { api, b, target } = setup();
        api.onUnhandledDragOver((e) => e.accept());
        api.onDidDrop((e) => {
            api.addPanel({
                id: 'dropped',
                component: 'default',
                position: { referenceGroup: e.group!, direction: 'left' },
            });
        });

        externalDragOver(target, REGION.left);
        fireEvent.drop(target);

        const dropped = api.getPanel('dropped');
        expect(dropped).toBeDefined();
        expect(dropped!.group).not.toBe(b.group);
        expect(api.groups).toHaveLength(3);
    });
});

describe('structural events', () => {
    contract('events.onDidAddPanel', 'fires once per added panel with { panel, reason }', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidAddPanel).toEqualTypeOf<DockEvent<DockPanelEvent>>();

        const seen: string[] = [];
        api.onDidAddPanel((e) => {
            // Delivered once the layout is final.
            expect(api.getPanel(e.panel.id)).toBe(e.panel);
            seen.push(`${e.panel.id}:${e.reason}`);
        });
        twoColumns(api);

        expect(seen).toEqual(['a:api', 'a2:api', 'b:api']);
    });

    contract('events.onDidAddPanel', 'fromJSON reports its panels with reason restore', () => {
        const { api: source } = setupDock();
        twoColumns(source);
        const json = source.toJSON();

        const { api } = setupDock();
        const seen: string[] = [];
        api.onDidAddPanel((e) => seen.push(`${e.panel.id}:${e.reason}`));
        api.fromJSON(json);

        expect(seen.sort()).toEqual(['a2:restore', 'a:restore', 'b:restore']);
    });

    contract('events.onDidRemovePanel', 'fires with { panel, reason } for each removal', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidRemovePanel).toEqualTypeOf<DockEvent<DockPanelEvent>>();
        const { a2 } = twoColumns(api);

        const seen: string[] = [];
        api.onDidRemovePanel((e) => seen.push(`${e.panel.id}:${e.reason}`));
        a2.api.close();
        api.clear();

        expect(seen).toEqual(['a2:api', 'a:clear', 'b:clear']);
    });

    contract('events.onDidRemovePanel', 'a panel moved between groups is not removed', () => {
        const { api } = setupDock();
        const { a2, b } = twoColumns(api);
        const removed: string[] = [];
        api.onDidRemovePanel((e) => removed.push(e.panel.id));
        const added: string[] = [];
        api.onDidAddPanel((e) => added.push(e.panel.id));

        a2.api.moveTo({ group: b.group });

        expect(removed).toEqual([]);
        expect(added).toEqual([]);
    });

    contract('events.onDidAddGroup', 'fires with { group, reason }', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidAddGroup).toEqualTypeOf<DockEvent<DockGroupEvent>>();

        const seen: string[] = [];
        api.onDidAddGroup((e) => {
            expect(api.groups).toContain(e.group);
            seen.push(e.reason);
        });
        const { a, b } = twoColumns(api);
        const rail = api.addEdgeGroup('left', { id: 'left-rail' });

        expect(seen).toEqual(['api', 'api', 'api']);
        expect(api.groups.map((g) => g.id).sort()).toEqual(
            [a.group.id, b.group.id, rail.id].sort()
        );
    });

    contract('events.onDidRemoveGroup', 'fires with { group, reason } when a group goes', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidRemoveGroup).toEqualTypeOf<DockEvent<DockGroupEvent>>();
        const { b } = twoColumns(api);
        const bGroup = b.group;

        const seen: DockGroupEvent[] = [];
        api.onDidRemoveGroup((e) => seen.push(e));
        b.api.close();

        expect(seen).toHaveLength(1);
        expect(seen[0].group).toBe(bGroup);
        expect(seen[0].reason).toBe('api');
    });

    contract('events.onDidRemoveGroup', 'a group added and removed in one batch is never reported', () => {
        const { api } = setupDock();
        twoColumns(api);
        const added: string[] = [];
        const removed: string[] = [];
        api.onDidAddGroup((e) => added.push(e.group.id));
        api.onDidRemoveGroup((e) => removed.push(e.group.id));

        api.batch(() => {
            const group = api.addGroup();
            api.removeGroup(group);
        });

        expect(added).toEqual([]);
        expect(removed).toEqual([]);
    });
});

describe('active and maximized events', () => {
    contract('events.onDidActivePanelChange', 'fires with { panel, origin, reason }', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidActivePanelChange).toEqualTypeOf<
            DockEvent<DockDidActivePanelChangeEvent>
        >();
        expectTypeOf<DockDidActivePanelChangeEvent['origin']>().toEqualTypeOf<
            'user' | 'api'
        >();
        const { a } = twoColumns(api);

        const seen: DockDidActivePanelChangeEvent[] = [];
        api.onDidActivePanelChange((e) => seen.push(e));
        a.api.setActive();
        a.api.setActive();

        expect(seen).toHaveLength(1);
        expect(seen[0].panel).toBe(a);
        expect(seen[0].origin).toBe('api');
        expect(seen[0].reason).toBe('api');
    });

    contract('events.onDidActivePanelChange', 'a user click reports origin user', () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        const seen: DockDidActivePanelChangeEvent[] = [];
        api.onDidActivePanelChange((e) => seen.push(e));

        fireEvent.pointerDown(tabOf(a));

        expect(seen.map((e) => [e.panel?.id, e.origin])).toEqual([['a', 'user']]);
    });

    contract('events.onDidActivePanelChange', 'fires with undefined once the last panel goes', () => {
        const { api } = setupDock();
        const panel = api.addPanel({ id: 'only', component: 'default' });
        const seen: Array<string | undefined> = [];
        api.onDidActivePanelChange((e) => seen.push(e.panel?.id));

        panel.api.close();

        expect(seen).toEqual([undefined]);
        expect(api.activePanel).toBeUndefined();
    });

    contract('events.onDidActiveGroupChange', 'fires with { group, reason }', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidActiveGroupChange).toEqualTypeOf<
            DockEvent<DockActiveGroupChangeEvent>
        >();
        const { a, a2, b } = twoColumns(api);

        const seen: Array<[string | undefined, string]> = [];
        api.onDidActiveGroupChange((e) => seen.push([e.group?.id, e.reason]));
        a.api.setActive();
        a2.api.setActive(); // same group: no event
        b.api.setActive();

        expect(seen).toEqual([
            [a.group.id, 'api'],
            [b.group.id, 'api'],
        ]);
    });

    contract('events.onDidMaximizedGroupChange', 'fires with { group, isMaximized } on enter and exit', () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidMaximizedGroupChange).toEqualTypeOf<
            DockEvent<DockDidMaximizedGroupChangeEvent>
        >();
        const { a } = twoColumns(api);

        const seen: Array<[string, boolean]> = [];
        api.onDidMaximizedGroupChange((e) => seen.push([e.group.id, e.isMaximized]));
        api.maximizeGroup(a);
        api.exitMaximizedGroup();

        expect(seen).toEqual([
            [a.group.id, true],
            [a.group.id, false],
        ]);
    });
});

describe('onDidLayoutChange', () => {
    /** `onDidLayoutChange` is delivered in a microtask. */
    const settle = () => Promise.resolve();

    contract('events.onDidLayoutChange', 'fires with { reason } in a microtask after a change', async () => {
        const { api } = setupDock();
        expectTypeOf(api.onDidLayoutChange).toEqualTypeOf<
            DockEvent<LayoutChangeEvent>
        >();
        const { a2, b } = twoColumns(api);
        await settle();

        const reasons: string[] = [];
        api.onDidLayoutChange((e) => reasons.push(e.reason));
        a2.api.moveTo({ group: b.group });
        expect(reasons).toEqual([]);

        await settle();
        expect(reasons).toEqual(['api']);
    });

    contract('events.onDidLayoutChange', 'coalesces: once per batch, once per synchronous run', async () => {
        const { api } = setupDock();
        const reasons: string[] = [];
        api.onDidLayoutChange((e) => reasons.push(e.reason));

        api.batch(
            () => {
                twoColumns(api);
                api.addEdgeGroup('left', { id: 'left-rail' });
            },
            { reason: 'open-workspace' }
        );
        await settle();
        expect(reasons).toEqual(['open-workspace']);

        // Separate calls in one synchronous run: one event, last reason.
        api.getPanel('a2')!.api.moveTo({ group: api.getPanel('b')!.group });
        api.clear();
        await settle();
        expect(reasons).toEqual(['open-workspace', 'clear']);
    });

    contract('events.onDidLayoutChange', 'fromJSON and clear report their own reasons', async () => {
        const { api: source } = setupDock();
        twoColumns(source);
        const json = source.toJSON();

        const { api } = setupDock();
        const reasons: string[] = [];
        api.onDidLayoutChange((e) => reasons.push(e.reason));
        api.fromJSON(json);
        await settle();
        api.clear();
        await settle();

        expect(reasons).toEqual(['restore', 'clear']);
    });

    contract('events.onDidLayoutChange', 'a listener only hears changes made after it subscribed', async () => {
        const { api } = setupDock();
        twoColumns(api);
        const reasons: string[] = [];
        api.onDidLayoutChange((e) => reasons.push(e.reason));

        await settle();
        expect(reasons).toEqual([]);
    });
});
