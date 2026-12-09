import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { IContentRenderer } from '../../dock/types';
import type { IDockPanel } from '../../dock/dockPanel';
import type { Position } from '../../dnd/droptarget';
import { layoutEquals, withoutActivation } from '../../dock/historyMerge';

/**
 * W1-19: layout undo/redo. One step per committed change whose reason is
 * recorded; undo/redo go through the reconciling restore and leave
 * unrecorded changes in place.
 */

let inits = new Map<string, number>();

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor(readonly id: string) {}

    init(): void {
        inits.set(this.id, (inits.get(this.id) ?? 0) + 1);
    }
}

let dock: DockComponent;
let api: DockApi;
let container: HTMLElement;

function create(options: Partial<ConstructorParameters<typeof DockComponent>[1]> = {}) {
    dock?.dispose();
    container?.remove();
    inits = new Map();
    container = document.createElement('div');
    document.body.appendChild(container);
    dock = new DockComponent(container, {
        createComponent: (o) => new TestContent(o.id),
        ...options,
    });
    dock.layout(1000, 500);
    api = dock.api;
}

beforeEach(() => create());

afterEach(() => {
    dock.dispose();
    container.remove();
});

/** A change the user made (as a gesture would be tagged). */
const user = (fn: () => void) => api.batch(fn, { reason: 'user' });

function panelIds(): string[] {
    return api.panels.map((panel) => panel.id).sort();
}

function groupOf(id: string): string {
    return api.getPanel(id)!.group.id;
}

function twoGroups(): void {
    api.addPanel({ id: 'a', component: 'default' });
    api.addPanel({ id: 'b', component: 'default' });
    api.addPanel({
        id: 'c',
        component: 'default',
        position: { referencePanel: 'a', direction: 'right' },
    });
}

describe('history: what is recorded', () => {
    test('api calls are not recorded by default', () => {
        twoGroups();
        expect(api.history.canUndo).toBe(false);
    });

    test('a user batch is one undo step', () => {
        twoGroups();
        user(() => {
            api.addPanel({ id: 'd', component: 'default' });
            api.addPanel({ id: 'e', component: 'default' });
        });
        expect(api.history.canUndo).toBe(true);
        expect(api.history.undo()).toBe(true);
        expect(panelIds()).toEqual(['a', 'b', 'c']);
        expect(api.history.canUndo).toBe(false);
    });

    test('a host-labelled batch is one undo step', () => {
        twoGroups();
        api.batch(
            () => {
                api.removePanel(api.getPanel('b')!);
                api.addPanel({ id: 'd', component: 'default' });
            },
            { reason: 'kleron:mode-flip' }
        );
        expect(api.history.canUndo).toBe(true);
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c']);
        expect(api.history.canUndo).toBe(false);
    });

    test('recordReasons opts built-in reasons in', () => {
        create({ history: { recordReasons: ['api'] } });
        api.addPanel({ id: 'a', component: 'default' });
        expect(api.history.canUndo).toBe(true);
        api.history.undo();
        expect(panelIds()).toEqual([]);
    });

    test('restore and clear are not recorded unless listed', () => {
        twoGroups();
        const saved = api.toJSON();
        api.clear();
        api.fromJSON(saved);
        expect(api.history.canUndo).toBe(false);

        api.updateOptions({ history: { recordReasons: ['clear'] } });
        api.clear();
        expect(api.history.canUndo).toBe(true);
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c']);
    });

    test('undo and redo are never recorded, even when listed', () => {
        create({ history: { recordReasons: ['undo', 'redo'] } });
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        api.history.undo();
        expect(api.history.canUndo).toBe(false);
        api.history.redo();
        expect(api.history.canUndo).toBe(true);
        expect(api.history.canRedo).toBe(false);
    });

    test('activation alone is not an undo step', () => {
        twoGroups();
        user(() => api.getPanel('a')!.api.setActive());
        user(() => api.getPanel('b')!.api.setActive());
        expect(api.history.canUndo).toBe(false);
    });

    test('a rolled-back batch is not recorded', () => {
        twoGroups();
        expect(() =>
            user(() => {
                api.addPanel({ id: 'd', component: 'default' });
                throw new Error('boom');
            })
        ).toThrow('boom');
        expect(api.history.canUndo).toBe(false);
    });

    test('a new step clears the redo stack', () => {
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        api.history.undo();
        expect(api.history.canRedo).toBe(true);
        user(() => api.addPanel({ id: 'e', component: 'default' }));
        expect(api.history.canRedo).toBe(false);
    });

    test('changes made by undo carry the undo / redo reason', () => {
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        const reasons: string[] = [];
        api.onDidRemovePanel((e) => reasons.push(`remove:${e.panel.id}:${e.reason}`));
        api.onDidAddPanel((e) => reasons.push(`add:${e.panel.id}:${e.reason}`));
        api.history.undo();
        api.history.redo();
        expect(reasons).toEqual(['remove:d:undo', 'add:d:redo']);
    });
});

