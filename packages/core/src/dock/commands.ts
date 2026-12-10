/**
 * Keyboard-first layout commands (W1-20, spec section 15). Clean-room.
 *
 * Karapax ships commands, not key bindings: the host binds keys to
 * `api.commands.*` or runs them by id from a command palette. Every command
 * runs as one transaction with reason `user`, so locks, zone rules, veto
 * events and undo history apply as they do to drag and drop.
 */

import type { IDisposable } from '../lifecycle';
import type { Position } from '../dnd/droptarget';
import type { Direction } from '../gridview/baseComponentGridview';
import { resolveMessages } from './accessibilityMessages';
import { findNeighbour } from './commandGeometry';
import type { CommandDirection, CommandRect } from './commandGeometry';
import type { DockComponent } from './dockComponent';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';
import type { EdgeGroupPosition } from './dockShell';
import type { AddPanelOptions } from './options';
import { devWarn } from './zones';
import { MoveMode } from './moveMode';
import type { DockMoveModeState } from './moveMode';

export type { CommandDirection } from './commandGeometry';

/**
 * How `split` fills the new group: `'spawn'` creates a panel in it,
 * `'empty'` leaves it empty, `'move'` moves the target group's active tab
 * into it.
 */
export type SplitMode = 'spawn' | 'empty' | 'move';

/** A panel to create in a split's new group; the split decides its position. */
export type SplitPanelOptions = Omit<AddPanelOptions, 'position'>;

export interface SplitCommandOptions {
    /** The group to split beside (or its id). Defaults to the active group. */
    group?: DockGroupPanel | string;
    /** A panel to create in the new group. Implies `mode: 'spawn'`. */
    panel?: SplitPanelOptions;
    /** How to fill the new group. Omit both this and `panel` for a bare split. */
    mode?: SplitMode;
}

/** What the `onSplitRequest` hook is asked about a bare split. */
export interface SplitRequestEvent {
    readonly group: DockGroupPanel;
    readonly direction: CommandDirection;
    readonly activePanel: IDockPanel | undefined;
}

/**
 * The `onSplitRequest` answer: panel options to spawn, `'empty'`, `'move'`,
 * or `undefined` for the fallback (an empty group beside a group with one
 * panel or none; otherwise the active tab moves out).
 */
export type SplitRequestResult = SplitPanelOptions | 'empty' | 'move' | undefined;

/**
 * What spatial focus and group cycling do while a group is maximized:
 * `'switch'` maximizes the neighbour instead (found in the un-maximized
 * layout), `'none'` does nothing, `'exit'` restores the layout first.
 */
export type MaximizedNavigation = 'switch' | 'none' | 'exit';

/** `cycleTab` target: the next (`1`) or previous (`-1`) tab, or a tab index. */
export type CycleTabTarget = 1 | -1 | { readonly index: number };

export interface DockCommandArg {
    readonly name: string;
    readonly description: string;
    readonly optional: boolean;
}

/** A registered command, for host command palettes. */
export interface DockCommandInfo {
    /** `dock.`-prefixed id, e.g. `dock.focusLeft`. */
    readonly id: string;
    readonly title: string;
    /** The fields `execute(id, args)` reads from `args`, if any. */
    readonly args?: readonly DockCommandArg[];
}

