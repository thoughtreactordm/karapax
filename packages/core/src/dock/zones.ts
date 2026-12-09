/**
 * Zones, group locks and the placement resolver (W1-17, spec section 14).
 *
 * Karapax code, written clean-room against the spec; not inherited.
 */
import type { Position } from '../dnd/droptarget';
import type { Direction } from '../gridview/baseComponentGridview';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import type { LayoutChangeReason } from './transaction';

/**
 * What a group refuses from user gestures and keyboard commands. Explicit
 * API calls are not blocked.
 */
export interface GroupLock {
    /** No edge drops beside this group, and no keyboard split of it. */
    split: boolean;
    /**
     * No stacking another group's panel into this one as a tab (center,
     * tab-strip and header drops), and no keyboard move into it. Reordering
     * tabs inside the group still works.
     */
    stack: boolean;
    /** Sashes can't change this group's size. */
    resize: boolean;
    /** The group can't be dragged, or moved by keyboard commands. */
    move: boolean;
}

export const GROUP_LOCK_KEYS: readonly (keyof GroupLock)[] = [
    'split',
    'stack',
    'resize',
    'move',
];

/** The panel a placement or `accepts` decision is about. */
export interface ZonePanel {
    readonly id: string;
    readonly component: string;
    readonly title?: string;
    readonly params?: Record<string, any>;
    /** The live panel. Absent when `addPanel` hasn't created it yet. */
    readonly panel?: IDockPanel;
}

/**
 * Rules for one zone, keyed by zone label in `zones`. Code, never
 * serialized.
 */
export interface ZonePolicy {
    /**
     * The zone's last group is never disposed when empty, its panels can't
     * be dragged to another zone, and it survives `clear()` and a
     * `fromJSON()` that doesn't mention it. Only `api.removeZone(id)`
     * removes it.
     */
    protected?: boolean;
    /**
     * Which panels may be dropped into the zone from elsewhere. No drop
     * overlay is shown where this refuses.
     */
    accepts?(panel: ZonePanel): boolean;
    /** Default lock for every group in the zone; a group's own lock wins. */
    lock?: Partial<GroupLock>;
}

export interface PlacementTarget {
    /** `undefined` for a drop on the dock's outer edge, or an empty dock. */
    readonly group: DockGroupPanel | undefined;
    /** `'center'` stacks into the group; other values split beside it. */
    readonly position: Position;
    readonly index?: number;
}

export interface PlacementContext {
    readonly source: 'addPanel' | 'drop';
    readonly reason: LayoutChangeReason;
    /** Where the engine would put the panel by default. */
    readonly proposed: PlacementTarget;
}

export type PlacementResult =
    | { group: DockGroupPanel | string; index?: number }
    | { zone: string; direction?: Direction }
    | 'reject'
    | undefined;

/**
 * Decides where a panel lands. Called for `addPanel` without a position,
 * and for drops of a single panel. Return `undefined` to accept
 * `context.proposed`.
 */
export type PlacementResolver = (
    panel: ZonePanel,
    context: PlacementContext
) => PlacementResult;

/** Own flags first, then the zone's, then `false`. */
export function resolveGroupLock(
    own: Partial<GroupLock>,
    zone: Partial<GroupLock> | undefined
): GroupLock {
    const result = {} as GroupLock;
    for (const key of GROUP_LOCK_KEYS) {
        result[key] = own[key] ?? zone?.[key] ?? false;
    }
    return result;
}

/** Defined flags only, so `{}` means "inherit everything". */
export function normalizeLock(
    lock: Partial<GroupLock> | undefined
): Partial<GroupLock> {
    const result: Partial<GroupLock> = {};
    if (!lock) {
        return result;
    }
    for (const key of GROUP_LOCK_KEYS) {
        if (typeof lock[key] === 'boolean') {
            result[key] = lock[key];
        }
    }
    return result;
}

/** Upstream's serialized `locked` value, read from old layouts. */
export function lockFromLegacy(
    locked: unknown
): Partial<GroupLock> | undefined {
    if (locked === 'no-drop-target') {
        return { split: true, stack: true };
    }
    if (locked === true) {
        // Upstream `true` refused center and tab drops but kept edge splits.
        return { stack: true };
    }
    return undefined;
}

// Module-scoped, so it neither needs nor clashes with Node's global types.
declare const process: { env?: { NODE_ENV?: string } } | undefined;

/**
 * `console.warn` outside production builds. `process.env.NODE_ENV` is
 * written out literally so the host's bundler can replace it.
 */
export function devWarn(message: string): void {
    if (
        typeof process !== 'undefined' &&
        process.env?.NODE_ENV === 'production'
    ) {
        return;
    }
    console.warn(`karapax: ${message}`);
}