describe('history: api', () => {
    test('onDidChange reports canUndo / canRedo, after the change events', () => {
        twoGroups();
        const log: string[] = [];
        api.onDidAddPanel((e) => log.push(`add:${e.panel.id}`));
        api.history.onDidChange((e) => log.push(`history:${e.canUndo}/${e.canRedo}`));
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        api.history.undo();
        api.history.redo();
        api.history.clear();
        expect(log).toEqual([
            'add:d',
            'history:true/false',
            'history:false/true',
            'add:d',
            'history:true/false',
            'history:false/false',
        ]);
    });

    test('depth caps the number of steps, dropping the oldest', () => {
        create({ history: { depth: 2 } });
        for (const id of ['a', 'b', 'c']) {
            user(() => api.addPanel({ id, component: 'default' }));
        }
        expect(api.history.undo()).toBe(true);
        expect(api.history.undo()).toBe(true);
        expect(api.history.undo()).toBe(false);
        expect(panelIds()).toEqual(['a']);

        api.history.depth = 0;
        user(() => api.addPanel({ id: 'z', component: 'default' }));
        expect(api.history.canUndo).toBe(false);
    });

    test('undo inside a batch does nothing', () => {
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        let result: boolean | undefined;
        api.batch(() => {
            result = api.history.undo();
        });
        warn.mockRestore();
        expect(result).toBe(false);
        expect(panelIds()).toContain('d');
        expect(api.history.canUndo).toBe(true);
    });

    test('undo with nothing to undo returns false', () => {
        expect(api.history.undo()).toBe(false);
        expect(api.history.redo()).toBe(false);
    });
});

