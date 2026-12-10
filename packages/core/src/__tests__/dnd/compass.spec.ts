import { fireEvent } from '@testing-library/dom';
import {
    CompassOverlay,
    hitTestCompass,
    COMPASS_ZONES,
} from '../../dnd/compass';
import type { DropTargetCompassOptions } from '../../dnd/compass';
import { Droptarget } from '../../dnd/droptarget';
import type { Position } from '../../dnd/droptarget';
import { PointerDropTarget } from '../../dnd/pointer/pointerDropTarget';
import { PointerDragController } from '../../dnd/pointer/pointerDragController';
import type { PointerDragEvent } from '../../dnd/pointer/types';
import { createOffsetDragOverEvent } from '../__test_utils__/utils';
import type { Box } from '../__test_utils__/compass';
import {
    stubLayout,
    zoneBox,
    zoneCentre,
    zonesOf,
} from '../__test_utils__/compass';

/**
 * W1-22: the drop compass at the drop target level (both DnD backends).
 */

const HOST: Box = { left: 100, top: 50, width: 400, height: 300 };
const ALL: Position[] = ['top', 'bottom', 'left', 'right', 'center'];

afterEach(() => {
    vi.restoreAllMocks();
    PointerDragController.getInstance().cancel();
    document.body.innerHTML = '';
});

function compassOptions(
    overrides: Partial<DropTargetCompassOptions> = {}
): DropTargetCompassOptions {
    return {
        kind: 'group',
        enabled: () => true,
        allows: () => true,
        ...overrides,
    };
}

function mountHost(): HTMLElement {
    const element = document.createElement('div');
    document.body.appendChild(element);
    stubLayout(new Map([[element, HOST]]));
    return element;
}

describe('hitTestCompass', () => {
    const rects = (kind: 'group' | 'root') =>
        COMPASS_ZONES.map((position) => {
            const box = zoneBox(kind, position, HOST);
            return [
                position,
                {
                    left: box.left,
                    top: box.top,
                    right: box.left + box.width,
                    bottom: box.top + box.height,
                },
            ] as const;
        });

    test.each(COMPASS_ZONES)('hits the group %s zone', (position) => {
        const { clientX, clientY } = zoneCentre('group', position, HOST);
        expect(hitTestCompass(rects('group'), clientX, clientY)).toBe(position);
    });

    test.each(COMPASS_ZONES)('hits the root %s zone', (position) => {
        const { clientX, clientY } = zoneCentre('root', position, HOST);
        expect(hitTestCompass(rects('root'), clientX, clientY)).toBe(position);
    });

    test('includes zone edges', () => {
        const box = zoneBox('group', 'left', HOST);
        expect(hitTestCompass(rects('group'), box.left, box.top)).toBe('left');
        expect(
            hitTestCompass(
                rects('group'),
                box.left + box.width,
                box.top + box.height
            )
        ).toBe('left');
    });

    test('misses the gap between zones and the rest of the host', () => {
        const centre = zoneBox('group', 'center', HOST);
        // Inside the 4px gap between the left and center zones.
        expect(
            hitTestCompass(rects('group'), centre.left - 2, centre.top + 10)
        ).toBeNull();
        expect(hitTestCompass(rects('group'), HOST.left + 1, HOST.top + 1)).toBeNull();
    });

    test('never hits a zone with no size, and the first of overlapping zones wins', () => {
        const box = { left: 0, top: 0, right: 0, bottom: 0 };
        expect(hitTestCompass([['center', box]], 0, 0)).toBeNull();
        const big = { left: 0, top: 0, right: 10, bottom: 10 };
        expect(
            hitTestCompass(
                [
                    ['left', big],
                    ['center', big],
                ],
                5,
                5
            )
        ).toBe('left');
    });
});

