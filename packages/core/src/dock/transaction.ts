import { Emitter, type Event } from '../events';
import type { IDisposable } from '../lifecycle';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import type { DockLayoutMutationEvent } from './dockComponent';
import type {
    DockTabGroupChangeEvent,
    DockTabGroupCollapsedChangeEvent,
    DockTabGroupPanelChangeEvent,
} from './events';

/**
 * Why a layout change happened. Built-in values autocomplete; hosts may pass
 * their own labels (convention: a `host:` prefix, e.g. `'kleron:mode-flip'`).
 */
export type LayoutChangeReason =
    | 'user'
    | 'api'
    | 'restore'
    | 'clear'
    | 'undo'
    | 'redo'
    | (string & {});

export interface LayoutChangeEvent {
    readonly reason: LayoutChangeReason;
}

/** An event payload that also carries the reason of its transaction. */
export type WithReason<T> = T & LayoutChangeEvent;

export interface DockPanelEvent extends LayoutChangeEvent {
    readonly panel: IDockPanel;
}

export interface DockGroupEvent extends LayoutChangeEvent {
    readonly group: DockGroupPanel;
}

export interface DockActiveGroupChangeEvent extends LayoutChangeEvent {
    readonly group: DockGroupPanel | undefined;
}

export interface DockDidActivePanelChangeEvent extends LayoutChangeEvent {
    readonly panel: IDockPanel | undefined;
    /** `'user'` when {@link reason} is `'user'`, otherwise `'api'`. */
    readonly origin: 'user' | 'api';
}

export interface DockDidMovePanelEvent extends LayoutChangeEvent {
    readonly panel: IDockPanel;
    /** The group the panel was in before the transaction. */
    readonly from: DockGroupPanel;
}

export interface DockDidMaximizedGroupChangeEvent extends LayoutChangeEvent {
    readonly group: DockGroupPanel;
    readonly isMaximized: boolean;
}

export interface BatchOptions {
    /** Tags every event the batch produces. Defaults to `'api'`. */
    readonly reason?: LayoutChangeReason;
}

/**
 * The dock's transactional events: delivered at commit, net of everything
 * that happened inside the transaction, each carrying its reason.
 */
export interface DockCommittedEvents {
    readonly onDidAddPanel: Event<DockPanelEvent>;
    readonly onDidRemovePanel: Event<DockPanelEvent>;
    readonly onDidAddGroup: Event<DockGroupEvent>;
    readonly onDidRemoveGroup: Event<DockGroupEvent>;
    readonly onDidMovePanel: Event<DockDidMovePanelEvent>;
    readonly onDidActiveGroupChange: Event<DockActiveGroupChangeEvent>;
    readonly onDidActivePanelChange: Event<DockDidActivePanelChangeEvent>;
    readonly onDidMaximizedGroupChange: Event<DockDidMaximizedGroupChangeEvent>;
    readonly onDidLayoutChange: Event<LayoutChangeEvent>;
    readonly onDidLayoutFromJSON: Event<LayoutChangeEvent>;
    readonly onDidMutateLayout: Event<DockLayoutMutationEvent>;
    readonly onDidCreateTabGroup: Event<WithReason<DockTabGroupChangeEvent>>;
    readonly onDidDestroyTabGroup: Event<WithReason<DockTabGroupChangeEvent>>;
    readonly onDidAddPanelToTabGroup: Event<
        WithReason<DockTabGroupPanelChangeEvent>
    >;
    readonly onDidRemovePanelFromTabGroup: Event<
        WithReason<DockTabGroupPanelChangeEvent>
    >;
    readonly onDidTabGroupChange: Event<WithReason<DockTabGroupChangeEvent>>;
    readonly onDidTabGroupCollapsedChange: Event<
        WithReason<DockTabGroupCollapsedChangeEvent>
    >;
}

/** What the transaction layer reads from the dock to take a snapshot. */
export interface LayoutTransactionHost {
    readonly groups: DockGroupPanel[];
    readonly activeGroup: DockGroupPanel | undefined;
    readonly activePanel: IDockPanel | undefined;
    maximizedGroup(): DockGroupPanel | undefined;
}

interface LayoutSnapshot {
    readonly panels: Map<string, { panel: IDockPanel; group: DockGroupPanel }>;
    readonly groups: Map<string, DockGroupPanel>;
    readonly activeGroup: DockGroupPanel | undefined;
    readonly activePanel: IDockPanel | undefined;
    readonly maximized: DockGroupPanel | undefined;
}

export interface OpenTransaction {
    reason: LayoutChangeReason;
    /** Panels explicitly moved (including reorders inside one group). */
    readonly moved: Set<IDockPanel>;
    /**
     * Events that are passed through rather than derived from the snapshot
     * diff. They fire after the structural events, in the order recorded.
     */
    readonly passthrough: Array<(reason: LayoutChangeReason) => void>;
    /** Work to run once this transaction's events have been delivered. */
    readonly finalizers: Array<() => void>;
    /** Whether anything inside asked for `onDidLayoutChange`. */
    layoutRequested: boolean;
}

