/**
 * Three-way merge behind undo and redo (W1-19, spec section 16).
 *
 * A history entry holds the layout before and after one recorded change.
 * Undoing it must not wipe out unrecorded changes made since (an `api`
 * `addPanel`, for example), so instead of restoring the old snapshot
 * wholesale, {@link reconcileTowards} builds a layout that:
 *
 * - puts back what the entry changed (panels, groups, sizes, rail settings),
 * - leaves everything the entry did not change as it is now, and
 * - lets a later change win wherever it touched the same thing again.
 *
 * Undo calls it with `(entry.before, entry.after, live)`; redo with
 * `(entry.after, entry.before, live)`. When nothing happened since the entry
 * (`live` equals `from`) the result is exactly `want`.
 *
 * Pure functions over serialized layouts only; nothing here touches the dock.
 */

import type { SerializedGridObject } from '../gridview/gridview';
import { Orientation } from '../splitview/splitview';
import type { SerializedDock } from './dockComponent';
import type { GroupPanelViewState } from './dockGroupPanelModel';
import type { SerializedEdgeGroup, SerializedEdgeGroups } from './dockShell';
import type { SerializedTabGroup } from './tabGroup';
import type { GroupviewPanelState } from './types';

type Side = keyof SerializedEdgeGroups;
const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right'];

type GridNode = SerializedGridObject<GroupPanelViewState>;

/** Group-state keys that the merge computes itself rather than per field. */
const DERIVED_GROUP_KEYS = new Set(['id', 'views', 'activeView', 'tabGroups']);

// ---------------------------------------------------------------- equality

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Structural equality; a key holding `undefined` counts as absent. */
export function layoutEquals(a: unknown, b: unknown): boolean {
    if (a === b) {
        return true;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
            return false;
        }
        return a.every((item, i) => layoutEquals(item, b[i]));
    }
    if (isPlainObject(a) && isPlainObject(b)) {
        const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
        for (const key of keys) {
            if (!layoutEquals(a[key], b[key])) {
                return false;
            }
        }
        return true;
    }
    return false;
}

/** Three-way pick: take `want` where the entry changed it and nothing since did. */
function pick<T>(want: T, from: T, live: T): T {
    return !layoutEquals(want, from) && layoutEquals(live, from) ? want : live;
}

/**
 * The layout with every active-tab and active-group marker removed, for
 * telling whether a change did anything besides activation.
 */
export function withoutActivation(layout: SerializedDock): unknown {
    const strip = (state: GroupPanelViewState | undefined) => {
        if (!state) {
            return state;
        }
        const { activeView: _activeView, ...rest } = state;
        return rest;
    };
    const visit = (node: GridNode): unknown =>
        node.type === 'leaf'
            ? { ...node, data: strip(node.data as GroupPanelViewState) }
            : { ...node, data: (node.data as GridNode[]).map(visit) };
    const edgeGroups: Record<string, unknown> = {};
    for (const side of SIDES) {
        const rail = layout.edgeGroups?.[side];
        if (rail) {
            edgeGroups[side] = {
                ...rail,
                group: strip(rail.group as GroupPanelViewState | undefined),
            };
        }
    }
    return {
        grid: { ...layout.grid, root: visit(layout.grid.root) },
        panels: layout.panels,
        edgeGroups,
    };
}

// ---------------------------------------------------------------- indexing

interface GroupEntry {
    readonly state: GroupPanelViewState;
    /** Set for an edge rail's group. */
    readonly side?: Side;
}

interface Indexed {
    readonly data: SerializedDock;
    readonly groups: Map<string, GroupEntry>;
    readonly panelGroup: Map<string, string>;
    /** Grid group ids in tree (depth-first) order. */
    readonly leafOrder: string[];
}

function leafId(node: GridNode): string {
    return (node.data as GroupPanelViewState).id;
}

function leaves(node: GridNode): string[] {
    if (node.type === 'leaf') {
        return [leafId(node)];
    }
    return (node.data as GridNode[]).flatMap(leaves);
}

