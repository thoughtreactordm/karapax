import { findNeighbour } from '../../dock/commandGeometry';
import type { CommandRect } from '../../dock/commandGeometry';

/**
 * W1-20: the spatial neighbour search behind keyboard commands, on
 * irregular layouts given as plain rectangles.
 */

function rect(left: number, top: number, width: number, height: number): CommandRect {
    return { left, top, right: left + width, bottom: top + height };
}

function search(
    layout: Record<string, CommandRect>,
    from: string,
    direction: 'left' | 'right' | 'up' | 'down'
): string | undefined {
    const candidates = Object.entries(layout)
        .filter(([id]) => id !== from)
        .map(([id, r]) => ({ item: id, rect: r }));
    return findNeighbour(layout[from], candidates, direction);
}

describe('findNeighbour', () => {
    test('a simple row and column', () => {
        // a | b
        // --+--
        // c | d
        const layout = {
            a: rect(0, 0, 500, 400),
            b: rect(500, 0, 500, 400),
            c: rect(0, 400, 500, 400),
            d: rect(500, 400, 500, 400),
        };
        expect(search(layout, 'a', 'right')).toBe('b');
        expect(search(layout, 'a', 'down')).toBe('c');
        expect(search(layout, 'd', 'left')).toBe('c');
        expect(search(layout, 'd', 'up')).toBe('b');
        expect(search(layout, 'a', 'left')).toBeUndefined();
        expect(search(layout, 'a', 'up')).toBeUndefined();
        expect(search(layout, 'd', 'right')).toBeUndefined();
        expect(search(layout, 'd', 'down')).toBeUndefined();
    });

    test('uneven nested splits pick the most overlap', () => {
        // a (tall, left) | b (top 0-200)
        //                | c (200-700)
        //                | d (700-800)
        const layout = {
            a: rect(0, 0, 300, 800),
            b: rect(300, 0, 700, 200),
            c: rect(300, 200, 700, 500),
            d: rect(300, 700, 700, 100),
        };
        expect(search(layout, 'a', 'right')).toBe('c');
        expect(search(layout, 'b', 'left')).toBe('a');
        expect(search(layout, 'd', 'left')).toBe('a');
        expect(search(layout, 'c', 'up')).toBe('b');
        expect(search(layout, 'c', 'down')).toBe('d');
        expect(search(layout, 'b', 'down')).toBe('c');
    });

    test('more overlap wins; equal overlap goes to the nearest centre', () => {
        // a spans the full width on top; b and c split the bottom 400/600.
        const layout = {
            a: rect(0, 0, 1000, 300),
            b: rect(0, 300, 400, 500),
            c: rect(400, 300, 600, 500),
        };
        expect(search(layout, 'a', 'down')).toBe('c');

        // b and c overlap a by 300 each; c's centre (750) is nearer a's
        // centre (500) than b's (150). d sits further down.
        const tie = {
            a: rect(0, 0, 1000, 300),
            b: rect(0, 300, 300, 500),
            d: rect(300, 400, 300, 400),
            c: rect(600, 300, 300, 500),
        };
        expect(search(tie, 'a', 'down')).toBe('c');
    });

    test('a nearer neighbour wins over a further one', () => {
        // a | b | c in a row
        const layout = {
            a: rect(0, 0, 300, 600),
            b: rect(300, 0, 300, 600),
            c: rect(600, 0, 400, 600),
        };
        expect(search(layout, 'a', 'right')).toBe('b');
        expect(search(layout, 'c', 'left')).toBe('b');
    });

    test('an overlapping candidate beats a nearer one off to the side', () => {
        // a is short; e is directly right of a; f is right of a's column
        // below it, not overlapping a vertically.
        const layout = {
            a: rect(0, 0, 300, 200),
            g: rect(0, 200, 300, 600),
            e: rect(400, 0, 600, 200),
            f: rect(300, 200, 700, 600),
        };
        expect(search(layout, 'a', 'right')).toBe('e');
    });

    test('edge rails are found like grid groups', () => {
        // left rail (full height) | top rail over the grid | right rail
        //                         | grid: x | y           |
        //                         | bottom rail           |
        const layout = {
            left: rect(0, 0, 200, 800),
            top: rect(200, 0, 600, 100),
            x: rect(200, 100, 300, 600),
            y: rect(500, 100, 300, 600),
            bottom: rect(200, 700, 600, 100),
            right: rect(800, 0, 200, 800),
        };
        expect(search(layout, 'x', 'left')).toBe('left');
        expect(search(layout, 'y', 'right')).toBe('right');
        expect(search(layout, 'x', 'up')).toBe('top');
        expect(search(layout, 'y', 'down')).toBe('bottom');
        // From the full-height left rail, the grid group with the most
        // vertical overlap wins over the top and bottom rails.
        expect(search(layout, 'left', 'right')).toBe('x');
        expect(search(layout, 'right', 'left')).toBe('y');
        expect(search(layout, 'top', 'left')).toBe('left');
        expect(search(layout, 'top', 'down')).toBe('x');
    });

    test('a collapsed rail strip is still a target', () => {
        const layout = {
            rail: rect(0, 0, 1, 800),
            a: rect(1, 0, 999, 800),
        };
        expect(search(layout, 'a', 'left')).toBe('rail');
        expect(search(layout, 'rail', 'right')).toBe('a');
    });
});
