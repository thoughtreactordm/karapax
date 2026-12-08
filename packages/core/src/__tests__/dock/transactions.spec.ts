import { DockComponent } from '../../dock/dockComponent';
import type { DockApi } from '../../api/component.api';
import type { IContentRenderer } from '../../dock/types';
import type { LayoutChangeReason } from '../../dock/transaction';
import type { TabDragEvent } from '../../dock/components/titlebar/tabsContainer';

/**
 * W1-14 / pain point P3: `batch()`, `clear()` and `fromJSON()` are
 * transactions. Public (`api.onDid*`) events fire only at commit, net of
 * what happened inside, in a fixed order, tagged with a reason.
 */

const contents = new Map<string, TestContent>();

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');
    inits = 0;
    disposals = 0;

    constructor(readonly id: string) {
        contents.set(id, this);
    }

    init(): void {
        this.inits++;
    }

    dispose(): void {
        this.disposals++;
    }
}

let dock: DockComponent;
let api: DockApi;
let container: HTMLElement;

beforeEach(() => {
    contents.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    dock = new DockComponent(container, {
        createComponent: (o) => new TestContent(o.id),
    });
    dock.layout(1000, 500);
    api = dock.api;
});

afterEach(() => {
    dock.dispose();
    container.remove();
});

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Record every public layout event as `name:subject:reason`. */
function record(): string[] {
    const log: string[] = [];
    api.onDidRemovePanel((e) => log.push(`removePanel:${e.panel.id}:${e.reason}`));
    api.onDidRemoveGroup((e) => log.push(`removeGroup:${e.group.id}:${e.reason}`));
    api.onDidAddGroup((e) => log.push(`addGroup:${e.group.id}:${e.reason}`));
    api.onDidAddPanel((e) => log.push(`addPanel:${e.panel.id}:${e.reason}`));
    api.onDidMovePanel((e) => log.push(`movePanel:${e.panel.id}:${e.reason}`));
    api.onDidActiveGroupChange((e) =>
        log.push(`activeGroup:${e.group?.id}:${e.reason}`)
    );
    api.onDidActivePanelChange((e) =>
        log.push(`activePanel:${e.panel?.id}:${e.reason}`)
    );
    api.onDidMaximizedGroupChange((e) =>
        log.push(`maximized:${e.group.id}=${e.isMaximized}:${e.reason}`)
    );
    api.onDidLayoutChange((e) => log.push(`layout:${e.reason}`));
    return log;
}

const names = (log: string[]) => log.map((entry) => entry.split(':')[0]);

function twoGroups(): void {
    api.addPanel({ id: 'a', component: 'default' });
    api.addPanel({ id: 'b', component: 'default' });
    api.addPanel({
        id: 'c',
        component: 'default',
        position: { referencePanel: 'a', direction: 'right' },
    });
}