function index(data: SerializedDock): Indexed {
    const groups = new Map<string, GroupEntry>();
    const panelGroup = new Map<string, string>();
    const add = (state: GroupPanelViewState, side?: Side) => {
        groups.set(state.id, { state, side });
        for (const view of state.views ?? []) {
            panelGroup.set(view, state.id);
        }
    };
    const visit = (node: GridNode) => {
        if (node.type === 'leaf') {
            add(node.data as GroupPanelViewState);
        } else {
            (node.data as GridNode[]).forEach(visit);
        }
    };
    visit(data.grid.root);
    for (const side of SIDES) {
        const state = data.edgeGroups?.[side]?.group as
            | GroupPanelViewState
            | undefined;
        if (state) {
            add(state, side);
        }
    }
    return { data, groups, panelGroup, leafOrder: leaves(data.grid.root) };
}

// ---------------------------------------------------------------- panels

interface PanelTarget {
    /** Which snapshot the panel's placement and state come from. */
    readonly source: 'want' | 'live';
    group: string;
    readonly state: GroupviewPanelState;
}

function panelTargets(
    want: Indexed,
    from: Indexed,
    live: Indexed
): Map<string, PanelTarget> {
    const ids = new Set([
        ...Object.keys(want.data.panels),
        ...Object.keys(from.data.panels),
        ...Object.keys(live.data.panels),
    ]);
    const targets = new Map<string, PanelTarget>();
    for (const id of ids) {
        const wantGroup = want.panelGroup.get(id);
        const fromGroup = from.panelGroup.get(id);
        const liveGroup = live.panelGroup.get(id);
        const wantState = want.data.panels[id];
        const fromState = from.data.panels[id];
        const liveState = live.data.panels[id];

        const touched =
            wantGroup !== fromGroup || !layoutEquals(wantState, fromState);
        const untouchedSince =
            liveGroup === fromGroup && layoutEquals(liveState, fromState);

        const [source, group, state] =
            touched && untouchedSince
                ? (['want', wantGroup, wantState] as const)
                : (['live', liveGroup, liveState] as const);
        if (group !== undefined && state !== undefined) {
            targets.set(id, { source, group, state });
        }
    }
    return targets;
}

// ---------------------------------------------------------------- groups

function withoutActiveView(state: GroupPanelViewState | undefined): unknown {
    if (!state) {
        return state;
    }
    const { activeView: _activeView, ...rest } = state;
    return rest;
}

function groupExists(
    id: string,
    want: Indexed,
    from: Indexed,
    live: Indexed
): boolean {
    const inWant = want.groups.has(id);
    const inFrom = from.groups.has(id);
    const inLive = live.groups.has(id);
    if (
        inWant !== inFrom &&
        inFrom &&
        inLive &&
        !layoutEquals(
            withoutActiveView(from.groups.get(id)!.state),
            withoutActiveView(live.groups.get(id)!.state)
        )
    ) {
        // The entry created this group and a later change used it: the later
        // change wins and the group stays.
        return true;
    }
    return pick(inWant, inFrom, inLive);
}

function insertByAnchor(
    result: string[],
    sequence: readonly string[],
    id: string
): void {
    const at = sequence.indexOf(id);
    if (at >= 0) {
        for (let k = at - 1; k >= 0; k--) {
            const anchor = result.indexOf(sequence[k]);
            if (anchor >= 0) {
                result.splice(anchor + 1, 0, id);
                return;
            }
        }
        for (let k = at + 1; k < sequence.length; k++) {
            const anchor = result.indexOf(sequence[k]);
            if (anchor >= 0) {
                result.splice(anchor, 0, id);
                return;
            }
        }
    }
    result.push(id);
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id, i) => id === b[i]);
}