export interface DockCommandsApi {
    /** Focus the nearest visible group in `direction` (rails included). */
    focus(direction: CommandDirection): boolean;
    /**
     * Move the active panel into the neighbouring group as a tab, or split
     * it off on that side when there is no neighbour.
     */
    move(direction: CommandDirection): boolean;
    /** Move the active group past its neighbour in `direction`. */
    moveGroup(direction: CommandDirection): boolean;
    /** Create a group on the `direction` side of a group and fill it. */
    split(direction: CommandDirection, options?: SplitCommandOptions): boolean;
    /**
     * Move the active group's `direction` edge outward by `step` pixels
     * (default: the `keyboardResizeStep` option, 24). A negative step moves
     * it inward.
     */
    resize(direction: CommandDirection, step?: number): boolean;
    /** Focus the next (`1`) or previous (`-1`) visible non-empty group. */
    cycleGroup(step: 1 | -1): boolean;
    /** Activate the next or previous tab, or the tab at an index. */
    cycleTab(target: CycleTabTarget): boolean;
    /** Maximize the active grid group, or restore it. */
    toggleMaximize(): boolean;
    /** Expand and focus the rail on `side`, or collapse it. */
    toggleEdge(side: EdgeGroupPosition): boolean;
    /** Undo the latest recorded layout change (see `api.history`). */
    undo(): boolean;
    /** Redo the latest undone layout change. */
    redo(): boolean;
    /**
     * Pick up the active panel to move it by keyboard. While the mode is on,
     * arrow keys pick a target (previewed like a drag, with the compass when
     * `dropOverlay` is `'compass'`), Enter commits and Escape cancels. The
     * keys run the `dock.moveMode*` commands.
     */
    startMoveMode(): boolean;
    /** Move mode: pick the next target in `direction`. */
    moveModeTarget(direction: CommandDirection): boolean;
    /** Move mode: move the panel to the picked target and end the mode. */
    commitMoveMode(): boolean;
    /** Move mode: end it without moving. */
    cancelMoveMode(): boolean;
    /** The move mode target while the mode is on, else `undefined`. */
    readonly moveMode: DockMoveModeState | undefined;
    /** Every registered command. */
    list(): DockCommandInfo[];
    /**
     * Run a registered command by id. Returns `false` for an unknown id, or
     * when the command did nothing.
     */
    execute(id: string, args?: unknown): boolean;
}

/**
 * What a command did: nothing (`false`), something with no focus change
 * (`true`), something the rules refused (`'blocked'`), or something that
 * leaves `group` focused.
 */
type Outcome =
    | boolean
    | 'blocked'
    | {
          readonly group: DockGroupPanel;
          readonly announce?: { kind: 'focus' | 'move'; panel?: IDockPanel };
      };

const DIRECTIONS: readonly CommandDirection[] = ['left', 'right', 'up', 'down'];
const SIDES: readonly EdgeGroupPosition[] = ['left', 'right', 'top', 'bottom'];

const DEFAULT_RESIZE_STEP = 24;

function toPosition(direction: CommandDirection): Position {
    switch (direction) {
        case 'up':
            return 'top';
        case 'down':
            return 'bottom';
        default:
            return direction;
    }
}

function toDirection(direction: CommandDirection): Direction {
    switch (direction) {
        case 'up':
            return 'above';
        case 'down':
            return 'below';
        default:
            return direction;
    }
}

/** The direction pointing from a rail into the grid. */
const INWARD: Record<EdgeGroupPosition, CommandDirection> = {
    left: 'right',
    right: 'left',
    top: 'down',
    bottom: 'up',
};

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

interface Entry {
    readonly info: DockCommandInfo;
    readonly run: (args: unknown) => boolean;
}

function readNumber(args: unknown, key: string): number | undefined {
    if (typeof args === 'object' && args !== null) {
        const value = (args as Record<string, unknown>)[key];
        return typeof value === 'number' ? value : undefined;
    }
    return undefined;
}

export class DockCommands implements DockCommandsApi, IDisposable {
    private _lastGridGroup: DockGroupPanel | undefined;
    private readonly _registry: Map<string, Entry>;
    private readonly _subscription: IDisposable;
    private readonly _moveMode: MoveMode;

    constructor(private readonly dock: DockComponent) {
        this._subscription = dock.onDidActiveGroupChange((group) => {
            if (group && group.api.location.type === 'grid') {
                this._lastGridGroup = group;
            }
        });
        this._registry = this.buildRegistry();
        this._moveMode = new MoveMode({
            dock,
            neighbour: (group, direction) => this.neighbour(group, direction),
            zoneAllows: (source, target, panels) =>
                this.zoneAllows(source, target, panels),
            execute: (id) => this.execute(id),
        });
    }

    dispose(): void {
        this._moveMode.dispose();
        this._subscription.dispose();
        this._lastGridGroup = undefined;
    }

