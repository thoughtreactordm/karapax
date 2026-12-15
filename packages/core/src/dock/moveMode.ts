/**
 * Keyboard move mode (W1-22, the keyboard side of the drop compass).
 * Clean-room.
 *
 * `api.commands.startMoveMode()` picks up the active panel. While the mode
 * is on, arrow keys pick a drop target and Enter commits; Escape cancels.
 * The keys run the `dock.moveMode*` registry commands, so a host can bind
 * other keys to the same ids. The target is previewed with the same compass
 * (in compass mode) and region preview a drag shows.
 *
 * Picking, from a group target:
 * - an arrow selects that edge of the group (a split beside it);
 * - the opposite arrow from a selected edge goes back to the center (a tab);
 * - the same arrow again leaves for the neighbouring group in that direction,
 *   or, with none, for the layout's outer edge on that side;
 * - from the outer edge, the opposite arrow returns to the group it left.
 * Targets refused by locks and zone rules are skipped.
 */

import type { IDisposable } from '../lifecycle';
import { addDisposableListener } from '../events';
import type { Position } from '../dnd/droptarget';
import { COMPASS_ZONES } from '../dnd/compass';
import { resolveMessages } from './accessibilityMessages';
import type { CommandDirection } from './commandGeometry';
import type { DockComponent } from './dockComponent';
import type { DockGroupPanel } from './dockGroupPanel';
import type { IDockPanel } from './dockPanel';

/** The current move mode target; `group` is absent for the layout's outer edge. */
export interface DockMoveModeState {
    readonly panel: IDockPanel;
    readonly group: DockGroupPanel | undefined;
    readonly position: Position | undefined;
}

/** Set on the dock root while move mode is on. */
export const MOVE_MODE_ATTRIBUTE = 'data-move-mode';

const OPPOSITE: Record<Position, Position> = {
    left: 'right',
    right: 'left',
    top: 'bottom',
    bottom: 'top',
    center: 'center',
};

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

const ROOT_ZONES: readonly Position[] = ['left', 'right', 'top', 'bottom'];

const KEY_COMMANDS: Record<string, string> = {
    ArrowLeft: 'dock.moveModeLeft',
    ArrowRight: 'dock.moveModeRight',
    ArrowUp: 'dock.moveModeUp',
    ArrowDown: 'dock.moveModeDown',
    Enter: 'dock.moveModeCommit',
    Escape: 'dock.moveModeCancel',
};

interface State {
    readonly panel: IDockPanel;
    readonly source: DockGroupPanel;
    /** `undefined` targets the layout's outer edge. */
    target: DockGroupPanel | undefined;
    zone: Position | undefined;
    /** The group the outer-edge target was reached from. */
    back: DockGroupPanel | undefined;
}

/** What move mode needs from the command layer. */
export interface MoveModeHost {
    readonly dock: DockComponent;
    neighbour(
        group: DockGroupPanel,
        direction: CommandDirection
    ): DockGroupPanel | undefined;
    zoneAllows(
        source: DockGroupPanel,
        target: DockGroupPanel,
        panels: readonly IDockPanel[]
    ): boolean;
    execute(id: string): boolean;
}

export class MoveMode implements IDisposable {
    private _state: State | undefined;
    private _keys: IDisposable | undefined;
    /** Where the preview is showing, to clear it. */
    private _shown: DockGroupPanel | 'root' | undefined;

    constructor(private readonly host: MoveModeHost) {}

    private get dock(): DockComponent {
        return this.host.dock;
    }

    get state(): DockMoveModeState | undefined {
        const state = this._state;
        return state
            ? { panel: state.panel, group: state.target, position: state.zone }
            : undefined;
    }