function orderViews(
    id: string,
    members: Set<string>,
    targets: Map<string, PanelTarget>,
    want: Indexed,
    from: Indexed,
    live: Indexed
): string[] {
    const wantViews = want.groups.get(id)?.state.views ?? [];
    const fromViews = from.groups.get(id)?.state.views ?? [];
    const liveViews = live.groups.get(id)?.state.views ?? [];

    // Did the entry reorder the panels it kept in this group, and does the
    // live layout still have them in the entry's order?
    const kept = wantViews.filter((view) => fromViews.includes(view));
    const reordered = !sameOrder(
        kept,
        fromViews.filter((view) => wantViews.includes(view))
    );
    const stillThere = kept.filter((view) => liveViews.includes(view));
    const untouchedSince = sameOrder(
        liveViews.filter((view) => stillThere.includes(view)),
        fromViews.filter((view) => stillThere.includes(view))
    );
    const base = reordered && untouchedSince ? wantViews : liveViews;

    const result = base.filter((view) => members.has(view));
    const missing = [...members].filter((view) => !result.includes(view));
    const rank = (view: string): number => {
        const source = targets.get(view)!.source;
        const sequence = source === 'want' ? wantViews : liveViews;
        const at = sequence.indexOf(view);
        return (source === 'want' ? 0 : 1e6) + (at < 0 ? 5e5 : at);
    };
    missing.sort((a, b) => rank(a) - rank(b));
    for (const view of missing) {
        const sequence =
            targets.get(view)!.source === 'want' ? wantViews : liveViews;
        insertByAnchor(result, sequence, view);
    }
    return result;
}

function mergeTabGroups(
    id: string,
    views: readonly string[],
    want: Indexed,
    from: Indexed,
    live: Indexed
): SerializedTabGroup[] | undefined {
    const merged = pick(
        want.groups.get(id)?.state.tabGroups,
        from.groups.get(id)?.state.tabGroups,
        live.groups.get(id)?.state.tabGroups
    );
    if (!merged) {
        return undefined;
    }
    const claimed = new Set<string>();
    const result: SerializedTabGroup[] = [];
    for (const tabGroup of merged) {
        const panelIds = tabGroup.panelIds.filter(
            (panelId) => views.includes(panelId) && !claimed.has(panelId)
        );
        panelIds.forEach((panelId) => claimed.add(panelId));
        if (panelIds.length > 0) {
            result.push({ ...tabGroup, panelIds });
        }
    }
    return result.length > 0 || merged.length === 0 ? result : undefined;
}

function mergeGroupState(
    id: string,
    views: string[],
    want: Indexed,
    from: Indexed,
    live: Indexed
): GroupPanelViewState {
    const states = [want, from, live].map(
        (snapshot) => snapshot.groups.get(id)?.state as
            | Record<string, unknown>
            | undefined
    );
    const result: Record<string, unknown> = { id };
    const keys = new Set(states.flatMap((state) => Object.keys(state ?? {})));
    for (const key of keys) {
        if (DERIVED_GROUP_KEYS.has(key)) {
            continue;
        }
        const value = pick(states[0]?.[key], states[1]?.[key], states[2]?.[key]);
        if (value !== undefined) {
            result[key] = value;
        }
    }
    result.views = views;

    const candidates = [
        pick(
            want.groups.get(id)?.state.activeView,
            from.groups.get(id)?.state.activeView,
            live.groups.get(id)?.state.activeView
        ),
        want.groups.get(id)?.state.activeView,
        live.groups.get(id)?.state.activeView,
    ];
    const activeView =
        candidates.find(
            (candidate) =>
                typeof candidate === 'string' && views.includes(candidate)
        ) ?? views[views.length - 1];
    if (activeView !== undefined) {
        result.activeView = activeView;
    }

    const tabGroups = mergeTabGroups(id, views, want, from, live);
    if (tabGroups !== undefined) {
        result.tabGroups = tabGroups;
    }
    return result as unknown as GroupPanelViewState;
}

// ---------------------------------------------------------------- grid tree

function cloneTree(node: GridNode): GridNode {
    return node.type === 'leaf'
        ? { ...node }
        : { ...node, data: (node.data as GridNode[]).map(cloneTree) };
}

function nodeKey(node: GridNode): string {
    return node.type === 'leaf'
        ? `leaf:${leafId(node)}`
        : `branch:${leaves(node).sort().join('\u0000')}`;
}

/** Tree shape (orientation, nesting and group ids), without sizes. */
function shape(node: GridNode): unknown {
    return node.type === 'leaf'
        ? leafId(node)
        : (node.data as GridNode[]).map(shape);
}

