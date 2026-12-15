import { DockComponent } from '../../dock/dockComponent';
import type {
    EdgeGroupAutoHide,
    EdgeGroupPosition,
    EdgeGroupReveal,
} from '../../dock/dockShell';
import { EDGE_DRAG_REVEAL_DELAY } from '../../dock/edgeAutoHide';
import type { DockGroupPanelApi } from '../../api/dockGroupPanelApi';
import type { IContentRenderer } from '../../dock/types';
import { PointerDragController } from '../../dnd/pointer/pointerDragController';

class TestContent implements IContentRenderer {
    readonly element = document.createElement('div');

    constructor() {
        this.element.tabIndex = 0;
    }

    init(): void {
        //
    }
}

const POSITIONS: EdgeGroupPosition[] = ['left', 'right', 'top', 'bottom'];
const REVEALS: EdgeGroupReveal[] = ['overlay', 'push'];
const CASES = POSITIONS.flatMap((position) =>
    REVEALS.map((reveal) => ({ position, reveal }))
);

const WIDTH = 1000;
const HEIGHT = 800;
const RAIL_SIZE = 240;

let dock: DockComponent;
let container: HTMLElement;

function createDock(): DockComponent {
    container = document.createElement('div');
    document.body.appendChild(container);
    dock = new DockComponent(container, {
        createComponent: () => new TestContent(),
        disableAutoResizing: true,
    });
    dock.layout(WIDTH, HEIGHT);
    dock.addPanel({ id: 'main', component: 'default' });
    return dock;
}

function addRail(
    position: EdgeGroupPosition,
    autoHide: EdgeGroupAutoHide = true
): DockGroupPanelApi {
    const id = `${position}-rail`;
    const api = dock.addEdgeGroup(position, {
        id,
        initialSize: RAIL_SIZE,
        autoHide,
    });
    dock.addPanel({
        id: `${position}-panel`,
        component: 'default',
        position: { referenceGroup: id, direction: 'within' },
    });
    return api;
}

function setup(
    position: EdgeGroupPosition,
    autoHide: EdgeGroupAutoHide = true
): { rail: DockGroupPanelApi; element: HTMLElement } {
    createDock();
    const rail = addRail(position, autoHide);
    return { rail, element: railElement(position) };
}

function railElement(position: EdgeGroupPosition): HTMLElement {
    return dock.rootElement.querySelector<HTMLElement>(
        `[data-testid="kx-edge-group-${position}-rail"]`
    )!;
}

function strip(element: HTMLElement): HTMLElement {
    return element.querySelector<HTMLElement>(
        '.kx-tabs-and-actions-container'
    )!;
}

function pointer(type: string, target: EventTarget): void {
    target.dispatchEvent(
        new PointerEvent(type, { bubbles: type !== 'pointerleave' })
    );
}

function enter(element: HTMLElement): void {
    pointer('pointerover', strip(element));
}

/** The pointer moves to the grid, off every rail and sash. */
function leaveToGrid(): void {
    pointer('pointerover', dock.element);
}

function dragEvent(type: string, target: EventTarget, related?: Node): void {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'relatedTarget', { value: related ?? null });
    target.dispatchEvent(event);
}

/**
 * onDidLayoutChange is delivered on a microtask, which the fake timers own.
 * Advancing by zero runs it without moving any auto-hide countdown.
 */
function flush(): void {
    vi.advanceTimersByTime(0);
}

/** The size of the main grid along the axis the rail takes space from. */
function gridSize(position: EdgeGroupPosition): number {
    return position === 'left' || position === 'right'
        ? gridWidth()
        : dock.getGroupPanel('main')!.group.api.height;
}

/** `main` is the only grid group, so it is as wide as the grid. */
function gridWidth(): number {
    return dock.getGroupPanel('main')!.group.api.width;
}

function railSize(rail: DockGroupPanelApi, position: EdgeGroupPosition): number {
    return position === 'left' || position === 'right'
        ? rail.width
        : rail.height;
}