    start(): boolean {
        const source = this.dock.activeGroup;
        const panel = source?.activePanel;
        if (!source || !panel || this.dock.hasMaximizedGroup()) {
            return false;
        }
        if (this.dock.getGroupLock(source).move) {
            this.announce((m) => m.moveNotAllowed(), 'assertive');
            return false;
        }
        this.end();
        this._state = {
            panel,
            source,
            target: source,
            zone: undefined,
            back: undefined,
        };
        const doc = this.dock.rootElement.ownerDocument;
        this._keys = addDisposableListener(
            doc,
            'keydown',
            (e: KeyboardEvent) => this.onKey(e),
            true
        );
        this.dock.rootElement.setAttribute(MOVE_MODE_ATTRIBUTE, '');
        this.render();
        this.announce((m) => m.moveStarted(this.title(panel)));
        return true;
    }

    pick(direction: CommandDirection): boolean {
        const state = this.live();
        if (!state) {
            return false;
        }
        const position = toPosition(direction);
        const opposite = OPPOSITE[position];

        if (!state.target) {
            // On the layout's outer edge.
            if (state.zone === position) {
                return false;
            }
            if (state.zone === opposite) {
                const back = this.exists(state.back)
                    ? state.back!
                    : state.source;
                this.setTarget(back, this.firstAllowed(back, [state.zone, 'center']));
                return true;
            }
            if (!this.rootZones().includes(position)) {
                return false;
            }
            state.zone = position;
            this.render();
            return true;
        }

        const group = state.target;
        const allowed = this.groupZones(group);
        if (state.zone === opposite && opposite !== 'center') {
            state.zone = allowed.includes('center') ? 'center' : undefined;
            this.render();
            return true;
        }
        if (state.zone !== position && allowed.includes(position)) {
            state.zone = position;
            this.render();
            return true;
        }

        // Leave the group that way, past groups that refuse every target.
        let next = this.host.neighbour(group, direction);
        const seen = new Set<DockGroupPanel>([group]);
        while (next && this.groupZones(next).length === 0 && !seen.has(next)) {
            seen.add(next);
            next = this.host.neighbour(next, direction);
        }
        if (next && seen.has(next)) {
            next = undefined;
        }
        if (next) {
            this.setTarget(next, this.firstAllowed(next, ['center', opposite]));
            return true;
        }
        if (this.rootZones().includes(position)) {
            state.back = group;
            this.setTarget(undefined, position);
            return true;
        }
        return false;
    }

    commit(): boolean {
        const state = this.live();
        if (!state) {
            return false;
        }
        const { panel, source, target, zone } = state;
        if (!zone) {
            return false;
        }
        const allowed = target ? this.groupZones(target) : this.rootZones();
        if (!allowed.includes(zone)) {
            this.announce((m) => m.moveNotAllowed(), 'assertive');
            return false;
        }

        this.end();
        const from = { groupId: source.id, panelId: panel.id };
        this.dock.batch(
            () => {
                if (!target) {
                    this.dock.moveToRoot(from, zone);
                    return;
                }
                if (
                    target.api.location.type === 'edge' &&
                    this.dock.isEdgeGroupCollapsed(target)
                ) {
                    this.dock.setEdgeGroupCollapsed(target, false);
                }
                this.dock.moveGroupOrPanel({
                    from,
                    to: { group: target, position: zone },
                });
            },
            { reason: 'user' }
        );

        const landed = panel.group;
        this.dock.doSetGroupAndPanelActive(landed);
        landed.model.focusContent();
        this.announce((m) =>
            m.moveCommitted(
                this.title(panel),
                target ? this.groupTitle(target) : 'the layout',
                zone
            )
        );
        return true;
    }

    cancel(): boolean {
        if (!this._state) {
            return false;
        }
        this.end();
        this.announce((m) => m.moveCancelled());
        return true;
    }

    dispose(): void {
        this.end();
    }

    // #region helpers

    private onKey(e: KeyboardEvent): void {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
            return;
        }
        const id = KEY_COMMANDS[e.key];
        if (!id || !this._state) {
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        this.host.execute(id);
    }

