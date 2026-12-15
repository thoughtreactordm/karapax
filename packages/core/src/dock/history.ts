/**
 * Layout undo/redo (W1-19, spec sections 13 and 16). Clean-room.
 *
 * One entry per committed transaction whose reason is recorded, holding the
 * layout before and after it. Undo and redo apply an entry through the
 * reconciling restore, as transactions with reasons `undo` / `redo`, so live
 * panels are reused rather than rebuilt. Changes that were not recorded
 * survive: see {@link reconcileTowards}.
 */

import { Emitter, type Event } from '../events';
import type { IDisposable } from '../lifecycle';
import type { SerializedDock } from './dockComponent';
import { layoutEquals, reconcileTowards, withoutActivation } from './historyMerge';
import type { LayoutChangeReason } from './transaction';

export interface DockHistoryOptions {
    /** The most undo steps kept; the oldest go first. Default `100`. */
    depth?: number;
    /**
     * Built-in reasons to record as well. `user` and host-labelled reasons
     * (any string that is not a built-in reason) are always recorded;
     * `api`, `restore` and `clear` only when listed here. `undo` and `redo`
     * are never recorded.
     */
    recordReasons?: readonly LayoutChangeReason[];
}

export interface DockHistoryChangeEvent {
    readonly canUndo: boolean;
    readonly canRedo: boolean;
}

export interface DockHistoryApi {
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    /** The most undo steps kept. Lowering it drops the oldest steps. */
    depth: number;
    /** Fires when `canUndo` or `canRedo` may have changed. */
    readonly onDidChange: Event<DockHistoryChangeEvent>;
    /**
     * Undo the latest recorded change. Returns `false` when there is nothing
     * to undo, or when called inside an open batch. A step whose changes have
     * all been overridden since is skipped.
     */
    undo(): boolean;
    /** Redo the latest undone change. Same rules as {@link undo}. */
    redo(): boolean;
    /** Forget every undo and redo step. */
    clear(): void;
}

/** What the history needs from the dock. */
export interface LayoutHistoryHost {
    toJSON(): SerializedDock;
    /** Whether a layout transaction is open right now. */
    readonly inTransaction: boolean;
    /** Apply `layout` with the reconciling restore, as one transaction. */
    applyHistoryLayout(layout: SerializedDock, reason: 'undo' | 'redo'): void;
}

interface HistoryEntry {
    readonly before: SerializedDock;
    readonly after: SerializedDock;
}

const BUILT_IN_REASONS: ReadonlySet<string> = new Set([
    'user',
    'api',
    'restore',
    'clear',
    'undo',
    'redo',
]);

const DEFAULT_DEPTH = 100;

export class LayoutHistory implements DockHistoryApi, IDisposable {
    private readonly _onDidChange = new Emitter<DockHistoryChangeEvent>();
    readonly onDidChange: Event<DockHistoryChangeEvent> =
        this._onDidChange.event;

    private readonly _undo: HistoryEntry[] = [];
    private readonly _redo: HistoryEntry[] = [];
    private _depth = DEFAULT_DEPTH;
    private _extraReasons: ReadonlySet<string> = new Set();

    /** Layout at the start of the open transaction, when it is recorded. */
    private _pending: SerializedDock | undefined;
    /** Layout at the start of a continuous gesture (a sash drag). */
    private _gesture: SerializedDock | undefined;

    constructor(
        private readonly host: LayoutHistoryHost,
        options?: DockHistoryOptions
    ) {
        this.configure(options);
    }

    configure(options: DockHistoryOptions | undefined): void {
        this._extraReasons = new Set(options?.recordReasons ?? []);
        this.depth = options?.depth ?? DEFAULT_DEPTH;
    }

    get canUndo(): boolean {
        return this._undo.length > 0;
    }

    get canRedo(): boolean {
        return this._redo.length > 0;
    }

    get depth(): number {
        return this._depth;
    }

    set depth(value: number) {
        const depth = Number.isFinite(value)
            ? Math.max(0, Math.floor(value))
            : DEFAULT_DEPTH;
        this._depth = depth;
        if (this._undo.length > depth) {
            this._undo.splice(0, this._undo.length - depth);
            this.notify();
        }
    }