    // #region commands

    focus(direction: CommandDirection): boolean {
        return this.command(() => {
            const active = this.dock.activeGroup;
            if (!active) {
                return false;
            }
            const maximized = this.dock.maximizedGroup();
            if (!maximized) {
                const target = this.neighbour(active, direction);
                return target ? this.activate(target) : false;
            }
            return this.navigateMaximized(maximized, () =>
                this.neighbour(active, direction)
            );
        });
    }

    cycleGroup(step: 1 | -1): boolean {
        return this.command(() => {
            const active = this.dock.activeGroup;
            const maximized = this.dock.maximizedGroup();
            if (!maximized) {
                const target = this.nextGroup(active, step);
                return target && target !== active
                    ? this.activate(target)
                    : false;
            }
            return this.navigateMaximized(maximized, () => {
                const target = this.nextGroup(active, step);
                return target === active ? undefined : target;
            });
        });
    }

    cycleTab(target: CycleTabTarget): boolean {
        return this.command(() => {
            const group = this.dock.activeGroup;
            const panels = group?.panels ?? [];
            if (!group || panels.length === 0) {
                return false;
            }
            let index: number;
            if (typeof target === 'object') {
                index = target.index;
                if (!Number.isInteger(index) || index < 0 || index >= panels.length) {
                    return false;
                }
            } else {
                const current = group.activePanel
                    ? panels.indexOf(group.activePanel)
                    : -1;
                index = (current + target + panels.length) % panels.length;
            }
            const panel = panels[index];
            if (panel === group.activePanel && this.dock.activeGroup === group) {
                return false;
            }
            this.dock.setActivePanel(panel);
            return { group, announce: { kind: 'focus', panel } };
        });
    }

    move(direction: CommandDirection): boolean {
        return this.command(() => {
            const source = this.dock.activeGroup;
            const panel = source?.activePanel;
            if (!source || !panel || this.dock.hasMaximizedGroup()) {
                return false;
            }
            if (this.dock.getGroupLock(source).move) {
                return 'blocked';
            }
            const target = this.neighbour(source, direction);
            if (target) {
                if (this.dock.getGroupLock(target).stack) {
                    return 'blocked';
                }
                if (!this.zoneAllows(source, target, [panel])) {
                    return 'blocked';
                }
                this.expandRail(target);
                this.dock.moveGroupOrPanel({
                    from: { groupId: source.id, panelId: panel.id },
                    to: { group: target, position: 'center' },
                });
            } else {
                // Nothing that way: split the panel off on that side.
                if (this.isRail(source) || source.panels.length < 2) {
                    return false;
                }
                if (this.dock.getGroupLock(source).split) {
                    return 'blocked';
                }
                this.dock.moveGroupOrPanel({
                    from: { groupId: source.id, panelId: panel.id },
                    to: { group: source, position: toPosition(direction) },
                });
            }
            this.dock.doSetGroupAndPanelActive(panel.group);
            return { group: panel.group, announce: { kind: 'move', panel } };
        });
    }

    moveGroup(direction: CommandDirection): boolean {
        return this.command(() => {
            const group = this.dock.activeGroup;
            if (!group || this.isRail(group) || this.dock.hasMaximizedGroup()) {
                return false;
            }
            if (this.dock.getGroupLock(group).move) {
                return 'blocked';
            }
            const target = this.neighbour(group, direction);
            if (!target || this.isRail(target)) {
                return false;
            }
            if (this.dock.getGroupLock(target).split) {
                return 'blocked';
            }
            if (!this.zoneAllows(group, target, group.panels)) {
                return 'blocked';
            }
            const panel = group.activePanel;
            this.dock.moveGroupOrPanel({
                from: { groupId: group.id },
                to: { group: target, position: toPosition(direction) },
            });
            // A protected slot stays put and its panels move to a new group.
            const moved = panel?.group ?? group;
            this.dock.doSetGroupAndPanelActive(moved);
            return { group: moved, announce: { kind: 'move', panel } };
        });
    }

