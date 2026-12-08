import { fireEvent } from '@testing-library/dom';
import { PointerDragSource } from '../../../dnd/pointer/pointerDragSource';
import { PointerDragController } from '../../../dnd/pointer/pointerDragController';
import type { IDisposable } from '../../../lifecycle';

describe('PointerDragSource', () => {
    afterEach(() => {
        // Defensive: ensure no drag leaks across tests via the singleton.
        PointerDragController.getInstance().cancel();
        vi.useRealTimers();
    });

    function pointerEventInit(
        overrides: Partial<PointerEventInit> = {}
    ): PointerEventInit {
        return {
            pointerId: 1,
            pointerType: 'touch',
            clientX: 0,
            clientY: 0,
            bubbles: true,
            cancelable: true,
            ...overrides,
        };
    }

    test('a touch pointerdown promoted to drag after the long-press initiation', () => {
        vi.useFakeTimers();
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const onDragStart = vi.fn();

        const source = new PointerDragSource(element, {
            getData,
            onDragStart,
        });

        fireEvent.pointerDown(element, pointerEventInit());
        // Hold past the 250ms initiation delay so the drag is armed.
        vi.advanceTimersByTime(300);
        // Movement past the threshold (5px) now starts the drag.
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 10 }));
        expect(onDragStart).toHaveBeenCalledTimes(1);
        expect(getData).toHaveBeenCalledTimes(1);

        source.dispose();
    });

    test('a pre-arm flick past pressTolerance begins the drag (any direction)', () => {
        vi.useFakeTimers();
        const element = document.createElement('div');
        document.body.appendChild(element);

        const onDragStart = vi.fn();
        const source = new PointerDragSource(element, {
            getData: () => ({ dispose: vi.fn() }),
            onDragStart,
        });

        fireEvent.pointerDown(element, pointerEventInit());
        // Flick past pressTolerance (default 8px) within the initiation
        // delay — drag intent in any direction arms the drag now.
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 20 }));
        expect(onDragStart).toHaveBeenCalledTimes(1);

        source.dispose();
    });

    test('a pre-arm flick downward also begins the drag (no axis bias)', () => {
        vi.useFakeTimers();
        const element = document.createElement('div');
        document.body.appendChild(element);

        const onDragStart = vi.fn();
        const source = new PointerDragSource(element, {
            getData: () => ({ dispose: vi.fn() }),
            onDragStart,
        });

        fireEvent.pointerDown(element, pointerEventInit());
        fireEvent.pointerMove(window, pointerEventInit({ clientY: 20 }));
        expect(onDragStart).toHaveBeenCalledTimes(1);

        source.dispose();
    });

    test('jitter under pressTolerance during the initiation delay does not arm the drag', () => {
        vi.useFakeTimers();
        const element = document.createElement('div');
        document.body.appendChild(element);

        const onDragStart = vi.fn();
        const source = new PointerDragSource(element, {
            getData: () => ({ dispose: vi.fn() }),
            onDragStart,
        });

        fireEvent.pointerDown(element, pointerEventInit());
        // 4px finger jitter — under pressTolerance, drag does not arm yet.
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 4 }));
        expect(onDragStart).not.toHaveBeenCalled();
        // After the initiation delay fires, subsequent motion past
        // `threshold` (5px) starts the drag.
        vi.advanceTimersByTime(300);
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 10 }));
        expect(onDragStart).toHaveBeenCalledTimes(1);

        source.dispose();
    });

    test('cancelPending() dismisses an in-flight press (used by long-press context menu)', () => {
        vi.useFakeTimers();
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const onDragStart = vi.fn();

        const source = new PointerDragSource(element, {
            getData,
            onDragStart,
        });

        fireEvent.pointerDown(element, pointerEventInit());
        vi.advanceTimersByTime(300);
        source.cancelPending();
        // After cancellation, even a qualifying move must not start a drag.
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 50 }));

        expect(onDragStart).not.toHaveBeenCalled();

        source.dispose();
    });

    test('a mouse pointerdown is ignored by default (touchOnly)', () => {
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const onDragStart = vi.fn();

        const source = new PointerDragSource(element, {
            getData,
            onDragStart,
        });

        fireEvent.pointerDown(
            element,
            pointerEventInit({ pointerType: 'mouse' })
        );
        fireEvent.pointerMove(
            window,
            pointerEventInit({ pointerType: 'mouse', clientX: 50 })
        );

        expect(onDragStart).not.toHaveBeenCalled();
        expect(getData).not.toHaveBeenCalled();

        source.dispose();
    });

    test('touchOnly: false also handles mouse with no initiation delay', () => {
        const element = document.createElement('div');
        document.body.appendChild(element);

        const onDragStart = vi.fn();
        const source = new PointerDragSource(element, {
            getData: () => ({ dispose: vi.fn() }),
            onDragStart,
            touchOnly: false,
        });

        fireEvent.pointerDown(
            element,
            pointerEventInit({ pointerType: 'mouse' })
        );
        // Mouse arms immediately — no need to advance timers.
        fireEvent.pointerMove(
            window,
            pointerEventInit({ pointerType: 'mouse', clientX: 10 })
        );

        expect(onDragStart).toHaveBeenCalledTimes(1);

        source.dispose();
    });

    test('a pointerup before threshold cancels the pending gesture', () => {
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const source = new PointerDragSource(element, { getData });

        fireEvent.pointerDown(element, pointerEventInit());
        fireEvent.pointerUp(window, pointerEventInit());
        expect(getData).not.toHaveBeenCalled();

        // After cancellation, subsequent moves must not promote.
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 100 }));
        expect(getData).not.toHaveBeenCalled();

        source.dispose();
    });

    test('disabled source ignores pointerdown', () => {
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const source = new PointerDragSource(element, { getData });
        source.setDisabled(true);

        fireEvent.pointerDown(element, pointerEventInit());
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 10 }));

        expect(getData).not.toHaveBeenCalled();

        source.dispose();
    });

    test('isCancelled callback can suppress the drag at pointerdown time', () => {
        const element = document.createElement('div');
        document.body.appendChild(element);

        const getData = vi.fn<() => IDisposable>(() => ({
            dispose: vi.fn(),
        }));
        const isCancelled = vi.fn(() => true);
        const source = new PointerDragSource(element, { getData, isCancelled });

        fireEvent.pointerDown(element, pointerEventInit());
        fireEvent.pointerMove(window, pointerEventInit({ clientX: 10 }));

        expect(isCancelled).toHaveBeenCalled();
        expect(getData).not.toHaveBeenCalled();

        source.dispose();
    });
});
