import { DockComponent } from '../../dock/dockComponent';
import type { IContentRenderer } from '../../dock/types';
import type { ILiveRegionService } from '../../dock/liveRegionService';
import type { AnnouncementEvent } from '../../dock/options';

class TestPanel implements IContentRenderer {
    element = document.createElement('div');
    init(): void {
        // noop
    }
    layout(): void {
        // noop
    }
    dispose(): void {
        // noop
    }
}

/**
 * LiveRegion (free) — screen-reader announcements of layout changes. Phase 1:
 * a visually-hidden polite status region, open/close announcements, the
 * `announce()` sink, and suppression of the bulk load/clear burst.
 */
describe('LiveRegion announcer', () => {
    let container: HTMLElement;
    let dock: DockComponent;

    beforeEach(() => {
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
        });
        dock.layout(800, 600);
    });

    afterEach(() => dock.dispose());

    const region = (): HTMLElement =>
        container.querySelector('.kx-live-region') as HTMLElement;

    const service = (): ILiveRegionService =>
        (
            dock as unknown as {
                _moduleRegistry: {
                    services: { liveRegionService: ILiveRegionService };
                };
            }
        )._moduleRegistry.services.liveRegionService;

    test('creates a visually-hidden polite status region', () => {
        const r = region();
        expect(r).toBeTruthy();
        expect(r.getAttribute('role')).toBe('status');
        expect(r.getAttribute('aria-live')).toBe('polite');
        // hidden but in the a11y tree — never display:none / visibility:hidden
        expect(r.style.display).not.toBe('none');
        expect(r.style.visibility).not.toBe('hidden');
    });

    test('announces panel open and close', () => {
        const p1 = dock.addPanel({
            id: 'p1',
            component: 'default',
            title: 'Orders',
        });
        expect(region().textContent).toBe('Orders opened');

        dock.removePanel(p1);
        expect(region().textContent).toBe('Orders closed');
    });

    test('falls back to the panel id when untitled', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        expect(region().textContent).toBe('p1 opened');
    });

    test('the announce() sink writes to the region', () => {
        service().announce('Docked left of Chart');
        expect(region().textContent).toBe('Docked left of Chart');
    });

    test('a bulk fromJSON load is silent (no per-panel announcements)', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        dock.addPanel({ id: 'p2', component: 'default' });
        const json = dock.toJSON();

        region().textContent = '';
        dock.fromJSON(json);
        expect(region().textContent).toBe('');
    });

    test('clear() is silent', () => {
        dock.addPanel({ id: 'p1', component: 'default' });
        region().textContent = '';
        dock.clear();
        expect(region().textContent).toBe('');
    });

    test('announcements: false disables the announcer', () => {
        dock.dispose();
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            announcements: false,
        });
        dock.layout(800, 600);

        dock.addPanel({ id: 'p1', component: 'default', title: 'Orders' });
        expect(region().textContent).toBe('');
    });

    test('updateOptions({ announcements: false }) disables it live', () => {
        dock.addPanel({ id: 'p1', component: 'default', title: 'Orders' });
        expect(region().textContent).toBe('Orders opened');

        dock.updateOptions({ announcements: false });
        region().textContent = '';
        dock.addPanel({ id: 'p2', component: 'default', title: 'Chart' });
        expect(region().textContent).toBe('');
    });

    test('getAnnouncement localises / overrides the default message', () => {
        dock.dispose();
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            getAnnouncement: ({ kind, panel }) =>
                kind === 'open'
                    ? `${panel.title} ouvert`
                    : `${panel.title} fermé`,
        });
        dock.layout(800, 600);

        const p1 = dock.addPanel({
            id: 'p1',
            component: 'default',
            title: 'Commandes',
        });
        expect(region().textContent).toBe('Commandes ouvert');

        dock.removePanel(p1);
        expect(region().textContent).toBe('Commandes fermé');
    });

    test('getAnnouncement returning null suppresses that announcement', () => {
        dock.dispose();
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            // suppress opens, keep the default for closes
            getAnnouncement: ({ kind }) => (kind === 'open' ? null : undefined),
        });
        dock.layout(800, 600);

        const p1 = dock.addPanel({
            id: 'p1',
            component: 'default',
            title: 'Orders',
        });
        expect(region().textContent).toBe(''); // open suppressed

        dock.removePanel(p1);
        expect(region().textContent).toBe('Orders closed'); // default kept
    });

    const assertiveRegion = (): HTMLElement =>
        container.querySelector('.kx-live-region-assertive') as HTMLElement;

    test('creates a separate assertive (alert) region', () => {
        const r = assertiveRegion();
        expect(r).toBeTruthy();
        expect(r.getAttribute('role')).toBe('alert');
        expect(r.getAttribute('aria-live')).toBe('assertive');
    });

    test('routes by politeness — assertive vs polite region', () => {
        service().announce('routine');
        expect(region().textContent).toBe('routine');
        expect(assertiveRegion().textContent).toBe('');

        service().announce('not allowed', 'assertive');
        expect(assertiveRegion().textContent).toBe('not allowed');
        expect(region().textContent).toBe('routine'); // polite untouched
    });

    test('announces maximize and restore (via the active panel)', () => {
        dock.addPanel({ id: 'p1', component: 'default', title: 'Orders' });
        const p2 = dock.addPanel({
            id: 'p2',
            component: 'default',
            title: 'Chart',
            position: { direction: 'right' },
        });

        p2.api.group.api.maximize();
        expect(region().textContent).toBe('Chart maximized');

        p2.api.group.api.exitMaximized();
        expect(region().textContent).toBe('Chart restored');
    });

    test('maximize announcement is localisable via getAnnouncement', () => {
        dock.dispose();
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            getAnnouncement: ({ kind, panel }) =>
                kind === 'maximize' ? `${panel.title} agrandi` : undefined,
        });
        dock.layout(800, 600);
        const p = dock.addPanel({
            id: 'p1',
            component: 'default',
            title: 'Vue',
        });

        p.api.group.api.maximize();
        expect(region().textContent).toBe('Vue agrandi');
    });

    test('the messages catalog localises announcement strings', () => {
        dock.dispose();
        container = document.createElement('div');
        dock = new DockComponent(container, {
            createComponent: () => new TestPanel(),
            messages: {
                panelOpened: (t) => `${t} ouvert`,
            },
        });
        dock.layout(800, 600);

        const p = dock.addPanel({
            id: 'p1',
            component: 'default',
            title: 'Vue',
        });
        expect(region().textContent).toBe('Vue ouvert');

    });

    test('a custom announcer receives events; the DOM regions stay empty', () => {
        const events: AnnouncementEvent[] = [];
        const c2 = document.createElement('div');
        const dv2 = new DockComponent(c2, {
            createComponent: () => new TestPanel(),
            announcer: (e) => events.push(e),
        });
        dv2.layout(800, 600);
        const svc = (
            dv2 as unknown as {
                _moduleRegistry: {
                    services: { liveRegionService: ILiveRegionService };
                };
            }
        )._moduleRegistry.services.liveRegionService;

        svc.announce('hi', 'assertive');

        expect(events).toEqual([{ message: 'hi', politeness: 'assertive' }]);
        expect(c2.querySelector('.kx-live-region')?.textContent).toBe('');
        expect(c2.querySelector('.kx-live-region-assertive')?.textContent).toBe(
            ''
        );
        dv2.dispose();
    });
});