    split(direction: CommandDirection, options: SplitCommandOptions = {}): boolean {
        return this.command(() => {
            if (this.dock.hasMaximizedGroup()) {
                return false;
            }
            const target = this.resolveGroup(options.group);
            if (!target) {
                return false;
            }
            if (this.isRail(target)) {
                devWarn(`split: rail '${target.id}' can't be split`);
                return false;
            }
            if (this.dock.getGroupLock(target).split) {
                return 'blocked';
            }

            let mode = options.mode;
            let panel = options.panel;
            if (panel) {
                if (mode && mode !== 'spawn') {
                    devWarn(
                        `split: mode '${mode}' ignored because a panel was given`
                    );
                }
                mode = 'spawn';
            }
            if (!mode || (mode === 'spawn' && !panel)) {
                const answer = this.dock.options.onSplitRequest?.({
                    group: target,
                    direction,
                    activePanel: target.activePanel,
                });
                if (answer === 'empty' || answer === 'move') {
                    mode = answer;
                } else if (answer && typeof answer === 'object') {
                    mode = 'spawn';
                    panel = answer;
                } else if (mode === 'spawn') {
                    devWarn('split: mode spawn needs a panel');
                    return false;
                } else {
                    mode = target.panels.length > 1 ? 'move' : 'empty';
                }
            }

            switch (mode) {
                case 'spawn': {
                    const spawn = panel!;
                    const accepts = this.dock.zonePolicy(target.model.zone)?.accepts;
                    if (
                        accepts &&
                        !accepts({
                            id: spawn.id,
                            component: spawn.component,
                            title: spawn.title,
                            params: spawn.params,
                        })
                    ) {
                        devWarn(
                            `split: zone '${target.model.zone}' does not accept panel '${spawn.id}'`
                        );
                        return false;
                    }
                    const created = this.dock.addPanel({
                        ...spawn,
                        position: {
                            referenceGroup: target,
                            direction: toDirection(direction),
                        },
                    } as AddPanelOptions);
                    this.dock.doSetGroupAndPanelActive(created.group);
                    return {
                        group: created.group,
                        announce: { kind: 'focus', panel: created },
                    };
                }
                case 'empty': {
                    const group = this.dock.addGroup({
                        referenceGroup: target,
                        direction: toDirection(direction),
                    });
                    this.dock.doSetGroupAndPanelActive(group);
                    return { group, announce: { kind: 'focus' } };
                }
                case 'move': {
                    const moving = target.activePanel;
                    if (!moving || target.panels.length < 2) {
                        return false;
                    }
                    this.dock.moveGroupOrPanel({
                        from: { groupId: target.id, panelId: moving.id },
                        to: { group: target, position: toPosition(direction) },
                    });
                    this.dock.doSetGroupAndPanelActive(moving.group);
                    return {
                        group: moving.group,
                        announce: { kind: 'move', panel: moving },
                    };
                }
            }
            return false;
        });
    }

    resize(direction: CommandDirection, step?: number): boolean {
        return this.command(() => {
            const group = this.dock.activeGroup;
            if (!group || this.dock.hasMaximizedGroup()) {
                return false;
            }
            const delta =
                step ?? this.dock.options.keyboardResizeStep ?? DEFAULT_RESIZE_STEP;
            if (!Number.isFinite(delta) || delta === 0) {
                return false;
            }
            const rail = this.dock.edgePositionOf(group);
            if (rail) {
                // A rail's only movable edge is the one facing the grid.
                if (direction !== INWARD[rail]) {
                    return false;
                }
                if (this.dock.getGroupLock(group).resize || this.anyGridResizeLocked()) {
                    return 'blocked';
                }
                return this.dock.resizeEdgeGroupBy(rail, delta) !== 0;
            }
            const side = toPosition(direction);
            const edge = this.dock.gridEdgeBeside(group, side);
            if (edge) {
                if ([...edge.grow, ...edge.shrink].some((g) => this.dock.getGroupLock(g).resize)) {
                    return 'blocked';
                }
                return edge.resize(delta) !== 0;
            }
            // On the grid's outer edge: a docked rail on that side gives way.
            const outer = side as EdgeGroupPosition;
            const neighbour = this.dock.edgeGroup(outer);
            if (!neighbour) {
                return false;
            }
            if (
                this.dock.getGroupLock(neighbour).resize ||
                this.anyGridResizeLocked()
            ) {
                return 'blocked';
            }
            return this.dock.resizeEdgeGroupBy(outer, -delta) !== 0;
        });
    }