function sizesByKey(
    root: GridNode
): Map<string, { size?: number; visible?: boolean }> {
    const map = new Map<string, { size?: number; visible?: boolean }>();
    const visit = (node: GridNode) => {
        map.set(nodeKey(node), { size: node.size, visible: node.visible });
        if (node.type === 'branch') {
            (node.data as GridNode[]).forEach(visit);
        }
    };
    visit(root);
    return map;
}

const orthogonal = (orientation: Orientation): Orientation =>
    orientation === Orientation.HORIZONTAL
        ? Orientation.VERTICAL
        : Orientation.HORIZONTAL;

interface Located {
    readonly node: GridNode;
    /** Branches from the root down to the node's parent. */
    readonly ancestors: GridNode[];
}

function locate(root: GridNode, id: string): Located | undefined {
    const ancestors: GridNode[] = [];
    const visit = (node: GridNode): GridNode | undefined => {
        if (node.type === 'leaf') {
            return leafId(node) === id ? node : undefined;
        }
        ancestors.push(node);
        for (const child of node.data as GridNode[]) {
            const found = visit(child);
            if (found) {
                return found;
            }
        }
        ancestors.pop();
        return undefined;
    };
    const node = visit(root);
    return node ? { node, ancestors } : undefined;
}

/** Orientation of the branch at `depth` (the root is depth 0). */
function orientationAt(rootOrientation: Orientation, depth: number): Orientation {
    return depth % 2 === 0 ? rootOrientation : orthogonal(rootOrientation);
}

/**
 * Put the leaf `id` into `tree` next to the neighbour it has in `source`,
 * on the same side and along the same axis.
 */
function graft(
    tree: { root: GridNode; orientation: Orientation },
    source: { root: GridNode; orientation: Orientation },
    id: string
): void {
    const located = locate(source.root, id);
    const present = new Set(leaves(tree.root));
    const newLeaf: GridNode = located
        ? { ...located.node }
        : { type: 'leaf', data: { id, views: [] } as GroupPanelViewState };

    if (located) {
        let current: GridNode = located.node;
        for (let depth = located.ancestors.length - 1; depth >= 0; depth--) {
            const parent = located.ancestors[depth];
            const siblings = parent.data as GridNode[];
            const at = siblings.indexOf(current);
            for (let k = 1; k < siblings.length; k++) {
                const before = siblings[at - k];
                if (before) {
                    const anchor = leaves(before)
                        .reverse()
                        .find((leaf) => present.has(leaf));
                    if (anchor) {
                        insertBeside(
                            tree,
                            anchor,
                            newLeaf,
                            orientationAt(source.orientation, depth),
                            'after'
                        );
                        return;
                    }
                }
                const after = siblings[at + k];
                if (after) {
                    const anchor = leaves(after).find((leaf) =>
                        present.has(leaf)
                    );
                    if (anchor) {
                        insertBeside(
                            tree,
                            anchor,
                            newLeaf,
                            orientationAt(source.orientation, depth),
                            'before'
                        );
                        return;
                    }
                }
            }
            current = parent;
        }
    }
    (tree.root.data as GridNode[]).push(newLeaf);
}

function insertBeside(
    tree: { root: GridNode; orientation: Orientation },
    anchorId: string,
    leaf: GridNode,
    orientation: Orientation,
    side: 'before' | 'after'
): void {
    const located = locate(tree.root, anchorId)!;
    const depth = located.ancestors.length - 1;
    const parent = located.ancestors[depth];
    const siblings = parent.data as GridNode[];
    const at = siblings.indexOf(located.node);
    if (orientationAt(tree.orientation, depth) === orientation) {
        siblings.splice(side === 'after' ? at + 1 : at, 0, leaf);
        return;
    }
    // Split the anchor's cell in two along the requested axis. Equal sizes:
    // the splitview turns them into proportions, so this is a 50/50 split.
    const anchor = located.node;
    const pair: GridNode[] =
        side === 'after'
            ? [{ ...anchor, size: 1 }, { ...leaf, size: 1 }]
            : [{ ...leaf, size: 1 }, { ...anchor, size: 1 }];
    siblings[at] = { type: 'branch', data: pair, size: anchor.size };
}