    /** The state, or `undefined` (ending the mode) when its panel is gone. */
    private live(): State | undefined {
        const state = this._state;
        if (!state) {
            return undefined;
        }
        if (
            !this.dock.getGroupPanel(state.panel.id) ||
            !this.exists(state.source) ||
            state.panel.api.group !== state.source ||
            (state.target && !this.exists(state.target))
        ) {
            this.end();
            return undefined;
        }
        return state;
    }

    private exists(group: DockGroupPanel | undefined): boolean {
        return !!group && this.dock.groups.includes(group);
    }

    private setTarget(
        target: DockGroupPanel | undefined,
        zone: Position | undefined
    ): void {
        const state = this._state!;
        state.target = target;
        state.zone = zone;
        this.render();
    }

    private firstAllowed(
        group: DockGroupPanel,
        candidates: readonly (Position | undefined)[]
    ): Position | undefined {
        const allowed = this.groupZones(group);
        return candidates.find(
            (position) => position && allowed.includes(position)
        );
    }

    /** The drop positions on `group` that locks and zone rules allow. */
    private groupZones(group: DockGroupPanel): Position[] {
        const { panel, source } = this._state!;
        const lock = this.dock.getGroupLock(group);
        const rail = group.api.location.type === 'edge';
        const own = group === source;
        if (!own && !this.host.zoneAllows(source, group, [panel])) {
            return [];
        }
        return COMPASS_ZONES.filter((position) => {
            if (position === 'center') {
                // Tabbing into its own group would change nothing.
                return !own && !lock.stack;
            }
            // Rails don't split; a lone panel can't split off its own group.
            return (
                !rail && !lock.split && !(own && source.panels.length < 2)
            );
        });
    }

    /** The layout's outer-edge positions zone rules allow. */
    private rootZones(): Position[] {
        const zone = this._state!.source.model.zone;
        return zone !== undefined && this.dock.isProtectedZone(zone)
            ? []
            : [...ROOT_ZONES];
    }

    private render(): void {
        this.clearPreview();
        const state = this._state;
        if (!state) {
            return;
        }
        const compass = this.dock.options.dropOverlay === 'compass';
        if (!state.target) {
            this.dock.showRootMoveTarget(this.rootZones(), state.zone ?? null);
            this._shown = 'root';
        } else {
            const target = state.target.model.contentDropTarget;
            if (compass) {
                target.showCompass(
                    this.groupZones(state.target),
                    state.zone ?? null
                );
            }
            if (state.zone) {
                target.showOverlay(state.zone);
            }
            this._shown = state.target;
        }
        if (state.zone) {
            const zone = state.zone;
            const where = state.target
                ? this.groupTitle(state.target)
                : 'the layout';
            this.announce((m) => m.movePickEdge(zone, where));
        }
    }

    private clearPreview(): void {
        const shown = this._shown;
        this._shown = undefined;
        if (shown === 'root') {
            this.dock.clearRootMoveTarget();
        } else if (shown && this.exists(shown)) {
            shown.model.contentDropTarget.clearOverlay();
        }
    }

    private end(): void {
        if (!this._state) {
            return;
        }
        this._state = undefined;
        this.clearPreview();
        this._keys?.dispose();
        this._keys = undefined;
        this.dock.rootElement.removeAttribute(MOVE_MODE_ATTRIBUTE);
    }

    private title(panel: IDockPanel): string {
        return panel.title ?? panel.id;
    }

    private groupTitle(group: DockGroupPanel): string {
        const panel = group.activePanel;
        return panel ? this.title(panel) : 'empty group';
    }

    private announce(
        message: (messages: ReturnType<typeof resolveMessages>) => string,
        politeness?: 'polite' | 'assertive'
    ): void {
        const messages = resolveMessages(this.dock.options.messages);
        this.dock.announce(message(messages), politeness);
    }

    // #endregion
}