    toggleMaximize(): boolean {
        return this.command(() => {
            const group = this.dock.activeGroup;
            if (!group || this.isRail(group)) {
                return false;
            }
            if (this.dock.isMaximizedGroup(group)) {
                this.dock.exitMaximizedGroup();
            } else {
                this.dock.maximizeGroup(group);
            }
            return true;
        });
    }

    toggleEdge(side: EdgeGroupPosition): boolean {
        return this.command(() => {
            const rail = this.dock.edgeGroup(side);
            if (!rail || !this.dock.isEdgeGroupVisible(side)) {
                return false;
            }
            if (this.dock.isEdgeGroupCollapsed(rail)) {
                return this.activate(rail);
            }
            const wasActive = this.dock.activeGroup === rail;
            this.dock.setEdgeGroupCollapsed(rail, true);
            if (!wasActive) {
                return true;
            }
            const back = this.returnGroup();
            return back ? this.activate(back) : true;
        });
    }

    undo(): boolean {
        return this.dock.history.undo();
    }

    redo(): boolean {
        return this.dock.history.redo();
    }

    startMoveMode(): boolean {
        return this._moveMode.start();
    }

    moveModeTarget(direction: CommandDirection): boolean {
        return this._moveMode.pick(direction);
    }

    commitMoveMode(): boolean {
        return this._moveMode.commit();
    }

    cancelMoveMode(): boolean {
        return this._moveMode.cancel();
    }

    get moveMode(): DockMoveModeState | undefined {
        return this._moveMode.state;
    }

    // #endregion

    // #region registry

    list(): DockCommandInfo[] {
        return [...this._registry.values()].map((entry) => entry.info);
    }

    execute(id: string, args?: unknown): boolean {
        const entry = this._registry.get(id);
        if (!entry) {
            devWarn(`commands.execute: unknown command '${id}'`);
            return false;
        }
        return entry.run(args);
    }