    /** Whether a committed transaction with `reason` becomes an undo step. */
    records(reason: LayoutChangeReason): boolean {
        if (reason === 'undo' || reason === 'redo') {
            return false;
        }
        return (
            reason === 'user' ||
            !BUILT_IN_REASONS.has(reason) ||
            this._extraReasons.has(reason)
        );
    }

    // ------------------------------------------------ recording (dock hooks)

    /**
     * An outermost transaction is starting. `layout` is the snapshot the
     * transaction already took for rollback, when it took one.
     */
    willBegin(reason: LayoutChangeReason, layout?: SerializedDock): void {
        this._pending =
            this._gesture === undefined && this._depth > 0 && this.records(reason)
                ? (layout ?? this.host.toJSON())
                : undefined;
    }

    /**
     * The transaction committed. `defer` runs a callback once the
     * transaction's own events have been delivered.
     */
    didCommit(defer: (callback: () => void) => void): void {
        const before = this._pending;
        this._pending = undefined;
        if (before && this.record(before, this.host.toJSON())) {
            defer(() => this.notify());
        }
    }

    /** The transaction rolled back. */
    didAbort(): void {
        this._pending = undefined;
    }

    /**
     * A continuous user gesture (a sash drag) starts. Everything up to
     * {@link endGesture} becomes one undo step.
     */
    beginGesture(): void {
        if (this._gesture === undefined && this._depth > 0 && this.records('user')) {
            this._gesture = this.host.toJSON();
        }
    }

    endGesture(): void {
        const before = this._gesture;
        this._gesture = undefined;
        if (before && this.record(before, this.host.toJSON())) {
            this.notify();
        }
    }

    private record(before: SerializedDock, after: SerializedDock): boolean {
        // Activation alone (a tab click, a focus change) is not an undo step.
        if (layoutEquals(withoutActivation(before), withoutActivation(after))) {
            return false;
        }
        this._undo.push({ before, after });
        if (this._undo.length > this._depth) {
            this._undo.splice(0, this._undo.length - this._depth);
        }
        this._redo.length = 0;
        return true;
    }

    // ------------------------------------------------ undo / redo

    undo(): boolean {
        return this.step(this._undo, this._redo, 'undo');
    }

    redo(): boolean {
        return this.step(this._redo, this._undo, 'redo');
    }

    clear(): void {
        if (this._undo.length === 0 && this._redo.length === 0) {
            return;
        }
        this._undo.length = 0;
        this._redo.length = 0;
        this.notify();
    }

    private step(
        source: HistoryEntry[],
        sink: HistoryEntry[],
        reason: 'undo' | 'redo'
    ): boolean {
        if (this.host.inTransaction) {
            console.warn(
                `karapax: history.${reason}() was called inside a batch and did nothing`
            );
            return false;
        }
        if (source.length === 0) {
            return false;
        }
        let applied = false;
        try {
            while (source.length > 0 && !applied) {
                const entry = source.pop()!;
                sink.push(entry);
                const [want, from] =
                    reason === 'undo'
                        ? [entry.before, entry.after]
                        : [entry.after, entry.before];
                const live = this.host.toJSON();
                const target = reconcileTowards(want, from, live);
                if (
                    layoutEquals(withoutActivation(target), withoutActivation(live))
                ) {
                    // Everything this step changed has been changed again
                    // since; it would do nothing visible. Skip it.
                    continue;
                }
                try {
                    this.host.applyHistoryLayout(target, reason);
                } catch (err) {
                    sink.pop();
                    source.push(entry);
                    throw err;
                }
                applied = true;
            }
        } finally {
            this.notify();
        }
        return applied;
    }

    private notify(): void {
        this._onDidChange.fire({
            canUndo: this.canUndo,
            canRedo: this.canRedo,
        });
    }

    dispose(): void {
        this._undo.length = 0;
        this._redo.length = 0;
        this._onDidChange.dispose();
    }
}