function emptySnapshot(): LayoutSnapshot {
    return {
        panels: new Map(),
        groups: new Map(),
        activeGroup: undefined,
        activePanel: undefined,
        maximized: undefined,
    };
}

/**
 * Turns the dock's immediate, internal change signals into the public,
 * transactional events.
 *
 * Nothing public fires while a transaction is open. At commit the layout is
 * compared with the last committed snapshot and only the net difference is
 * emitted, in a fixed order: panel removals, group removals, group
 * additions, panel additions, moves, active group, active panel, maximized
 * group, pass-through events, then one `onDidLayoutChange` (delivered by the
 * dock's coalescing buffer).
 *
 * Panels and groups are matched by id *and* instance: a panel that keeps its
 * id and instance is "kept" (and "moved" if its group changed), while an id
 * that now names a different instance is reported as a removal plus an
 * addition, because listeners hold the instance.
 *
 * Events are queued, so a listener that mutates the layout runs its own
 * transaction straight away and that transaction's events are delivered
 * after the ones already queued.
 */
export class LayoutTransactions implements IDisposable {
    private readonly _onDidRemovePanel = new Emitter<DockPanelEvent>();
    readonly onDidRemovePanel: Event<DockPanelEvent> =
        this._onDidRemovePanel.event;

    private readonly _onDidAddPanel = new Emitter<DockPanelEvent>();
    readonly onDidAddPanel: Event<DockPanelEvent> = this._onDidAddPanel.event;

    private readonly _onDidRemoveGroup = new Emitter<DockGroupEvent>();
    readonly onDidRemoveGroup: Event<DockGroupEvent> =
        this._onDidRemoveGroup.event;

    private readonly _onDidAddGroup = new Emitter<DockGroupEvent>();
    readonly onDidAddGroup: Event<DockGroupEvent> = this._onDidAddGroup.event;

    private readonly _onDidMovePanel = new Emitter<DockDidMovePanelEvent>();
    readonly onDidMovePanel: Event<DockDidMovePanelEvent> =
        this._onDidMovePanel.event;

    private readonly _onDidActiveGroupChange =
        new Emitter<DockActiveGroupChangeEvent>();
    readonly onDidActiveGroupChange: Event<DockActiveGroupChangeEvent> =
        this._onDidActiveGroupChange.event;

    private readonly _onDidActivePanelChange =
        new Emitter<DockDidActivePanelChangeEvent>();
    readonly onDidActivePanelChange: Event<DockDidActivePanelChangeEvent> =
        this._onDidActivePanelChange.event;

    private readonly _onDidMaximizedGroupChange =
        new Emitter<DockDidMaximizedGroupChangeEvent>();
    readonly onDidMaximizedGroupChange: Event<DockDidMaximizedGroupChangeEvent> =
        this._onDidMaximizedGroupChange.event;

    private readonly _onDidLayoutChange = new Emitter<LayoutChangeEvent>();
    private _layoutRequests = 0;
    /**
     * Delivery is deferred to a microtask, so a listener only hears about
     * changes requested after it subscribed.
     */
    readonly onDidLayoutChange: Event<LayoutChangeEvent> = (listener) => {
        const requestsAtSubscription = this._layoutRequests;
        return this._onDidLayoutChange.event((event) => {
            if (this._layoutRequests > requestsAtSubscription) {
                listener(event);
            }
        });
    };

    private _committed: LayoutSnapshot = emptySnapshot();
    private _current: OpenTransaction | undefined;
    private readonly _queue: Array<() => void> = [];
    private _flushing = false;
    private _disposed = false;

    /** Reason for the next `onDidLayoutChange`, when one is owed. */
    private _layoutReason: LayoutChangeReason | undefined;

    constructor(private readonly host: LayoutTransactionHost) {}

    /** The open transaction, if any. */
    get current(): OpenTransaction | undefined {
        return this._current;
    }

    begin(reason: LayoutChangeReason): OpenTransaction {
        if (this._current) {
            throw new Error('karapax: a layout transaction is already open');
        }
        this._current = {
            reason,
            moved: new Set(),
            passthrough: [],
            finalizers: [],
            layoutRequested: false,
        };
        return this._current;
    }

    /**
     * Close `tx` and deliver its net events. `layoutChanged` lets the caller
     * veto `onDidLayoutChange` when it knows the layout ended up identical.
     */
    commit(tx: OpenTransaction, layoutChanged = true): void {
        this.close(tx);
        const events = this.diff(tx);
        if (layoutChanged && tx.layoutRequested) {
            // Queued so that a listener's own (later) transaction does not
            // relabel the reason of this one's layout event.
            events.push(() => this.oweLayoutChange(tx.reason));
        }
        this.enqueue(events, tx.finalizers);
    }

    /**
     * Close `tx` without emitting anything: the layout was put back, so the
     * current state becomes the committed one.
     */
    abort(tx: OpenTransaction): void {
        this.close(tx);
        this._committed = this.snapshot();
        this.enqueue([], tx.finalizers);
    }

    /**
     * A change happened outside any transaction (an unbracketed code path).
     * Commit it on the spot as its own one-step transaction.
     */
    commitLoose(reason: LayoutChangeReason): void {
        if (this._current || this._disposed) {
            return;
        }
        this.commit(this.begin(reason));
    }