    private buildRegistry(): Map<string, Entry> {
        const entries: Entry[] = [];
        const add = (
            id: string,
            title: string,
            run: (args: unknown) => boolean,
            args?: DockCommandArg[]
        ) => entries.push({ info: args ? { id, title, args } : { id, title }, run });

        const splitArgs: DockCommandArg[] = [
            { name: 'group', description: 'The group (or its id) to split beside; default the active group', optional: true },
            { name: 'panel', description: 'Panel options to create in the new group', optional: true },
            { name: 'mode', description: "'spawn', 'empty' or 'move'", optional: true },
        ];
        const splitOptions = (args: unknown): SplitCommandOptions =>
            typeof args === 'object' && args !== null
                ? (args as SplitCommandOptions)
                : {};

        for (const direction of DIRECTIONS) {
            const name = capitalize(direction);
            add(`dock.focus${name}`, `Focus Group ${name}`, () => this.focus(direction));
            add(`dock.move${name}`, `Move Panel ${name}`, () => this.move(direction));
            add(`dock.moveGroup${name}`, `Move Group ${name}`, () => this.moveGroup(direction));
            add(
                `dock.split${name}`,
                `Split ${name}`,
                (args) => this.split(direction, splitOptions(args)),
                splitArgs
            );
            add(
                `dock.splitMove${name}`,
                `Split ${name} and Move Panel`,
                (args) => this.split(direction, { ...splitOptions(args), panel: undefined, mode: 'move' }),
                [splitArgs[0]]
            );
            add(
                `dock.resize${name}`,
                `Resize Group ${name}`,
                (args) => this.resize(direction, readNumber(args, 'step')),
                [{ name: 'step', description: 'Pixels; default the keyboardResizeStep option', optional: true }]
            );
        }
        add('dock.nextGroup', 'Focus Next Group', () => this.cycleGroup(1));
        add('dock.previousGroup', 'Focus Previous Group', () => this.cycleGroup(-1));
        add('dock.nextTab', 'Next Tab', () => this.cycleTab(1));
        add('dock.previousTab', 'Previous Tab', () => this.cycleTab(-1));
        add(
            'dock.selectTab',
            'Select Tab',
            (args) => {
                const index = readNumber(args, 'index');
                return index === undefined ? false : this.cycleTab({ index });
            },
            [{ name: 'index', description: 'Zero-based tab index', optional: false }]
        );
        add('dock.toggleMaximize', 'Toggle Maximize Group', () => this.toggleMaximize());
        for (const side of SIDES) {
            const name = capitalize(side);
            add(`dock.toggleEdge${name}`, `Toggle ${name} Rail`, () => this.toggleEdge(side));
        }
        add('dock.undo', 'Undo Layout Change', () => this.undo());
        add('dock.redo', 'Redo Layout Change', () => this.redo());
        add('dock.startMoveMode', 'Move Panel…', () => this.startMoveMode());
        for (const direction of DIRECTIONS) {
            add(
                `dock.moveMode${capitalize(direction)}`,
                `Move Mode: Pick Target ${capitalize(direction)}`,
                () => this.moveModeTarget(direction)
            );
        }
        add('dock.moveModeCommit', 'Move Mode: Commit', () => this.commitMoveMode());
        add('dock.moveModeCancel', 'Move Mode: Cancel', () => this.cancelMoveMode());

        return new Map(entries.map((entry) => [entry.info.id, entry]));
    }

    // #endregion

    // #region helpers

    /**
     * The group `step` places after `from` in cycling order: visible,
     * non-empty groups (expanded rails included), wrapping round. Used by
     * `cycleGroup` and by `moveToNext` / `moveToPrevious`. Reads the model
     * only, never the DOM.
     */
    nextGroup(
        from: DockGroupPanel | undefined,
        step: 1 | -1
    ): DockGroupPanel | undefined {
        const order = this.dock.commandGroups();
        const cyclable = (index: number) => {
            const { group, shown } = order[index];
            return (
                shown &&
                group.panels.length > 0 &&
                !(this.isRail(group) && this.dock.isEdgeGroupCollapsed(group))
            );
        };
        const start = from ? order.findIndex((entry) => entry.group === from) : -1;
        if (start === -1) {
            const indexes = order.map((_, i) => i);
            const first = (step === 1 ? indexes : indexes.reverse()).find(cyclable);
            return first === undefined ? undefined : order[first].group;
        }
        for (let i = 1; i <= order.length; i++) {
            const index = (((start + step * i) % order.length) + order.length) % order.length;
            if (cyclable(index)) {
                return order[index].group;
            }
        }
        return undefined;
    }

    /** Run `fn` as one `user` transaction, then move focus and announce. */
    private command(fn: () => Outcome): boolean {
        const outcome = this.dock.batch(fn, { reason: 'user' });
        if (outcome === 'blocked') {
            const messages = resolveMessages(this.dock.options.messages);
            this.dock.announce(messages.moveNotAllowed(), 'assertive');
            return false;
        }
        if (typeof outcome === 'boolean') {
            return outcome;
        }
        outcome.group.model.focusContent();
        const announce = outcome.announce;
        if (announce) {
            const panel = announce.panel ?? outcome.group.activePanel;
            if (panel) {
                this.dock.announceEvent(panel, announce.kind);
            } else {
                const messages = resolveMessages(this.dock.options.messages);
                this.dock.announce(messages.emptyGroupFocused());
            }
        }
        return true;
    }

