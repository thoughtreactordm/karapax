import type {
    IDisposable} from '../../../lifecycle';
import {
    CompositeDisposable,
    Disposable,
    MutableDisposable,
} from '../../../lifecycle';
import type { Event } from '../../../events';
import { Emitter } from '../../../events';
import { trackFocus } from '../../../dom';
import type { IDockPanel } from '../../dockPanel';
import type { DockComponent } from '../../dockComponent';
import type { IDropTarget, Position } from '../../../dnd/droptarget';
import { Droptarget } from '../../../dnd/droptarget';
import { pointerBackend } from '../../../dnd/backend';
import type { DockGroupPanelModel } from '../../dockGroupPanelModel';
import { getPanelData } from '../../../dnd/dataTransfer';

let _contentId = 0;
/** Stable DOM id so each tab's `aria-controls` can reference its tabpanel. */
const nextContentId = (): string => `kx-tabpanel-${_contentId++}`;

export interface IContentContainer extends IDisposable {
    // `Droptarget` here (not `IDropTarget`) because overlayRenderContainer
    // forwards HTML5 drag events through `dropTarget.dnd` (the inner
    // DragAndDropObserver), which has no pointer-backend equivalent.
    readonly dropTarget: Droptarget;
    readonly pointerDropTarget: IDropTarget;
    onDidFocus: Event<void>;
    onDidBlur: Event<void>;
    element: HTMLElement;
    layout(width: number, height: number): void;
    openPanel: (panel: IDockPanel) => void;
    closePanel: () => void;
    show(): void;
    hide(): void;
    renderPanel(panel: IDockPanel, options: { asActive: boolean }): void;
    refreshFocusState(): void;
    setLabelledBy(tabElementId: string | undefined): void;
}