    /** Record that something asked for `onDidLayoutChange`. */
    requestLayoutChange(looseReason: LayoutChangeReason): void {
        if (this._current) {
            this._current.layoutRequested = true;
        } else {
            this.oweLayoutChange(looseReason);
        }
    }

    private oweLayoutChange(reason: LayoutChangeReason): void {
        this._layoutReason = reason;
        this._layoutRequests++;
    }

    /** Called when the dock's coalescing buffer delivers. */
    deliverLayoutChange(): void {
        const reason = this._layoutReason;
        if (reason === undefined || this._disposed) {
            return;
        }
        this._layoutReason = undefined;
        this._onDidLayoutChange.fire({ reason });
    }

    dispose(): void {
        this._disposed = true;
        this._queue.length = 0;
        this._onDidRemovePanel.dispose();
        this._onDidAddPanel.dispose();
        this._onDidRemoveGroup.dispose();
        this._onDidAddGroup.dispose();
        this._onDidMovePanel.dispose();
        this._onDidActiveGroupChange.dispose();
        this._onDidActivePanelChange.dispose();
        this._onDidMaximizedGroupChange.dispose();
        this._onDidLayoutChange.dispose();
    }

    private close(tx: OpenTransaction): void {
        if (this._current !== tx) {
            throw new Error('karapax: layout transaction closed out of order');
        }
        this._current = undefined;
    }

    private snapshot(): LayoutSnapshot {
        const panels = new Map<
            string,
            { panel: IDockPanel; group: DockGroupPanel }
        >();
        const groups = new Map<string, DockGroupPanel>();
        for (const group of this.host.groups) {
            groups.set(group.id, group);
            for (const panel of group.panels) {
                panels.set(panel.id, { panel, group });
            }
        }
        return {
            panels,
            groups,
            activeGroup: this.host.activeGroup,
            activePanel: this.host.activePanel,
            maximized: this.host.maximizedGroup(),
        };
    }

    private diff(tx: OpenTransaction): Array<() => void> {
        const before = this._committed;
        const after = this.snapshot();
        this._committed = after;

        const reason = tx.reason;
        const events: Array<() => void> = [];

        for (const [id, { panel }] of before.panels) {
            if (after.panels.get(id)?.panel !== panel) {
                events.push(() =>
                    this._onDidRemovePanel.fire({ panel, reason })
                );
            }
        }
        for (const [id, group] of before.groups) {
            if (after.groups.get(id) !== group) {
                events.push(() =>
                    this._onDidRemoveGroup.fire({ group, reason })
                );
            }
        }
        for (const [id, group] of after.groups) {
            if (before.groups.get(id) !== group) {
                events.push(() => this._onDidAddGroup.fire({ group, reason }));
            }
        }
        for (const [id, { panel }] of after.panels) {
            if (before.panels.get(id)?.panel !== panel) {
                events.push(() => this._onDidAddPanel.fire({ panel, reason }));
            }
        }
        for (const [id, { panel, group }] of after.panels) {
            const previous = before.panels.get(id);
            if (previous?.panel !== panel) {
                continue;
            }
            if (previous.group !== group || tx.moved.has(panel)) {
                const from = previous.group;
                events.push(() =>
                    this._onDidMovePanel.fire({ panel, from, reason })
                );
            }
        }
        if (before.activeGroup !== after.activeGroup) {
            const group = after.activeGroup;
            events.push(() =>
                this._onDidActiveGroupChange.fire({ group, reason })
            );
        }
        if (before.activePanel !== after.activePanel) {
            const panel = after.activePanel;
            events.push(() =>
                this._onDidActivePanelChange.fire({
                    panel,
                    reason,
                    origin: reason === 'user' ? 'user' : 'api',
                })
            );
        }
        if (before.maximized !== after.maximized) {
            const was = before.maximized;
            const now = after.maximized;
            if (was) {
                events.push(() =>
                    this._onDidMaximizedGroupChange.fire({
                        group: was,
                        isMaximized: false,
                        reason,
                    })
                );
            }
            if (now) {
                events.push(() =>
                    this._onDidMaximizedGroupChange.fire({
                        group: now,
                        isMaximized: true,
                        reason,
                    })
                );
            }
        }
        for (const fire of tx.passthrough) {
            events.push(() => fire(reason));
        }
        return events;
    }

    private enqueue(
        events: Array<() => void>,
        finalizers: Array<() => void>
    ): void {
        this._queue.push(...events, ...finalizers);
        if (this._flushing) {
            // A listener of the flush in progress caused this; its events
            // wait their turn behind the ones already queued.
            return;
        }
        this._flushing = true;
        let failure: { error: unknown } | undefined;
        try {
            while (this._queue.length > 0) {
                const next = this._queue.shift()!;
                try {
                    next();
                } catch (error) {
                    // One throwing listener must not starve the others of
                    // events describing a change that has already happened.
                    failure ??= { error };
                }
            }
        } finally {
            this._flushing = false;
        }
        if (failure) {
            throw failure.error;
        }
    }
}