    /**
     * A navigation command while `maximized` is maximized, following the
     * `maximizedNavigation` option. `find` runs against the restored layout.
     */
    private navigateMaximized(
        maximized: DockGroupPanel,
        find: () => DockGroupPanel | undefined
    ): Outcome {
        const mode = this.dock.options.maximizedNavigation ?? 'switch';
        if (mode === 'none') {
            return false;
        }
        this.dock.exitMaximizedGroup();
        const target = find();
        if (mode === 'exit') {
            return target ? this.activate(target) : true;
        }
        if (!target) {
            this.dock.maximizeGroup(maximized);
            return false;
        }
        if (!this.isRail(target)) {
            this.dock.maximizeGroup(target);
        }
        return this.activate(target);
    }

    private activate(group: DockGroupPanel): Outcome {
        this.expandRail(group);
        this.dock.doSetGroupAndPanelActive(group);
        return { group, announce: { kind: 'focus' } };
    }

    private expandRail(group: DockGroupPanel): void {
        if (this.isRail(group) && this.dock.isEdgeGroupCollapsed(group)) {
            this.dock.setEdgeGroupCollapsed(group, false);
        }
    }

    /** The nearest visible group in `direction` from `group`, on screen. */
    private neighbour(
        group: DockGroupPanel,
        direction: CommandDirection
    ): DockGroupPanel | undefined {
        const from = this.rectOf(group);
        if (!from) {
            return undefined;
        }
        const candidates: { item: DockGroupPanel; rect: CommandRect }[] = [];
        for (const { group: candidate, shown } of this.dock.commandGroups()) {
            if (candidate === group || !shown) {
                continue;
            }
            const rect = this.rectOf(candidate);
            if (rect) {
                candidates.push({ item: candidate, rect });
            }
        }
        return findNeighbour(from, candidates, direction);
    }

    /**
     * A group's rendered rectangle. A rail is measured by its slot, which
     * keeps a strip on screen while collapsed. `undefined` when not rendered.
     */
    private rectOf(group: DockGroupPanel): CommandRect | undefined {
        const rail = this.dock.edgePositionOf(group);
        const element =
            (rail && this.dock.edgeGroupElement(rail)) || group.element;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 && rect.height <= 0) {
            return undefined;
        }
        if (!rail && (rect.width <= 0 || rect.height <= 0)) {
            return undefined;
        }
        // A rail collapsed to nothing still has a side; give it a pixel.
        return {
            left: rect.left,
            top: rect.top,
            right: Math.max(rect.right, rect.left + 1),
            bottom: Math.max(rect.bottom, rect.top + 1),
        };
    }

    private isRail(group: DockGroupPanel): boolean {
        return group.api.location.type === 'edge';
    }

    private resolveGroup(
        group: DockGroupPanel | string | undefined
    ): DockGroupPanel | undefined {
        if (group === undefined) {
            return this.dock.activeGroup;
        }
        if (typeof group === 'string') {
            return this.dock.groups.find((g) => g.id === group);
        }
        return this.dock.groups.includes(group) ? group : undefined;
    }

    /**
     * Zone rules for panels leaving `source` for `target`: a protected
     * zone keeps its panels, and the target zone's `accepts` filters them.
     */
    private zoneAllows(
        source: DockGroupPanel,
        target: DockGroupPanel,
        panels: readonly IDockPanel[]
    ): boolean {
        const from = source.model.zone;
        const to = target.model.zone;
        if (from === to) {
            return true;
        }
        if (this.dock.isProtectedZone(from)) {
            return false;
        }
        const accepts = this.dock.zonePolicy(to)?.accepts;
        return (
            !accepts ||
            panels.every((panel) => accepts(this.dock.toZonePanel(panel)))
        );
    }

    private anyGridResizeLocked(): boolean {
        return this.dock.groups.some(
            (group) =>
                !this.isRail(group) && this.dock.getGroupLock(group).resize
        );
    }

    /** Where focus goes when the active rail collapses. */
    private returnGroup(): DockGroupPanel | undefined {
        const last = this._lastGridGroup;
        if (last && this.dock.groups.includes(last)) {
            return last;
        }
        return this.dock
            .commandGroups()
            .find(({ group, shown }) => shown && !this.isRail(group))?.group;
    }

    // #endregion
}