/** Drop empty branches and fold single-child ones into their parent. */
function normalize(tree: { root: GridNode; orientation: Orientation }): void {
    const clean = (node: GridNode): GridNode[] => {
        if (node.type === 'leaf') {
            return [node];
        }
        const children = (node.data as GridNode[]).flatMap(clean);
        if (children.length === 0) {
            return [];
        }
        if (children.length === 1) {
            const only = children[0];
            if (only.type === 'leaf') {
                return [{ ...only, size: node.size }];
            }
            // Same axis as this node's parent: splice the grandchildren in.
            return only.data as GridNode[];
        }
        return [{ ...node, data: children }];
    };
    let children = (tree.root.data as GridNode[]).flatMap(clean);
    let orientation = tree.orientation;
    while (children.length === 1 && children[0].type === 'branch') {
        children = children[0].data as GridNode[];
        orientation = orthogonal(orientation);
    }
    tree.root = { ...tree.root, data: children };
    tree.orientation = orientation;
}

// ---------------------------------------------------------------- merge

/**
 * Build the layout that takes `live` towards `want` for exactly what changed
 * between `want` and `from`, keeping every later change. See the module doc.
 */
export function reconcileTowards(
    wantLayout: SerializedDock,
    fromLayout: SerializedDock,
    liveLayout: SerializedDock
): SerializedDock {
    const want = index(wantLayout);
    const from = index(fromLayout);
    const live = index(liveLayout);

    // 1. Where each panel ends up, and with which state.
    const targets = panelTargets(want, from, live);

    // 2. Which groups exist.
    const allGroups = new Set([
        ...want.groups.keys(),
        ...from.groups.keys(),
        ...live.groups.keys(),
    ]);
    const existing = new Set(
        [...allGroups].filter((id) => groupExists(id, want, from, live))
    );
    const sideOf = (id: string): Side | undefined =>
        (live.groups.get(id) ?? want.groups.get(id) ?? from.groups.get(id))
            ?.side;

    // 3. Re-home panels whose group is gone.
    for (const [panelId, target] of targets) {
        if (existing.has(target.group)) {
            continue;
        }
        const liveGroup = live.panelGroup.get(panelId);
        const order =
            target.source === 'want' ? want.leafOrder : live.leafOrder;
        const at = order.indexOf(target.group);
        let home: string | undefined =
            liveGroup && existing.has(liveGroup) ? liveGroup : undefined;
        for (let k = 1; !home && at >= 0 && k < order.length; k++) {
            home = [order[at - k], order[at + k]].find(
                (id) => id !== undefined && existing.has(id) && !sideOf(id)
            );
        }
        home ??=
            [
                liveLayout.activeGroup,
                ...live.leafOrder,
                ...want.leafOrder,
                ...existing,
            ].find((id) => id !== undefined && existing.has(id)) ??
            undefined;
        if (!home) {
            // Nothing left to stand in: keep the panel's own group.
            existing.add(target.group);
            home = target.group;
        }
        target.group = home;
    }

    // 4. Each group's contents.
    const members = new Map<string, Set<string>>();
    for (const [panelId, target] of targets) {
        let set = members.get(target.group);
        if (!set) {
            set = new Set();
            members.set(target.group, set);
        }
        set.add(panelId);
    }
    const states = new Map<string, GroupPanelViewState>();
    for (const id of existing) {
        const views = orderViews(
            id,
            members.get(id) ?? new Set(),
            targets,
            want,
            from,
            live
        );
        const emptyBefore =
            want.groups.get(id)?.state.views.length === 0 ||
            live.groups.get(id)?.state.views.length === 0;
        if (views.length === 0 && !emptyBefore) {
            // Emptied by the merge rather than empty in either layout.
            existing.delete(id);
            continue;
        }
        states.set(id, mergeGroupState(id, views, want, from, live));
    }

    // 5. The grid tree.
    const gridIds = [...existing].filter((id) => !sideOf(id));
    const shapeChanged = !layoutEquals(
        [wantLayout.grid.orientation, shape(wantLayout.grid.root)],
        [fromLayout.grid.orientation, shape(fromLayout.grid.root)]
    );
    const base = shapeChanged ? wantLayout.grid : liveLayout.grid;
    const tree = { root: cloneTree(base.root), orientation: base.orientation };

    const wantSizes = sizesByKey(wantLayout.grid.root);
    const fromSizes = sizesByKey(fromLayout.grid.root);
    const liveSizes = sizesByKey(liveLayout.grid.root);
    const resize = (node: GridNode) => {
        const key = nodeKey(node);
        const [w, f, l] = [wantSizes, fromSizes, liveSizes].map((map) =>
            map.get(key)
        );
        const size = pick(w?.size, f?.size, l?.size);
        if (size !== undefined) {
            node.size = size;
        }
        const visible = pick(w?.visible, f?.visible, l?.visible);
        if (visible === undefined) {
            delete node.visible;
        } else {
            node.visible = visible;
        }
        if (node.type === 'branch') {
            (node.data as GridNode[]).forEach(resize);
        }
    };
    resize(tree.root);

    const keep = new Set(gridIds);
    let pruned = false;
    const prune = (node: GridNode) => {
        if (node.type === 'branch') {
            const children = node.data as GridNode[];
            node.data = children.filter((child) => {
                const drop = child.type === 'leaf' && !keep.has(leafId(child));
                pruned ||= drop;
                return !drop;
            });
            (node.data as GridNode[]).forEach(prune);
        }
    };
    prune(tree.root);
    if (pruned) {
        normalize(tree);
    }

    const present = new Set(leaves(tree.root));
    const toGraft = gridIds
        .filter((id) => !present.has(id))
        .sort(
            (a, b) =>
                rankIn(live.leafOrder, a, want.leafOrder) -
                rankIn(live.leafOrder, b, want.leafOrder)
        );
    for (const id of toGraft) {
        const source = locate(liveLayout.grid.root, id)
            ? liveLayout.grid
            : wantLayout.grid;
        graft(tree, { root: source.root, orientation: source.orientation }, id);
    }

    const fill = (node: GridNode) => {
        if (node.type === 'leaf') {
            node.data = states.get(leafId(node))!;
        } else {
            (node.data as GridNode[]).forEach(fill);
        }
    };
    fill(tree.root);

    // 6. Edge rails.
    let edgeGroups: SerializedEdgeGroups | undefined;
    for (const side of SIDES) {
        const rails = [wantLayout, fromLayout, liveLayout].map(
            (layout) => layout.edgeGroups?.[side]
        );
        const groupId = [rails[2], rails[0], rails[1]]
            .map((rail) => (rail?.group as GroupPanelViewState | undefined)?.id)
            .find((id) => id !== undefined);
        if (groupId === undefined || !states.has(groupId)) {
            continue;
        }
        const rail: Record<string, unknown> = {};
        const keys = new Set(
            rails.flatMap((r) => Object.keys(r ?? {})).filter((k) => k !== 'group')
        );
        for (const key of keys) {
            const [w, f, l] = rails.map(
                (r) => (r as Record<string, unknown> | undefined)?.[key]
            );
            const value = pick(w, f, l);
            if (value !== undefined) {
                rail[key] = value;
            }
        }
        rail.group = states.get(groupId);
        edgeGroups ??= {};
        edgeGroups[side] = rail as unknown as SerializedEdgeGroup;
    }

    // 7. Panels, active group.
    const panels: Record<string, GroupviewPanelState> = {};
    for (const [id, target] of targets) {
        if (states.has(target.group)) {
            panels[id] = target.state;
        }
    }
    const activeGroup = [
        pick(
            wantLayout.activeGroup,
            fromLayout.activeGroup,
            liveLayout.activeGroup
        ),
        liveLayout.activeGroup,
        wantLayout.activeGroup,
        ...leaves(tree.root),
    ].find((id) => id !== undefined && states.has(id));

    const result: SerializedDock = {
        grid: {
            root: tree.root,
            orientation: tree.orientation,
            width: liveLayout.grid.width,
            height: liveLayout.grid.height,
        },
        panels,
    };
    if (activeGroup !== undefined) {
        result.activeGroup = activeGroup;
    }
    if (edgeGroups) {
        result.edgeGroups = edgeGroups;
    }
    return result;
}

function rankIn(primary: string[], id: string, secondary: string[]): number {
    const at = primary.indexOf(id);
    return at >= 0 ? at : 1e6 + secondary.indexOf(id);
}
