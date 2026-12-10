import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as karapax from '../../src/index';
import type { ContractId, ContractSurface } from './checklist';
import { CONTRACT } from './checklist';
import { disposeDocks, leftRail, setupDock, twoColumns } from './harness';

/**
 * Meta-test for the Kleron contract suite (W1-25). Fails when:
 * - a `spec-architecture` section 5 item has no checklist row (or a row is
 *   not in section 5);
 * - a checklist row has no `contract('<id>', ...)` test;
 * - a `contract(...)` test names an id that is not in the checklist;
 * - a Karapax name in the checklist does not exist on the live API.
 */

/**
 * `spec-architecture` section 5, verbatim, with the 6.x names. The spec lives
 * in the (untracked) Kleron wiki, so it is copied here; when section 5
 * changes, change this list and the checklist together.
 */
const SPEC_SECTION_5: Record<ContractSurface, readonly string[]> = {
    core: [
        'panels', 'groups', 'activePanel', 'activeGroup', 'getPanel',
        'addPanel', 'removePanel', 'addGroup', 'addEdgeGroup',
        'removeEdgeGroup', 'getEdgeGroup', 'maximizeGroup',
        'exitMaximizedGroup', 'hasMaximizedGroup', 'moveToNext',
        'moveToPrevious', 'clear', 'toJSON', 'fromJSON', 'positionToDirection',
    ],
    'panel.api': [
        'id', 'title', 'renderer', 'setActive', 'setTitle', 'updateParameters',
        'moveTo', 'close', 'setRenderer', 'onDidTitleChange',
    ],
    'group.api': [
        'id', 'location', 'width', 'height', 'isActive', 'setConstraints',
        'expand',
    ],
    edgeApi: ['id', 'isCollapsed', 'expand', 'collapse'],
    events: [
        'onWillDragPanel', 'onWillDragGroup', 'onWillShowOverlay',
        'onUnhandledDragOverEvent', 'onDidDrop', 'onDidAddPanel',
        'onDidRemovePanel', 'onDidAddGroup', 'onDidRemoveGroup',
        'onDidActivePanelChange', 'onDidActiveGroupChange',
        'onDidMaximizedGroupChange', 'onDidLayoutChange',
    ],
};

const HERE = import.meta.dirname;

/** Every id passed to `contract('<id>', ...)` in this directory's specs. */
function usedIds(): Map<string, string[]> {
    const used = new Map<string, string[]>();
    const files = readdirSync(HERE).filter(
        (f) => f.endsWith('.contract.spec.ts') && f !== 'checklist.contract.spec.ts'
    );
    for (const file of files) {
        const source = readFileSync(join(HERE, file), 'utf8');
        for (const match of source.matchAll(/\bcontract\(\s*'([^']+)'/g)) {
            used.set(match[1], [...(used.get(match[1]) ?? []), file]);
        }
    }
    return used;
}

afterEach(() => {
    disposeDocks();
});

describe('contract checklist', () => {
    test('ids are unique', () => {
        const ids = CONTRACT.map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test('every section 5 item is mapped, and nothing else', () => {
        const mapped = CONTRACT.map((item) => `${item.surface}:${item.v6}`).sort();
        const spec = Object.entries(SPEC_SECTION_5)
            .flatMap(([surface, names]) => names.map((name) => `${surface}:${name}`))
            .sort();
        expect(mapped).toEqual(spec);
    });

    test('ids follow <surface>.<karapax name>', () => {
        for (const item of CONTRACT) {
            expect(item.id).toBe(`${item.surface}.${item.karapax}`);
        }
    });

    test('every checklist item has at least one contract test', () => {
        const used = usedIds();
        const unmapped = CONTRACT.map((item) => item.id).filter((id) => !used.has(id));
        expect(unmapped).toEqual([]);
    });

    test('every contract test names a checklist item', () => {
        const known = new Set<string>(CONTRACT.map((item) => item.id));
        const unknown = [...usedIds().keys()].filter((id) => !known.has(id));
        expect(unknown).toEqual([]);
        // Sanity: the scan found the suite.
        expect(usedIds().size).toBe(CONTRACT.length);
    });

    test('renames are explicit: only onUnhandledDragOverEvent changed name', () => {
        const renamed = CONTRACT.filter((item) => item.v6 !== item.karapax).map(
            (item) => `${item.v6} -> ${item.karapax}`
        );
        expect(renamed).toEqual(['onUnhandledDragOverEvent -> onUnhandledDragOver']);
    });

    test('every Karapax name exists on the live API', () => {
        const { api } = setupDock();
        const { a } = twoColumns(api);
        const rail = leftRail(api);

        const targets: Record<ContractSurface, object> = {
            core: api,
            'panel.api': a.api,
            'group.api': a.group.api,
            edgeApi: rail,
            events: api,
        };
        const missing: string[] = [];
        for (const item of CONTRACT) {
            if (item.id === ('core.positionToDirection' satisfies ContractId)) {
                if (typeof karapax.positionToDirection !== 'function') {
                    missing.push(item.id);
                }
                continue;
            }
            if (!(item.karapax in targets[item.surface])) {
                missing.push(item.id);
            }
        }
        expect(missing).toEqual([]);

        // Events are subscribable functions returning a disposable.
        for (const item of CONTRACT.filter((i) => i.surface === 'events')) {
            const event = (api as unknown as Record<string, unknown>)[item.karapax];
            expect(typeof event, item.karapax).toBe('function');
            const sub = (event as (listener: () => void) => { dispose(): void })(
                () => undefined
            );
            expect(typeof sub.dispose, item.karapax).toBe('function');
            sub.dispose();
        }
    });
});
