import { fireEvent } from '@testing-library/dom';
import { ContentContainer } from '../../../../dock/components/panel/content';
import type {
    GroupPanelPartInitParameters,
    IContentRenderer,
} from '../../../../dock/types';
import { CompositeDisposable } from '../../../../lifecycle';
import type { PanelUpdateEvent } from '../../../../panel/types';
import type { IDockPanel } from '../../../../dock/dockPanel';
import type { IDockPanelModel } from '../../../../dock/dockPanelModel';
import type { DockComponent } from '../../../../dock/dockComponent';
import { fromPartial } from '@total-typescript/shoehorn';
import type { DockGroupPanelModel } from '../../../../dock/dockGroupPanelModel';
import { OverlayRenderContainer } from '../../../../overlay/overlayRenderContainer';

class TestContentRenderer
    extends CompositeDisposable
    implements IContentRenderer
{
    readonly element: HTMLElement;

    constructor(public id: string) {
        super();
        this.element = document.createElement('div');
        this.element.id = id;
    }

    init(parameters: GroupPanelPartInitParameters): void {
        //
    }

    layout(width: number, height: number): void {
        //
    }
    update(event: PanelUpdateEvent): void {
        //
    }

    toJSON(): object {
        return {};
    }

    focus(): void {
        //
    }

    onShow?(): void;
    onHide?(): void;
}

describe('contentContainer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    test('basic focus test', () => {
        let focus = 0;
        let blur = 0;

        const disposable = new CompositeDisposable();

        const overlayRenderContainer = new OverlayRenderContainer(
            document.createElement('div'),
            fromPartial<DockComponent>({})
        );

        const cut = new ContentContainer(
            fromPartial<DockComponent>({
                renderer: 'onlyWhenVisible',
                overlayRenderContainer,
            }),
            fromPartial<DockGroupPanelModel>({
                renderContainer: overlayRenderContainer,
            })
        );

        disposable.addDisposables(
            cut.onDidFocus(() => {
                focus++;
            }),
            cut.onDidBlur(() => {
                blur++;
            })
        );

        const contentRenderer = new TestContentRenderer('id-1');

        const panel = fromPartial<IDockPanel>({
            view: {
                content: contentRenderer,
            },
            api: { renderer: 'onlyWhenVisible' },
        });

        cut.openPanel(panel as IDockPanel);

        expect(focus).toBe(0);
        expect(blur).toBe(0);

        // container has focus within
        fireEvent.focus(contentRenderer.element);
        expect(focus).toBe(1);
        expect(blur).toBe(0);

        // container looses focus
        fireEvent.blur(contentRenderer.element);
        vi.runAllTimers();
        expect(focus).toBe(1);
        expect(blur).toBe(1);

        const contentRenderer2 = new TestContentRenderer('id-2');

        const panel2 = {
            view: {
                content: contentRenderer2,
            } as Partial<IDockPanelModel>,
            api: { renderer: 'onlyWhenVisible' },
        } as Partial<IDockPanel>;

        cut.openPanel(panel2 as IDockPanel);
        // expect(focus).toBe(2);
        // expect(blur).toBe(1);

        // new panel recieves focus
        fireEvent.focus(contentRenderer2.element);
        expect(focus).toBe(2);
        expect(blur).toBe(1);

        // new panel looses focus
        fireEvent.blur(contentRenderer2.element);
        vi.runAllTimers();
        expect(focus).toBe(2);
        expect(blur).toBe(2);

        disposable.dispose();
    });

    test('that onShow and onHide are called when switching panels with onlyWhenVisible renderer', () => {
        const overlayRenderContainer = fromPartial<OverlayRenderContainer>({
            detatch: vi.fn(),
        });

        const cut = new ContentContainer(
            fromPartial<DockComponent>({
                overlayRenderContainer,
            }),
            fromPartial<DockGroupPanelModel>({
                renderContainer: overlayRenderContainer,
            })
        );

        const renderer1 = new TestContentRenderer('panel_1');
        renderer1.onShow = vi.fn();
        renderer1.onHide = vi.fn();

        const renderer2 = new TestContentRenderer('panel_2');
        renderer2.onShow = vi.fn();
        renderer2.onHide = vi.fn();

        const panel1 = fromPartial<IDockPanel>({
            api: { renderer: 'onlyWhenVisible' },
            view: { content: renderer1 },
        });

        const panel2 = fromPartial<IDockPanel>({
            api: { renderer: 'onlyWhenVisible' },
            view: { content: renderer2 },
        });

        cut.openPanel(panel1);

        expect(renderer1.onShow).toHaveBeenCalledTimes(1);
        expect(renderer1.onHide).toHaveBeenCalledTimes(0);

        cut.openPanel(panel2);

        expect(renderer1.onHide).toHaveBeenCalledTimes(1);
        expect(renderer2.onShow).toHaveBeenCalledTimes(1);

        cut.closePanel();

        expect(renderer2.onHide).toHaveBeenCalledTimes(1);
    });

    test('that onShow and onHide are not called for panels without the hooks', () => {
        const overlayRenderContainer = fromPartial<OverlayRenderContainer>({
            detatch: vi.fn(),
        });

        const cut = new ContentContainer(
            fromPartial<DockComponent>({
                overlayRenderContainer,
            }),
            fromPartial<DockGroupPanelModel>({
                renderContainer: overlayRenderContainer,
            })
        );

        const panel1 = fromPartial<IDockPanel>({
            api: { renderer: 'onlyWhenVisible' },
            view: { content: new TestContentRenderer('panel_1') },
        });

        const panel2 = fromPartial<IDockPanel>({
            api: { renderer: 'onlyWhenVisible' },
            view: { content: new TestContentRenderer('panel_2') },
        });

        expect(() => {
            cut.openPanel(panel1);
            cut.openPanel(panel2);
            cut.closePanel();
        }).not.toThrow();
    });

    test("that panels renderered as 'onlyWhenVisible' are removed when closed", () => {
        const overlayRenderContainer = fromPartial<OverlayRenderContainer>({
            detatch: vi.fn(),
        });

        const cut = new ContentContainer(
            fromPartial<DockComponent>({
                overlayRenderContainer,
            }),
            fromPartial<DockGroupPanelModel>({
                renderContainer: overlayRenderContainer,
            })
        );

        const panel1 = fromPartial<IDockPanel>({
            api: {
                renderer: 'onlyWhenVisible',
            },
            view: { content: new TestContentRenderer('panel_1') },
        });

        const panel2 = fromPartial<IDockPanel>({
            api: {
                renderer: 'onlyWhenVisible',
            },
            view: { content: new TestContentRenderer('panel_2') },
        });

        cut.openPanel(panel1);

        expect(panel1.view.content.element.parentElement).toBe(cut.element);
        expect(cut.element.childNodes).toHaveLength(1);

        cut.openPanel(panel2);

        expect(panel1.view.content.element.parentElement).toBeNull();
        expect(panel2.view.content.element.parentElement).toBe(cut.element);
        expect(cut.element.childNodes).toHaveLength(1);
    });
});