describe('history: reconciling restore', () => {
    test('undo restores the exact layout and redo the exact result', () => {
        twoGroups();
        const before = api.toJSON();
        user(() => {
            api.getPanel('b')!.api.moveTo({
                group: api.getPanel('c')!.group,
                position: 'bottom',
            });
            api.getPanel('a')!.api.moveTo({
                group: api.getPanel('c')!.group,
                position: 'center',
            });
        });
        const after = api.toJSON();
        api.history.undo();
        expect(api.toJSON()).toEqual(before);
        api.history.redo();
        expect(api.toJSON()).toEqual(after);
    });

    test('panels that still exist are reused, not recreated', () => {
        twoGroups();
        const a = api.getPanel('a');
        const c = api.getPanel('c');
        user(() => {
            a!.api.moveTo({ group: c!.group, position: 'center' });
            api.removePanel(api.getPanel('b')!);
        });
        api.history.undo();
        expect(api.getPanel('a')).toBe(a);
        expect(api.getPanel('c')).toBe(c);
        expect(inits.get('a')).toBe(1);
        expect(inits.get('c')).toBe(1);
        // `b` was destroyed by the step, so undo built it again through the
        // component factory.
        expect(api.getPanel('b')).toBeDefined();
        expect(inits.get('b')).toBe(2);
    });

    test('an api addPanel between two user gestures survives undoing the later one', () => {
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        api.addPanel({ id: 'x', component: 'default' });
        user(() => api.removePanel(api.getPanel('a')!));
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c', 'd', 'x']);
    });

    test('an api addPanel after both gestures survives undoing both', () => {
        twoGroups();
        user(() => api.addPanel({ id: 'd', component: 'default' }));
        user(() =>
            api.getPanel('b')!.api.moveTo({
                group: api.getPanel('c')!.group,
                position: 'right',
            })
        );
        const xGroup = api.getPanel('a')!.group;
        api.addPanel({
            id: 'x',
            component: 'default',
            position: { referenceGroup: xGroup.id, direction: 'within' },
        });
        api.history.undo();
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c', 'x']);
        expect(groupOf('x')).toBe(xGroup.id);
        expect(groupOf('b')).toBe(groupOf('a'));

        api.history.redo();
        api.history.redo();
        expect(panelIds()).toEqual(['a', 'b', 'c', 'd', 'x']);
        expect(groupOf('b')).not.toBe(groupOf('a'));
        expect(groupOf('b')).not.toBe(groupOf('c'));
    });

    test('an api-created group survives undoing an earlier gesture', () => {
        twoGroups();
        user(() => api.removePanel(api.getPanel('b')!));
        api.addPanel({
            id: 'x',
            component: 'default',
            position: { referencePanel: 'c', direction: 'below' },
        });
        const xGroup = groupOf('x');
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c', 'x']);
        expect(groupOf('x')).toBe(xGroup);
        expect(api.groups).toHaveLength(3);
    });

    test('a later change to the same panel wins', () => {
        twoGroups();
        const right = api.getPanel('c')!.group;
        user(() => api.getPanel('b')!.api.moveTo({ group: right, position: 'center' }));
        // The host moves `b` again; undoing the user's move must not drag it
        // back over the host's decision. Nothing else changed, so the step
        // is skipped.
        api.getPanel('b')!.api.moveTo({ group: right, position: 'bottom' });
        const hostGroup = groupOf('b');
        expect(api.history.undo()).toBe(false);
        expect(groupOf('b')).toBe(hostGroup);
        expect(api.history.canRedo).toBe(true);
    });

    test('later api resizes of other groups survive undo', () => {
        twoGroups();
        api.addPanel({
            id: 'd',
            component: 'default',
            position: { referencePanel: 'c', direction: 'below' },
        });
        user(() => api.removePanel(api.getPanel('b')!));
        api.getPanel('d')!.group.api.setSize({ height: 120 });
        const height = api.getPanel('d')!.group.api.height;
        api.history.undo();
        expect(panelIds()).toEqual(['a', 'b', 'c', 'd']);
        expect(api.getPanel('d')!.group.api.height).toBe(height);
    });

    test('a group the step emptied away is restored', () => {
        twoGroups();
        api.addPanel({
            id: 'd',
            component: 'default',
            position: { referencePanel: 'c', direction: 'below' },
        });
        const dGroup = api.getPanel('d')!.group.id;
        user(() => api.getPanel('d')!.api.moveTo({ group: api.getPanel('a')!.group }));
        expect(api.getGroup(dGroup)).toBeUndefined();
        api.history.undo();
        expect(groupOf('d')).toBe(dGroup);
    });

    test('a panel whose old group was removed later is re-homed', () => {
        twoGroups();
        const left = api.getPanel('a')!.group.id;
        user(() => {
            api.getPanel('b')!.api.moveTo({ group: api.getPanel('c')!.group });
            api.addPanel({ id: 'd', component: 'default', position: { referencePanel: 'c', direction: 'below' } });
        });
        // The host removes the group `b` came from.
        api.removePanel(api.getPanel('a')!);
        expect(api.getGroup(left)).toBeUndefined();
        api.history.undo();
        expect(panelIds()).toEqual(['b', 'c']);
        expect(api.getGroup(left)).toBeUndefined();
    });

    test('tab reorder is undone without losing a tab added later', () => {
        api.addPanel({ id: 'a', component: 'default' });
        api.addPanel({ id: 'b', component: 'default' });
        api.addPanel({ id: 'c', component: 'default' });
        const group = api.getPanel('a')!.group;
        user(() => api.getPanel('c')!.api.moveTo({ group, index: 0 }));
        expect(group.panels.map((p) => p.id)).toEqual(['c', 'a', 'b']);
        api.addPanel({ id: 'x', component: 'default' });
        api.history.undo();
        // `c` goes back behind `b`; `x` keeps its place after `b`.
        expect(api.getPanel('a')!.group.panels.map((p) => p.id)).toEqual([
            'a',
            'b',
            'x',
            'c',
        ]);
    });

    test('edge rails: moving a panel into a rail is undone', () => {
        twoGroups();
        api.addEdgeGroup('left', { id: 'left-rail', initialSize: 200 });
        const rail = dock.getPanel('left-rail')!;
        const before = api.toJSON();
        user(() => api.getPanel('b')!.api.moveTo({ group: rail }));
        expect(groupOf('b')).toBe('left-rail');
        api.history.undo();
        expect(api.toJSON()).toEqual(before);
        api.history.redo();
        expect(groupOf('b')).toBe('left-rail');
    });
});