describe('transactions', () => {
    describe('P3: no listener runs mid-flight', () => {
        test('clear() reports removals only once the layout is empty', () => {
            twoGroups();

            const seen: number[] = [];
            api.onDidRemovePanel(() => {
                expect(dock.transactions.current).toBeUndefined();
                seen.push(api.panels.length);
            });
            api.onDidRemoveGroup(() => {
                expect(api.groups.length).toBe(0);
            });

            api.clear();

            expect(seen).toEqual([0, 0, 0]);
        });

        test('fromJSON() reports only the final state', () => {
            twoGroups();
            const target = api.toJSON();
            api.clear();
            api.addPanel({ id: 'x', component: 'default' });

            const removed: string[] = [];
            const added: string[] = [];
            api.onDidRemovePanel((e) => {
                expect(dock.transactions.current).toBeUndefined();
                expect(api.panels.map((p) => p.id).sort()).toEqual([
                    'a',
                    'b',
                    'c',
                ]);
                removed.push(e.panel.id);
            });
            api.onDidAddPanel((e) => {
                expect(api.getPanel(e.panel.id)).toBe(e.panel);
                expect(api.panels.length).toBe(3);
                added.push(e.panel.id);
            });

            api.fromJSON(target);

            expect(removed).toEqual(['x']);
            expect(added.sort()).toEqual(['a', 'b', 'c']);
        });

        test('a listener that reads during a nested removal sees no half-cleared layout', () => {
            twoGroups();
            const sizes = new Set<number>();
            api.onDidRemovePanel(() => sizes.add(api.panels.length));

            api.batch(() => {
                api.removePanel(api.getPanel('a')!);
                api.removePanel(api.getPanel('b')!);
            });

            expect([...sizes]).toEqual([1]);
        });
    });

    describe('net events', () => {
        test('add then remove in one batch emits nothing', async () => {
            twoGroups();
            await settle();
            const log = record();

            api.batch(() => {
                const panel = api.addPanel({ id: 'temp', component: 'default' });
                expect(api.getPanel('temp')).toBe(panel);
                api.removePanel(panel);
                expect(api.getPanel('temp')).toBeUndefined();
            });
            await settle();

            expect(log).toEqual([]);
        });

        test('getPanel(id) works inside onDidAddPanel', () => {
            const found: boolean[] = [];
            api.onDidAddPanel((e) => {
                found.push(api.getPanel(e.panel.id) === e.panel);
            });

            api.batch(() => {
                api.addPanel({ id: 'a', component: 'default' });
                api.addPanel({ id: 'b', component: 'default' });
            });

            expect(found).toEqual([true, true]);
        });

        test('events fire in the fixed order, then one layout change', async () => {
            twoGroups();
            await settle();
            const log = record();

            api.batch(() => {
                // Removes group 2 (with c), adds a new group with d.
                api.removePanel(api.getPanel('c')!);
                api.addPanel({
                    id: 'd',
                    component: 'default',
                    position: { referencePanel: 'a', direction: 'below' },
                });
            });
            await settle();

            expect(names(log)).toEqual([
                'removePanel',
                'removeGroup',
                'addGroup',
                'addPanel',
                'activeGroup',
                'activePanel',
                'layout',
            ]);
        });

        test('a move between groups is one move, not a remove plus an add', async () => {
            twoGroups();
            await settle();
            const log = record();
            const from = api.getPanel('b')!.group;

            let movedFrom: unknown;
            api.onDidMovePanel((e) => (movedFrom = e.from));

            api.batch(() => {
                api.getPanel('b')!.api.moveTo({
                    group: api.getPanel('c')!.group,
                });
            });

            expect(names(log).filter((n) => /Panel$/.test(n) && n !== 'activePanel')).toEqual([
                'movePanel',
            ]);
            expect(movedFrom).toBe(from);
        });

        test('a panel moved away and back again emits nothing structural', () => {
            twoGroups();
            const log = record();
            const home = api.getPanel('b')!.group;
            const active = api.activePanel;

            api.batch(() => {
                const panel = api.getPanel('b')!;
                panel.api.moveTo({ group: api.getPanel('c')!.group });
                panel.api.moveTo({ group: home, index: 1 });
                active?.api.setActive();
            });

            expect(
                names(log).filter((n) => n === 'addPanel' || n === 'removePanel')
            ).toEqual([]);
        });
    });

    describe('reasons', () => {
        test('a host reason tags every event of the batch', async () => {
            twoGroups();
            await settle();
            const log = record();

            api.batch(
                () => {
                    api.removePanel(api.getPanel('c')!);
                    api.addPanel({
                        id: 'd',
                        component: 'default',
                        position: { referencePanel: 'a', direction: 'below' },
                    });
                    api.maximizeGroup(api.getPanel('d')!);
                },
                { reason: 'kleron:mode-flip' }
            );
            await settle();

            expect(log.length).toBeGreaterThan(5);
            expect(names(log)).toContain('maximized');
            expect(names(log)).toContain('layout');
            for (const entry of log) {
                expect(entry.endsWith(':kleron:mode-flip')).toBe(true);
            }
        });

        test('unbatched API calls are tagged api; clear and fromJSON use their own reasons', () => {
            const reasons: LayoutChangeReason[] = [];
            api.onDidAddPanel((e) => reasons.push(e.reason));
            api.onDidRemovePanel((e) => reasons.push(e.reason));

            api.addPanel({ id: 'a', component: 'default' });
            const saved = api.toJSON();
            api.clear();
            api.fromJSON(saved);

            expect(reasons).toEqual(['api', 'clear', 'restore']);
        });

        test('changes that do not come through the API are tagged user', () => {
            api.addPanel({ id: 'a', component: 'default' });
            api.addPanel({ id: 'b', component: 'default' });
            const reasons: LayoutChangeReason[] = [];
            api.onDidActivePanelChange((e) => reasons.push(e.reason));
            api.onDidRemovePanel((e) => reasons.push(e.reason));

            // What the tab strip does on a click, and the close button.
            dock.withOrigin('user', () =>
                dock.getGroupPanel('a')!.group.model.openPanel(
                    dock.getGroupPanel('a')!
                )
            );
            dock.removePanel(dock.getGroupPanel('b')!);

            expect(reasons).toEqual(['user', 'user']);
        });

        test('a nested batch joins the outer one and takes its reason', () => {
            const reasons: LayoutChangeReason[] = [];
            let firedInside = 0;
            api.onDidAddPanel((e) => reasons.push(e.reason));

            api.batch(
                () => {
                    api.batch(
                        () => {
                            api.addPanel({ id: 'a', component: 'default' });
                        },
                        { reason: 'inner' }
                    );
                    firedInside = reasons.length;
                    api.clear();
                    api.addPanel({ id: 'b', component: 'default' });
                },
                { reason: 'outer' }
            );

            expect(firedInside).toBe(0);
            expect(reasons).toEqual(['outer']);
            expect(api.panels.map((p) => p.id)).toEqual(['b']);
        });
    });

    describe('re-entrancy', () => {
        test('an API call from a listener runs at once; its events arrive after the current flush', () => {
            const log: string[] = [];
            let stateSeenByFollowUp: string[] = [];

            api.onDidAddPanel((e) => {
                log.push(`add:${e.panel.id}`);
                if (e.panel.id === 'a') {
                    api.addPanel({ id: 'follow-up', component: 'default' });
                    // Applied immediately...
                    stateSeenByFollowUp = api.panels.map((p) => p.id);
                    // ...but not yet announced.
                    expect(log).not.toContain('add:follow-up');
                }
            });
            api.onDidActivePanelChange((e) => log.push(`active:${e.panel?.id}`));

            api.batch(() => {
                api.addPanel({ id: 'a', component: 'default' });
                api.addPanel({ id: 'b', component: 'default' });
            });

            expect(stateSeenByFollowUp).toContain('follow-up');
            expect(log).toEqual([
                'add:a',
                'add:b',
                'active:b',
                'add:follow-up',
                'active:follow-up',
            ]);
        });

        test('no listener runs while another transaction is open', () => {
            api.addPanel({ id: 'a', component: 'default' });
            api.onDidRemovePanel(() => {
                expect(dock.transactions.current).toBeUndefined();
                api.batch(() => {
                    api.addPanel({ id: 'x', component: 'default' });
                    api.addPanel({ id: 'y', component: 'default' });
                });
            });
            api.onDidAddPanel(() => {
                expect(dock.transactions.current).toBeUndefined();
                expect(api.panels.map((p) => p.id).sort()).toEqual(['x', 'y']);
            });

            api.clear();

            expect(api.panels.length).toBe(2);
        });

        test('a throwing listener does not starve the others', () => {
            const seen: string[] = [];
            api.onDidAddPanel(() => {
                throw new Error('listener failed');
            });
            api.onDidActivePanelChange((e) => seen.push(`${e.panel?.id}`));

            expect(() =>
                api.addPanel({ id: 'a', component: 'default' })
            ).toThrow('listener failed');

            expect(seen).toEqual(['a']);
            expect(dock.transactions.current).toBeUndefined();
        });
    });

    describe('rollback', () => {
        test('a failed batch leaves toJSON() identical and emits nothing', async () => {
            twoGroups();
            api.addPanel({
                id: 'frame',
                component: 'default',
                renderer: 'always',
                position: { referencePanel: 'c' },
            });
            await settle();

            const before = JSON.stringify(api.toJSON());
            const frame = api.getPanel('frame')!;
            const element = contents.get('frame')!.element;
            const overlay = element.parentElement!;
            expect(overlay.classList.contains('kx-render-overlay')).toBe(true);

            const reparented: Node[] = [];
            const observer = new MutationObserver((records) => {
                for (const r of records) {
                    reparented.push(...Array.from(r.removedNodes));
                }
            });
            observer.observe(container, { childList: true, subtree: true });

            const log = record();

            expect(() =>
                api.batch(() => {
                    frame.api.moveTo({ group: api.getPanel('a')!.group });
                    api.removePanel(api.getPanel('b')!);
                    api.addPanel({ id: 'new', component: 'default' });
                    api.removePanel(frame);
                    throw new Error('boom');
                })
            ).toThrow('boom');
            await settle();
            const records = observer.takeRecords();
            for (const r of records) {
                reparented.push(...Array.from(r.removedNodes));
            }
            observer.disconnect();

            expect(JSON.stringify(api.toJSON())).toBe(before);
            expect(log).toEqual([]);

            // The always-rendered panel is the same instance, was never
            // disposed or re-initialised, and its content never left the
            // document (an iframe there would not have reloaded).
            expect(api.getPanel('frame')).toBe(frame);
            expect(contents.get('frame')!.inits).toBe(1);
            expect(contents.get('frame')!.disposals).toBe(0);
            expect(element.parentElement).toBe(overlay);
            expect(overlay.isConnected).toBe(true);
            expect(
                reparented.some((n) => n === element || n === overlay)
            ).toBe(false);

            // The panel added inside the failed batch is gone for good.
            expect(api.getPanel('new')).toBeUndefined();
            expect(contents.get('new')!.disposals).toBe(1);
        });

        test('panels removed inside a failed batch come back as the same instances', () => {
            twoGroups();
            const before = JSON.stringify(api.toJSON());
            const instances = api.panels.slice();

            expect(() =>
                api.batch(() => {
                    api.clear();
                    throw new Error('boom');
                })
            ).toThrow('boom');

            expect(JSON.stringify(api.toJSON())).toBe(before);
            for (const panel of instances) {
                expect(api.getPanel(panel.id)).toBe(panel);
                expect(contents.get(panel.id)!.disposals).toBe(0);
            }
        });

        test('a batch that commits disposes what it removed, after the events', () => {
            twoGroups();
            let disposalsAtEvent = -1;
            api.onDidRemovePanel((e) => {
                disposalsAtEvent = contents.get(e.panel.id)!.disposals;
            });

            api.batch(() => api.removePanel(api.getPanel('c')!));

            expect(disposalsAtEvent).toBe(0);
            expect(contents.get('c')!.disposals).toBe(1);
        });

        test('a failed fromJSON() rolls back to the previous layout', () => {
            twoGroups();
            const before = JSON.stringify(api.toJSON());
            const instances = api.panels.slice();
            const log = record();
            const error = vi.spyOn(console, 'error').mockImplementation(() => {});

            const broken = api.toJSON();
            (broken.grid.root as { type: string }).type = 'leaf';

            expect(() => api.fromJSON(broken)).toThrow();
            error.mockRestore();

            expect(JSON.stringify(api.toJSON())).toBe(before);
            expect(log).toEqual([]);
            for (const panel of instances) {
                expect(api.getPanel(panel.id)).toBe(panel);
            }
        });

        test('an async callback is rejected and rolled back', () => {
            twoGroups();
            const before = JSON.stringify(api.toJSON());

            expect(() =>
                api.batch((async () => {
                    api.clear();
                }) as () => void)
            ).toThrow('must be synchronous');

            expect(JSON.stringify(api.toJSON())).toBe(before);
        });

        test('batch() returns the callback result', () => {
            const panel = api.batch(() =>
                api.addPanel({ id: 'a', component: 'default' })
            );
            expect(panel.id).toBe('a');
        });
    });

    describe('veto events', () => {
        const dragEvent = () => ({ nativeEvent: {} }) as unknown as TabDragEvent;

        test('onWillDragPanel does not fire for an API-driven move inside a batch', () => {
            twoGroups();
            const will = vi.fn();
            api.onWillDragPanel(will);

            api.batch(() => {
                api.getPanel('b')!.api.moveTo({
                    group: api.getPanel('c')!.group,
                });
                // Even a drag hook raised while code drives the layout is
                // not offered for veto.
                dock.fireWillDragPanel(dragEvent());
            });

            expect(will).not.toHaveBeenCalled();
        });

        test('veto events still fire for user input', () => {
            twoGroups();
            const will = vi.fn();
            api.onWillDragPanel(will);

            dock.fireWillDragPanel(dragEvent());
            api.batch(() => dock.fireWillDragPanel(dragEvent()), {
                reason: 'user',
            });

            expect(will).toHaveBeenCalledTimes(2);
        });
    });
});