describe('CompassOverlay', () => {
    test('renders only the given zones, in a stable order, as headless elements', () => {
        const host = mountHost();
        const overlay = new CompassOverlay('group');

        overlay.show(host, ['bottom', 'left', 'center']);
        expect(zonesOf(host)).toEqual(['center', 'left', 'bottom']);
        expect(overlay.element.dataset.compass).toBe('group');
        expect(host.classList.contains('kx-compass-host')).toBe(true);
        const left = overlay.zoneElement('left');

        overlay.show(host, ['left', 'right']);
        expect(zonesOf(host)).toEqual(['left', 'right']);
        // Kept zones are the same elements (no dragenter/leave churn).
        expect(overlay.zoneElement('left')).toBe(left);

        overlay.remove();
        expect(host.querySelector('.kx-compass')).toBeNull();
        expect(host.classList.contains('kx-compass-host')).toBe(false);
    });

    test('marks the hovered zone with data-hover', () => {
        const host = mountHost();
        const overlay = new CompassOverlay('root');
        overlay.show(host, ['left', 'right']);

        overlay.setHover('left');
        expect(overlay.zoneElement('left')!.hasAttribute('data-hover')).toBe(true);
        expect(overlay.element.dataset.hover).toBe('left');

        overlay.setHover('right');
        expect(overlay.zoneElement('left')!.hasAttribute('data-hover')).toBe(false);
        expect(overlay.zoneElement('right')!.hasAttribute('data-hover')).toBe(true);

        // A zone that isn't offered can't be hovered.
        overlay.setHover('center');
        expect(overlay.hover).toBeNull();
        expect(overlay.element.dataset.hover).toBeUndefined();
    });

    test('hit-tests the rendered zone boxes', () => {
        const host = mountHost();
        const overlay = new CompassOverlay('group');
        overlay.show(host, ['left', 'center']);

        const left = zoneCentre('group', 'left', HOST);
        expect(overlay.hitTest(left.clientX, left.clientY)).toBe('left');
        // Not offered, so not hit even though the point is where it would be.
        const right = zoneCentre('group', 'right', HOST);
        expect(overlay.hitTest(right.clientX, right.clientY)).toBeNull();
    });
});