describe('history: continuous gestures', () => {
    test('one sash drag is one undo step', () => {
        twoGroups();
        const before = api.toJSON();
        const sash = container.querySelector('.kx-sash');
        expect(sash).not.toBeNull();
        sash!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        // Several resize steps in the course of the drag.
        const group = api.getPanel('a')!.group;
        for (const width of [450, 400, 350, 300]) {
            dock.withOrigin('user', () => group.api.setSize({ width }));
        }
        document.dispatchEvent(new Event('pointerup'));
        expect(api.history.canUndo).toBe(true);
        api.history.undo();
        expect(api.toJSON()).toEqual(before);
        expect(api.history.canUndo).toBe(false);
    });
});

// ------------------------------------------------------------ property test

function mulberry32(seed: number): () => number {
    let a = seed;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('history: property', () => {
    const directions = ['left', 'right', 'above', 'below', 'within'] as const;
    const positions: Position[] = ['center', 'left', 'right', 'top', 'bottom'];
    // Few enough groups in a big enough dock that no group is squeezed below
    // its minimum size: a restore re-applies size constraints, so a layout
    // that breaks them could not be reproduced exactly by any restore.
    const MAX_PANELS = 7;
    const MAX_GROUPS = 5;

    function randomStep(random: () => number, next: () => string): void {
        const pick = <T,>(items: readonly T[]): T =>
            items[Math.floor(random() * items.length)];
        const panels = api.panels as IDockPanel[];
        const groups = api.groups;
        const crowded = groups.length >= MAX_GROUPS;
        const kinds =
            panels.length < 2
                ? (['add'] as const)
                : panels.length >= MAX_PANELS
                  ? (['remove', 'move', 'move', 'reorder', 'resize', 'rail'] as const)
                  : (['add', 'add', 'remove', 'move', 'move', 'reorder', 'resize', 'rail'] as const);
        switch (pick(kinds)) {
            case 'add': {
                const reference = panels.length > 0 ? pick(panels) : undefined;
                api.addPanel({
                    id: next(),
                    component: 'default',
                    position: reference
                        ? {
                              referencePanel: reference.id,
                              direction: crowded ? 'within' : pick(directions),
                          }
                        : undefined,
                });
                break;
            }
            case 'remove':
                api.removePanel(pick(panels));
                break;
            case 'move': {
                const panel = pick(panels);
                const group = pick(groups);
                let position = crowded ? 'center' : pick(positions);
                if (
                    (group === panel.group && group.panels.length === 1) ||
                    group.api.location.type !== 'grid'
                ) {
                    // Splitting beside a rail is not supported.
                    position = 'center';
                }
                panel.api.moveTo({ group, position });
                break;
            }
            case 'reorder': {
                const panel = pick(panels);
                panel.api.moveTo({
                    group: panel.group,
                    index: Math.floor(random() * panel.group.panels.length),
                });
                break;
            }
            case 'resize': {
                const group = pick(groups);
                group.api.setSize({
                    width: 150 + Math.floor(random() * 300),
                    height: 150 + Math.floor(random() * 300),
                });
                break;
            }
            case 'rail': {
                const rail = dock.getPanel('left-rail');
                if (rail) {
                    pick(panels).api.moveTo({ group: rail });
                }
                break;
            }
        }
    }

    test.each(Array.from({ length: 60 }, (_, i) => i + 1))(
        'seed %i: undo all returns to the start, redo all to the end',
        (seed) => {
            dock.layout(2400, 1600);
            const random = mulberry32(seed);
            let counter = 0;
            const next = () => `p${++counter}`;
            if (seed % 2 === 0) {
                api.addEdgeGroup('left', {
                    id: 'left-rail',
                    initialSize: 180,
                    removeWhenEmpty: false,
                });
            }
            for (let i = 0; i < 3; i++) {
                api.addPanel({ id: next(), component: 'default' });
            }
            const initial = api.toJSON();

            // Only recorded mutations: a step that changed nothing but the
            // active tab or group is not an undo step, so roll it back.
            const skip = new Error('activation only');
            let steps = 0;
            for (let i = 0; i < 12; i++) {
                const before = api.toJSON();
                try {
                    user(() => {
                        randomStep(random, next);
                        if (
                            layoutEquals(
                                withoutActivation(before),
                                withoutActivation(api.toJSON())
                            )
                        ) {
                            throw skip;
                        }
                    });
                    steps++;
                } catch (err) {
                    if (err !== skip) {
                        throw err;
                    }
                    expect(api.toJSON()).toEqual(before);
                }
            }
            const final = api.toJSON();
            expect(steps).toBeGreaterThan(2);

            let undos = 0;
            while (api.history.canUndo) {
                expect(api.history.undo()).toBe(true);
                undos++;
            }
            expect(undos).toBe(steps);
            expect(api.toJSON()).toEqual(initial);

            while (api.history.canRedo) {
                expect(api.history.redo()).toBe(true);
            }
            expect(api.toJSON()).toEqual(final);
        }
    );

    test.each(Array.from({ length: 40 }, (_, i) => i + 1))(
        'seed %i: panels the host added in between survive undo all',
        (seed) => {
            dock.layout(2400, 1600);
            const random = mulberry32(seed * 7919);
            let counter = 0;
            const next = () => `p${++counter}`;
            for (let i = 0; i < 3; i++) {
                api.addPanel({ id: next(), component: 'default' });
            }
            const initial = new Set(panelIds());
            const hostAdded = new Set<string>();

            for (let i = 0; i < 12; i++) {
                if (random() < 0.3 && api.panels.length < MAX_PANELS) {
                    const id = `host${i}`;
                    const reference = api.panels[Math.floor(random() * api.panels.length)];
                    api.addPanel({
                        id,
                        component: 'default',
                        position: {
                            referencePanel: reference.id,
                            direction: api.groups.length >= MAX_GROUPS ? 'within' : 'below',
                        },
                    });
                    hostAdded.add(id);
                } else {
                    user(() => randomStep(random, next));
                }
            }
            const final = panelIds();

            while (api.history.canUndo) {
                api.history.undo();
            }
            expect(panelIds()).toEqual([...initial, ...hostAdded].sort());

            while (api.history.canRedo) {
                api.history.redo();
            }
            expect(panelIds()).toEqual(final);
        }
    );
});