describe('edge rail autoHide', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        dock?.dispose();
        container?.remove();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    describe.each(CASES)('$position rail, $reveal reveal', ({ position, reveal }) => {
        test('starts collapsed and reveals on hover', () => {
            const { rail, element } = setup(position, { reveal });
            expect(rail.isCollapsed()).toBe(true);
            expect(element.hasAttribute('data-collapsed')).toBe(true);

            const collapsedGrid = gridSize(position);
            const changes: boolean[] = [];
            rail.onDidCollapsedChange((e) => changes.push(e.isCollapsed));

            enter(element);

            expect(rail.isCollapsed()).toBe(false);
            expect(element.hasAttribute('data-collapsed')).toBe(false);
            expect(changes).toEqual([false]);
            expect(railSize(rail, position)).toBe(RAIL_SIZE);

            if (reveal === 'overlay') {
                expect(element.dataset.reveal).toBe('overlay');
                expect(gridSize(position)).toBe(collapsedGrid);
            } else {
                expect(element.dataset.reveal).toBeUndefined();
                expect(gridSize(position)).toBeLessThan(collapsedGrid);
            }
        });

        test('collapses closeDelay after the pointer leaves, not before', () => {
            const { rail, element } = setup(position, { reveal });
            const collapsedGrid = gridSize(position);
            enter(element);

            leaveToGrid();
            vi.advanceTimersByTime(599);
            expect(rail.isCollapsed()).toBe(false);

            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(true);
            expect(element.dataset.reveal).toBeUndefined();
            expect(gridSize(position)).toBe(collapsedGrid);
        });

        test('re-entering within closeDelay keeps it open', () => {
            const { rail, element } = setup(position, { reveal });
            enter(element);
            leaveToGrid();
            vi.advanceTimersByTime(400);

            enter(element);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            pointer('pointerleave', dock.rootElement);
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('hovering the sash next to it keeps it open but does not reveal it', () => {
            const { rail, element } = setup(position, { reveal });
            const sash = dock.rootElement.querySelector<HTMLElement>('.kx-sash')!;

            pointer('pointerover', sash);
            vi.advanceTimersByTime(1000);
            expect(rail.isCollapsed()).toBe(true);

            enter(element);
            pointer('pointerover', sash);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            leaveToGrid();
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('a sash drag across the collapsed rail does not reveal it', () => {
            const { rail, element } = setup(position, { reveal });
            const sash = dock.rootElement.querySelector<HTMLElement>('.kx-sash')!;

            pointer('pointerdown', sash);
            enter(element);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(true);

            // Releasing over the rail is not a fresh hover either.
            pointer('pointerup', document);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(true);

            // Leaving and coming back is.
            leaveToGrid();
            enter(element);
            expect(rail.isCollapsed()).toBe(false);
        });

        test('a sash drag that leaves the revealed rail does not collapse it', () => {
            const { rail, element } = setup(position, { reveal });
            const sash = dock.rootElement.querySelector<HTMLElement>('.kx-sash')!;
            enter(element);

            pointer('pointerover', sash);
            pointer('pointerdown', sash);
            leaveToGrid();
            pointer('pointerleave', dock.rootElement);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            pointer('pointerup', document);
            vi.advanceTimersByTime(599);
            expect(rail.isCollapsed()).toBe(false);
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('a sash drag started while a collapse is pending suspends it', () => {
            const { rail, element } = setup(position, { reveal });
            const sash = dock.rootElement.querySelector<HTMLElement>('.kx-sash')!;
            enter(element);
            leaveToGrid();
            vi.advanceTimersByTime(300);

            pointer('pointerdown', sash);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            pointer('pointercancel', document);
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('focus moving into the rail reveals it and holds it open', () => {
            const { rail, element } = setup(position, { reveal });
            const tab = element.querySelector<HTMLElement>('.kx-tab')!;
            tab.tabIndex = 0;
            const outside = dock.getGroupPanel('main')!.view.content.element;
            outside.focus();

            tab.focus();
            expect(document.activeElement).toBe(tab);
            expect(rail.isCollapsed()).toBe(false);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            outside.focus();
            vi.advanceTimersByTime(599);
            expect(rail.isCollapsed()).toBe(false);
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('focus that vanished without a focusout does not hold it open', () => {
            const { rail, element } = setup(position, { reveal });
            const tab = element.querySelector<HTMLElement>('.kx-tab')!;
            tab.tabIndex = 0;
            tab.focus();
            expect(rail.isCollapsed()).toBe(false);

            // The focused element goes away silently.
            const focusout = vi.fn();
            dock.rootElement.addEventListener('focusout', focusout);
            vi.spyOn(document, 'activeElement', 'get').mockReturnValue(
                document.body
            );
            expect(focusout).not.toHaveBeenCalled();

            enter(element);
            leaveToGrid();
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('expand() reveals it, and it collapses again when nothing holds it', () => {
            const { rail, element } = setup(position, { reveal });

            rail.expand();
            expect(rail.isCollapsed()).toBe(false);
            expect(element.dataset.reveal).toBe(
                reveal === 'overlay' ? 'overlay' : undefined
            );

            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('collapse() hides it at once, even while hovered', () => {
            const { rail, element } = setup(position, { reveal });
            enter(element);

            rail.collapse();
            expect(rail.isCollapsed()).toBe(true);
            expect(element.dataset.reveal).toBeUndefined();
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('a drag hovering it for 400 ms reveals it, and it collapses after the drop', () => {
            const { rail, element } = setup(position, { reveal });

            dragEvent('dragover', strip(element));
            vi.advanceTimersByTime(EDGE_DRAG_REVEAL_DELAY - 1);
            expect(rail.isCollapsed()).toBe(true);
            // dragover repeats while the pointer rests; it must not restart the wait.
            dragEvent('dragover', strip(element));
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(false);

            // Held open for as long as the drag stays over it.
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);

            dragEvent('drop', strip(element));
            vi.advanceTimersByTime(599);
            expect(rail.isCollapsed()).toBe(false);
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('a drag that passes over it in under 400 ms does not reveal it', () => {
            const { rail, element } = setup(position, { reveal });

            dragEvent('dragover', strip(element));
            vi.advanceTimersByTime(300);
            dragEvent('dragover', dock.element);
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('a revealed rail collapses closeDelay after the drag leaves it', () => {
            const { rail, element } = setup(position, { reveal });
            dragEvent('dragover', strip(element));
            vi.advanceTimersByTime(EDGE_DRAG_REVEAL_DELAY);
            expect(rail.isCollapsed()).toBe(false);

            dragEvent('dragover', dock.element);
            vi.advanceTimersByTime(599);
            expect(rail.isCollapsed()).toBe(false);
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('autoHide round-trips through toJSON / fromJSON into a fresh dock', () => {
            const { element } = setup(position, { reveal, closeDelay: 250 });
            enter(element); // saved while revealed
            const json = dock.toJSON();

            expect(json.edgeGroups![position]).toMatchObject({
                size: RAIL_SIZE,
                collapsed: true,
                autoHide: { reveal, closeDelay: 250 },
            });

            dock.dispose();
            container.remove();
            createDock();
            dock.fromJSON(JSON.parse(JSON.stringify(json)));

            const restored = dock.getEdgeGroup(position)!;
            expect(restored.autoHide).toEqual({
                reveal,
                openDelay: 0,
                closeDelay: 250,
            });
            expect(restored.isCollapsed()).toBe(true);

            // And it behaves as auto-hide without the host doing anything.
            enter(railElement(position));
            expect(restored.isCollapsed()).toBe(false);
            expect(railSize(restored, position)).toBe(RAIL_SIZE);
            leaveToGrid();
            vi.advanceTimersByTime(250);
            expect(restored.isCollapsed()).toBe(true);
        });
    });

    describe('overlay reveal', () => {
        function watchGrid() {
            const main = dock.getGroupPanel('main')!;
            const read = () => ({
                width: main.api.width,
                height: main.api.height,
                group: [main.group.api.width, main.group.api.height],
            });
            const layoutChanges = vi.fn();
            const committed = vi.fn();
            const dimensions = vi.fn();
            dock.onDidLayoutChange(layoutChanges);
            dock.api.onDidLayoutChange(committed);
            main.api.onDidDimensionsChange(dimensions);
            return { before: read(), read, layoutChanges, committed, dimensions };
        }

        test.each(POSITIONS)(
            'revealing the %s rail does not lay out the grid or fire onDidLayoutChange',
            (position) => {
                const { rail, element } = setup(position);
                flush();
                const grid = watchGrid();

                enter(element);
                flush();
                expect(rail.isCollapsed()).toBe(false);
                expect(grid.read()).toEqual(grid.before);

                leaveToGrid();
                vi.advanceTimersByTime(600);
                flush();
                expect(rail.isCollapsed()).toBe(true);

                expect(grid.layoutChanges).not.toHaveBeenCalled();
                expect(grid.committed).not.toHaveBeenCalled();
                expect(grid.dimensions).not.toHaveBeenCalled();
                expect(grid.read()).toEqual(grid.before);
            }
        );

        // The control for the test above: the same probes do see a push reveal.
        test.each(POSITIONS)(
            'a push reveal of the %s rail does resize the grid',
            (position) => {
                const { element } = setup(position, { reveal: 'push' });
                flush();
                const grid = watchGrid();

                enter(element);
                flush();

                expect(grid.dimensions).toHaveBeenCalled();
                expect(grid.read()).not.toEqual(grid.before);
            }
        );

        test('reports the revealed rail through overlayEdgeGroups for coveredBy', () => {
            const { element } = setup('left');
            const changes = vi.fn();
            dock.onDidEdgeOverlayChange(changes);
            expect(dock.overlayEdgeGroups).toEqual([]);

            const rect = new DOMRect(0, 0, RAIL_SIZE, HEIGHT);
            vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(rect);

            enter(element);
            expect(changes).toHaveBeenCalledTimes(1);
            expect(dock.overlayEdgeGroups).toEqual([
                {
                    position: 'left',
                    group: dock.getGroupPanel('left-panel')!.group,
                    rect,
                },
            ]);

            leaveToGrid();
            vi.advanceTimersByTime(600);
            expect(changes).toHaveBeenCalledTimes(2);
            expect(dock.overlayEdgeGroups).toEqual([]);
        });

        test('a push reveal is never reported as covering anything', () => {
            const { element } = setup('left', { reveal: 'push' });
            const changes = vi.fn();
            dock.onDidEdgeOverlayChange(changes);

            enter(element);
            expect(changes).not.toHaveBeenCalled();
            expect(dock.overlayEdgeGroups).toEqual([]);
        });
    });

    describe('delays', () => {
        test('openDelay waits before revealing and is cancelled by leaving', () => {
            const { rail, element } = setup('left', { openDelay: 150 });

            enter(element);
            vi.advanceTimersByTime(100);
            leaveToGrid();
            vi.advanceTimersByTime(1000);
            expect(rail.isCollapsed()).toBe(true);

            enter(element);
            vi.advanceTimersByTime(149);
            expect(rail.isCollapsed()).toBe(true);
            vi.advanceTimersByTime(1);
            expect(rail.isCollapsed()).toBe(false);
        });

        test('a click on the strip reveals without waiting for openDelay', () => {
            const { rail, element } = setup('left', { openDelay: 5000 });

            enter(element);
            strip(element).dispatchEvent(new MouseEvent('click', { bubbles: true }));
            expect(rail.isCollapsed()).toBe(false);
        });

        test('defaults are overlay, 0 ms and 600 ms', () => {
            const { rail } = setup('left');
            expect(rail.autoHide).toEqual({
                reveal: 'overlay',
                openDelay: 0,
                closeDelay: 600,
            });
        });
    });

    describe('several rails', () => {
        test('revealing one auto-hide rail collapses the other immediately', () => {
            createDock();
            const left = addRail('left');
            const bottom = addRail('bottom', { reveal: 'push' });

            enter(railElement('left'));
            expect(left.isCollapsed()).toBe(false);

            enter(railElement('bottom'));
            expect(bottom.isCollapsed()).toBe(false);
            expect(left.isCollapsed()).toBe(true);
        });

        test('a rail that is not auto-hide is left alone', () => {
            createDock();
            const left = addRail('left');
            const right = addRail('right', false);
            expect(right.isCollapsed()).toBe(false);
            expect(right.autoHide).toBeUndefined();

            enter(railElement('left'));
            expect(right.isCollapsed()).toBe(false);

            right.collapse();
            enter(railElement('right'));
            vi.advanceTimersByTime(5000);
            expect(right.isCollapsed()).toBe(true);

            right.expand();
            vi.advanceTimersByTime(5000);
            expect(right.isCollapsed()).toBe(false);
            expect(left.isCollapsed()).toBe(true);
        });
    });

    describe('setAutoHide', () => {
        test('turning it off pins a revealed overlay rail open in place', () => {
            const { rail, element } = setup('left');
            const collapsedGrid = gridWidth();
            enter(element);

            rail.setAutoHide(false);

            expect(rail.autoHide).toBeUndefined();
            expect(rail.isCollapsed()).toBe(false);
            expect(element.dataset.reveal).toBeUndefined();
            expect(gridWidth()).toBeLessThan(collapsedGrid);

            leaveToGrid();
            vi.advanceTimersByTime(5000);
            expect(rail.isCollapsed()).toBe(false);
            expect(dock.toJSON().edgeGroups!.left!.autoHide).toBeUndefined();
        });

        test('turning it on for an open rail hides it once nothing holds it', () => {
            const { rail, element } = setup('left', false);
            const pinnedGrid = gridWidth();
            expect(rail.isCollapsed()).toBe(false);

            rail.setAutoHide(true);

            // Still open, now floating above the grid.
            expect(rail.isCollapsed()).toBe(false);
            expect(element.dataset.reveal).toBe('overlay');
            expect(gridWidth()).toBeGreaterThan(pinnedGrid);

            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });

        test('changing the reveal mode re-applies it to a revealed rail', () => {
            const { rail, element } = setup('left', { reveal: 'push' });
            enter(element);
            const pushedGrid = gridWidth();

            rail.setAutoHide({ reveal: 'overlay' });

            expect(rail.isCollapsed()).toBe(false);
            expect(element.dataset.reveal).toBe('overlay');
            expect(gridWidth()).toBeGreaterThan(pushedGrid);
        });

        test('fires onDidLayoutChange so the host saves the setting', () => {
            const { rail } = setup('left');
            flush();
            const committed = vi.fn();
            dock.api.onDidLayoutChange(committed);

            rail.setAutoHide({ reveal: 'push' });
            flush();
            expect(committed).toHaveBeenCalledTimes(1);
        });

        test('fromJSON turns auto-hide off for a rail the snapshot saved as pinned', () => {
            const { rail, element } = setup('left', false);
            const pinned = dock.toJSON();

            rail.setAutoHide(true);
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);

            dock.fromJSON(pinned);
            const restored = dock.getEdgeGroup('left')!;
            expect(restored.autoHide).toBeUndefined();
            expect(restored.isCollapsed()).toBe(false);
            expect(element.isConnected ? element.dataset.reveal : undefined).toBeUndefined();
        });
    });

    describe('pointer-backend drags', () => {
        test('hovering a collapsed rail for 400 ms reveals it', () => {
            const { rail, element } = setup('left');
            vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
                new DOMRect(0, 0, 35, HEIGHT)
            );
            const controller = PointerDragController.getInstance();
            const source = strip(railElement('left'));
            const at = (type: string, x: number) =>
                new PointerEvent(type, { clientX: x, clientY: 100, pointerId: 7 });

            controller.beginDrag({
                pointerEvent: at('pointerdown', 500),
                source,
                getData: () => ({ dispose: () => undefined }),
            });
            window.dispatchEvent(at('pointermove', 10));
            vi.advanceTimersByTime(EDGE_DRAG_REVEAL_DELAY);
            expect(rail.isCollapsed()).toBe(false);

            window.dispatchEvent(at('pointerup', 10));
            vi.advanceTimersByTime(600);
            expect(rail.isCollapsed()).toBe(true);
        });
    });

    test('disposing the dock with a collapse pending leaves no timer behind', () => {
        const { element } = setup('left');
        flush();
        enter(element);
        leaveToGrid();
        expect(vi.getTimerCount()).toBe(1);

        dock.dispose();
        expect(vi.getTimerCount()).toBe(0);
    });
});