describe('Droptarget (HTML5) with the compass', () => {
    function dragOver(element: HTMLElement, point: { clientX: number; clientY: number }) {
        fireEvent(element, createOffsetDragOverEvent(point));
    }

    test.each(ALL)('drops on the %s zone under the pointer', (position) => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        const drops: Position[] = [];
        target.onDrop((e) => drops.push(e.position));

        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', position, HOST));

        expect(zonesOf(element)).toEqual([
            'center',
            'left',
            'right',
            'top',
            'bottom',
        ]);
        expect(target.state).toBe(position);
        expect(
            element
                .querySelector(`[data-compass-zone='${position}']`)!
                .hasAttribute('data-hover')
        ).toBe(true);
        // The region preview shows where it lands.
        expect(element.querySelector('.kx-drop-target-selection')).not.toBeNull();

        fireEvent.drop(element);
        expect(drops).toEqual([position]);
        expect(element.querySelector('.kx-compass')).toBeNull();
        target.dispose();
    });

    test('off every zone: compass shown, nothing hovered, no drop', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        const drops: Position[] = [];
        target.onDrop((e) => drops.push(e.position));

        fireEvent.dragEnter(element);
        // Near the left edge: the region overlay would say 'left'.
        dragOver(element, { clientX: HOST.left + 5, clientY: HOST.top + 150 });

        expect(zonesOf(element)).toHaveLength(5);
        expect(target.state).toBeUndefined();
        expect(element.querySelector('[data-hover]')).toBeNull();
        expect(element.querySelector('.kx-drop-target-dropzone')).toBeNull();

        fireEvent.drop(element);
        expect(drops).toEqual([]);
        target.dispose();
    });

    test('moving off a zone clears the hover and the preview', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', 'top', HOST));
        expect(target.state).toBe('top');

        dragOver(element, { clientX: HOST.left + 5, clientY: HOST.top + 5 });
        expect(target.state).toBeUndefined();
        expect(element.querySelector('[data-hover]')).toBeNull();
        expect(element.querySelector('.kx-drop-target-dropzone')).toBeNull();
        target.dispose();
    });

    test('onWillShowOverlay fires for the hovered zone and can veto it', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        const seen: Position[] = [];
        target.onWillShowOverlay((e) => {
            seen.push(e.position);
            if (e.position === 'center') {
                e.preventDefault();
            }
        });
        const drops: Position[] = [];
        target.onDrop((e) => drops.push(e.position));

        fireEvent.dragEnter(element);
        // No zone under the pointer: nothing asked.
        dragOver(element, { clientX: HOST.left + 5, clientY: HOST.top + 5 });
        expect(seen).toEqual([]);

        dragOver(element, zoneCentre('group', 'center', HOST));
        expect(seen).toEqual(['center']);
        expect(target.state).toBeUndefined();
        expect(element.querySelector('[data-hover]')).toBeNull();
        // The compass stays up: other zones may still be fine.
        expect(zonesOf(element)).toHaveLength(5);

        dragOver(element, zoneCentre('group', 'right', HOST));
        expect(seen).toEqual(['center', 'right']);
        expect(target.state).toBe('right');

        dragOver(element, zoneCentre('group', 'center', HOST));
        fireEvent.drop(element);
        expect(drops).toEqual([]);
        target.dispose();
    });

    test('canDisplayOverlay refusing the hovered zone means no hover and no drop', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: (_e, position) => position !== 'left',
            compass: compassOptions(),
        });
        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', 'left', HOST));
        expect(target.state).toBeUndefined();
        target.dispose();
    });

    test('zones refused by the compass rules are not rendered and cannot be hit', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({
                allows: (position) => position === 'center',
            }),
        });
        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', 'left', HOST));
        expect(zonesOf(element)).toEqual(['center']);
        expect(target.state).toBeUndefined();
        target.dispose();
    });

    test('no allowed zone: no compass at all', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({ allows: () => false }),
        });
        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', 'center', HOST));
        expect(element.querySelector('.kx-compass')).toBeNull();
        target.dispose();
    });

    test('an event another target claimed shows the compass un-hovered', () => {
        const outer = mountHost();
        const inner = document.createElement('div');
        outer.appendChild(inner);
        stubLayout(
            new Map([
                [outer, HOST],
                [inner, HOST],
            ])
        );
        // The outer target sees the event first (capture) and claims it.
        const root = new Droptarget(outer, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({ kind: 'root' }),
        });
        const group = new Droptarget(inner, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });

        fireEvent.dragEnter(inner);
        fireEvent(inner, createOffsetDragOverEvent(zoneCentre('root', 'left', HOST)));
        expect(root.state).toBe('left');
        expect(group.state).toBeUndefined();
        expect(zonesOf(inner)).toHaveLength(5);
        expect(inner.querySelector('[data-hover]')).toBeNull();

        // Off the root's targets the group's compass takes the event.
        fireEvent(inner, createOffsetDragOverEvent(zoneCentre('group', 'top', HOST)));
        expect(root.state).toBeUndefined();
        expect(group.state).toBe('top');
        // The root's targets stay up meanwhile.
        expect(zonesOf(outer)).toEqual(['center', 'left', 'right', 'top', 'bottom']);

        root.dispose();
        group.dispose();
    });

    test('dragleave removes the compass', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        fireEvent.dragEnter(element);
        dragOver(element, zoneCentre('group', 'top', HOST));
        fireEvent.dragLeave(element);
        expect(element.querySelector('.kx-compass')).toBeNull();
        expect(target.state).toBeUndefined();
        target.dispose();
    });

    test('a drop handled by a nested target still removes the outer compass', () => {
        const outer = mountHost();
        const inner = document.createElement('div');
        outer.appendChild(inner);
        const root = new Droptarget(outer, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({ kind: 'root' }),
        });
        inner.addEventListener('drop', (e) => e.stopPropagation());
        fireEvent.dragEnter(inner);
        fireEvent(inner, createOffsetDragOverEvent({ clientX: 0, clientY: 0 }));
        expect(outer.querySelector('.kx-compass')).not.toBeNull();
        fireEvent.drop(inner);
        expect(outer.querySelector('.kx-compass')).toBeNull();
        root.dispose();
    });

    test('disabled (enabled() false) keeps the inherited region overlay', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({ enabled: () => false }),
        });
        fireEvent.dragEnter(element);
        dragOver(element, { clientX: 5, clientY: 150 });
        expect(element.querySelector('.kx-compass')).toBeNull();
        expect(target.state).toBe('left');
        target.dispose();
    });

    test('showCompass / clearOverlay render it without a drag', () => {
        const element = mountHost();
        const target = new Droptarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        target.showCompass(['left', 'center'], 'left');
        target.showOverlay('left');
        expect(zonesOf(element)).toEqual(['center', 'left']);
        expect(target.compass?.hover).toBe('left');
        target.clearOverlay();
        expect(element.querySelector('.kx-compass')).toBeNull();
        expect(element.querySelector('.kx-drop-target-dropzone')).toBeNull();
        target.dispose();
    });
});