export class ContentContainer
    extends CompositeDisposable
    implements IContentContainer
{
    private readonly _element: HTMLElement;
    private panel: IDockPanel | undefined;
    private readonly disposable = new MutableDisposable();
    private focusTracker: { refreshState?(): void } | undefined;

    private readonly _onDidFocus = new Emitter<void>();
    readonly onDidFocus: Event<void> = this._onDidFocus.event;

    private readonly _onDidBlur = new Emitter<void>();
    readonly onDidBlur: Event<void> = this._onDidBlur.event;

    get element(): HTMLElement {
        return this._element;
    }

    readonly dropTarget: Droptarget;
    readonly pointerDropTarget: IDropTarget;

    constructor(
        private readonly accessor: DockComponent,
        private readonly group: DockGroupPanelModel
    ) {
        super();
        this._element = document.createElement('div');
        this._element.className = 'kx-content-container';
        this._element.tabIndex = -1;
        // WAI-ARIA Tabs pattern: the single content area per group is the
        // tabpanel; `aria-labelledby` is pointed at the active tab in
        // `setLabelledBy` (driven from the group model on activation).
        this._element.id = nextContentId();
        this._element.setAttribute('role', 'tabpanel');

        this.addDisposables(this._onDidFocus, this._onDidBlur);

        // Resolve the override anchor dynamically: a group can be relocated
        // between roots (grid / floating / popout) after construction, and the
        // popout anchor in particular lives in another window — a value
        // captured here would mount overlays in the wrong window.
        const getOverrideTarget = () => group.dropTargetContainer?.model;

        const canDisplayOverlay = (
            event: DragEvent | PointerEvent,
            position: Position
        ): boolean => {
            // Zone and lock rules (no overlay where the drop is refused).
            if (
                this.accessor.canDropOnGroup?.(
                    this.group.owner,
                    position,
                    'content'
                ) === false
            ) {
                return false;
            }

            const data = getPanelData();

            if (!data && event.shiftKey) {
                return false;
            }

            if (data?.viewId === this.accessor.id) {
                return true;
            }

            return this.group.canDisplayOverlay(event, position, 'content');
        };

        // Drop compass (W1-22): refused zones (locks, zone rules) aren't
        // rendered, so they are vetted here without the host's say on
        // external drags, which comes per hovered zone.
        const compass = {
            kind: 'group' as const,
            enabled: () => this.accessor.options.dropOverlay === 'compass',
            allows: (position: Position) =>
                this.accessor.canDropOnGroup?.(
                    this.group.owner,
                    position,
                    'content'
                ) !== false,
        };

        // `dropTarget` stays the concrete `Droptarget` (not via the backend
        // factory) because overlayRenderContainer forwards HTML5 drag events
        // through `dropTarget.dnd` — that field is not part of `IDropTarget`.
        this.dropTarget = new Droptarget(this.element, {
            getOverlayOutline: () => {
                return accessor.options.theme?.dndPanelOverlay === 'group'
                    ? this.element.parentElement
                    : null;
            },
            className: 'kx-drop-target-content',
            acceptedTargetZones: ['top', 'bottom', 'left', 'right', 'center'],
            canDisplayOverlay,
            getOverrideTarget,
            overlayModel: this.accessor.resolveDropOverlayModel?.('content'),
            compass,
        });

        this.pointerDropTarget = pointerBackend.createDropTarget(this.element, {
            acceptedTargetZones: ['top', 'bottom', 'left', 'right', 'center'],
            canDisplayOverlay,
            getOverlayOutline: () => {
                return accessor.options.theme?.dndPanelOverlay === 'group'
                    ? this.element.parentElement
                    : null;
            },
            className: 'kx-drop-target-content',
            getOverrideTarget,
            overlayModel: this.accessor.resolveDropOverlayModel?.('content'),
            compass,
        });

        this.addDisposables(
            this.dropTarget,
            this.pointerDropTarget,
            // Re-apply the app-supplied overlay model when options change.
            // `{}` resets to the built-in default (all fields optional).
            this.accessor.onDidOptionsChange?.(() => {
                const model =
                    this.accessor.resolveDropOverlayModel?.('content') ?? {};
                this.dropTarget.setOverlayModel(model);
                this.pointerDropTarget.setOverlayModel(model);
            }) ?? Disposable.NONE
        );
    }

    show(): void {
        this.element.style.display = '';
    }

    hide(): void {
        this.element.style.display = 'none';
    }

    setLabelledBy(tabElementId: string | undefined): void {
        if (tabElementId) {
            this._element.setAttribute('aria-labelledby', tabElementId);
        } else {
            this._element.removeAttribute('aria-labelledby');
        }
    }

    renderPanel(
        panel: IDockPanel,
        options: { asActive: boolean } = { asActive: true }
    ): void {
        if (!options.asActive && panel !== this.panel) {
            // A panel that is not the one on show is only being (re)mounted
            // in the background: an inactive `renderer: 'always'` panel
            // joining its overlay, or a renderer change on an inactive panel.
            // The panel on show, and `this.panel`, must be left alone;
            // swapping them here detached the group's visible panel when a
            // layout with an inactive always-rendered panel was restored.
            this.renderInBackground(panel);
            return;
        }

        const doRender =
            options.asActive ||
            (this.panel && this.group.isPanelActive(this.panel));

        if (
            this.panel &&
            this.panel.view.content.element.parentElement === this._element
        ) {
            /**
             * If the currently attached panel is mounted directly to the content then remove it
             */
            this.panel.view.content.element.remove();
            this.panel.view.content.onHide?.();
        }

        this.panel = panel;

        let container: HTMLElement;

        switch (panel.api.renderer) {
            case 'onlyWhenVisible':
                this.group.renderContainer.detatch(panel);
                if (this.panel) {
                    if (doRender) {
                        this._element.appendChild(
                            this.panel.view.content.element
                        );
                        this.panel.view.content.onShow?.();
                    }
                }
                container = this._element;
                break;
            case 'always':
                if (
                    panel.view.content.element.parentElement === this._element
                ) {
                    panel.view.content.element.remove();
                }
                container = this.group.renderContainer.attach({
                    panel,
                    referenceContainer: this,
                });
                break;
            default:
                throw new Error(
                    `karapax: invalid renderer type '${panel.api.renderer}'`
                );
        }

        if (doRender) {
            const focusTracker = trackFocus(container);
            this.focusTracker = focusTracker;
            const disposable = new CompositeDisposable();

            disposable.addDisposables(
                focusTracker,
                focusTracker.onDidFocus(() => this._onDidFocus.fire()),
                focusTracker.onDidBlur(() => this._onDidBlur.fire())
            );

            this.disposable.value = disposable;
        }
    }

    private renderInBackground(panel: IDockPanel): void {
        switch (panel.api.renderer) {
            case 'onlyWhenVisible':
                this.group.renderContainer.detatch(panel);
                break;
            case 'always':
                this.group.renderContainer.attach({
                    panel,
                    referenceContainer: this,
                });
                break;
            default:
                throw new Error(
                    `karapax: invalid renderer type '${panel.api.renderer}'`
                );
        }
    }

    public openPanel(panel: IDockPanel): void {
        if (this.panel === panel) {
            return;
        }

        this.renderPanel(panel);
    }

    public layout(_width: number, _height: number): void {
        // noop
    }

    public closePanel(): void {
        if (this.panel) {
            if (this.panel.api.renderer === 'onlyWhenVisible') {
                this.panel.view.content.element.remove();
                this.panel.view.content.onHide?.();
            }
        }
        this.panel = undefined;
    }

    public override dispose(): void {
        this.disposable.dispose();
        super.dispose();
    }

    /**
     * Refresh the focus tracker state to handle cases where focus state
     * gets out of sync due to programmatic panel activation
     */
    public refreshFocusState(): void {
        if (this.focusTracker?.refreshState) {
            this.focusTracker.refreshState();
        }
    }
}