describe('PointerDropTarget with the compass', () => {
    function move(clientX: number, clientY: number): PointerDragEvent {
        return {
            clientX,
            clientY,
            pointerEvent: new PointerEvent('pointermove', {
                clientX,
                clientY,
                pointerId: 1,
                pointerType: 'touch',
            }),
        };
    }

    test.each(ALL)('drops on the %s zone under the pointer', (position) => {
        const element = mountHost();
        const target = new PointerDropTarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        const drops: Position[] = [];
        target.onDrop((e) => drops.push(e.position));

        const { clientX, clientY } = zoneCentre('group', position, HOST);
        (target as any)._onDragOver(move(clientX, clientY));
        expect(target.state).toBe(position);
        expect(target.compass?.hover).toBe(position);

        (target as any)._onDropEvent(move(clientX, clientY));
        expect(drops).toEqual([position]);
        expect(element.querySelector('.kx-compass')).toBeNull();
        target.dispose();
    });

    test('a vetoed zone is not hovered and does not drop', () => {
        const element = mountHost();
        const target = new PointerDropTarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions(),
        });
        target.onWillShowOverlay((e) => e.preventDefault());
        const drops: Position[] = [];
        target.onDrop((e) => drops.push(e.position));

        const { clientX, clientY } = zoneCentre('group', 'bottom', HOST);
        (target as any)._onDragOver(move(clientX, clientY));
        expect(target.state).toBeUndefined();
        (target as any)._onDropEvent(move(clientX, clientY));
        expect(drops).toEqual([]);
        target.dispose();
    });

    test('refused zones are not rendered', () => {
        const element = mountHost();
        const target = new PointerDropTarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({
                allows: (position) => position !== 'center',
            }),
        });
        const { clientX, clientY } = zoneCentre('group', 'center', HOST);
        (target as any)._onDragOver(move(clientX, clientY));
        expect(zonesOf(element)).toEqual(['left', 'right', 'top', 'bottom']);
        expect(target.state).toBeUndefined();
        target.dispose();
    });

    test('the root compass stays up while the pointer is over a nested target', () => {
        const element = mountHost();
        const target = new PointerDropTarget(element, {
            acceptedTargetZones: ALL,
            canDisplayOverlay: () => true,
            compass: compassOptions({
                kind: 'root',
                allows: (position) => position !== 'center',
            }),
        });
        const controller = PointerDragController.getInstance();
        const fire = (e: PointerDragEvent) =>
            (controller as any)._onDragMove.fire(e);

        // A move over a group inside the layout (the root isn't the target).
        fire(move(HOST.left + 200, HOST.top + 150));
        expect(zonesOf(element)).toEqual(['left', 'right', 'top', 'bottom']);
        expect(target.state).toBeUndefined();

        // Outside the layout.
        fire(move(HOST.left - 50, HOST.top));
        expect(element.querySelector('.kx-compass')).toBeNull();

        // The drag ending takes it down.
        fire(move(HOST.left + 200, HOST.top + 150));
        expect(element.querySelector('.kx-compass')).not.toBeNull();
        (controller as any)._onDragEnd.fire(move(0, 0));
        expect(element.querySelector('.kx-compass')).toBeNull();
        target.dispose();
    });
});
