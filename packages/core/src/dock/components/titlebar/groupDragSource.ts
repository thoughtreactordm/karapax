import {
    LocalSelectionTransfer,
    PanelTransfer,
} from '../../../dnd/dataTransfer';
import type {
    DragSourceOptions,
    IDragGhostSpec,
    IDragSource} from '../../../dnd/backend';
import {
    html5Backend,
    pointerBackend,
} from '../../../dnd/backend';
import type { DockComponent } from '../../dockComponent';
import { Emitter } from '../../../events';
import { CompositeDisposable } from '../../../lifecycle';
import type { DockGroupPanel } from '../../dockGroupPanel';
import { toggleClass } from '../../../dom';
import { resolveDndCapabilities } from '../../dndCapabilities';

export interface GroupDragSourceOptions {
    readonly element: HTMLElement;
    readonly accessor: DockComponent;
    /** The group this handle drags. */
    readonly group: DockGroupPanel | (() => DockGroupPanel);
}

/**
 * The drag-source half of a group drag handle: html5 + pointer drag sources
 * that publish a group-level `PanelTransfer` and the "Multiple Panels (N)" ghost.
 */
export class GroupDragSource extends CompositeDisposable {
    private readonly _element: HTMLElement;
    private readonly accessor: DockComponent;
    private readonly groupAccessor: () => DockGroupPanel;
    private readonly html5DragSource: IDragSource;
    private readonly pointerDragSource: IDragSource;
    private readonly panelTransfer =
        LocalSelectionTransfer.getInstance<PanelTransfer>();

    private readonly _onDragStart = new Emitter<DragEvent | PointerEvent>();
    readonly onDragStart = this._onDragStart.event;

    private get group(): DockGroupPanel {
        return this.groupAccessor();
    }

    constructor(options: GroupDragSourceOptions) {
        super();

        this._element = options.element;
        this.accessor = options.accessor;
        const group = options.group;
        this.groupAccessor = typeof group === 'function' ? group : () => group;

        const caps = resolveDndCapabilities(this.accessor.options);

        this._element.draggable = caps.html5;
        toggleClass(this._element, 'kx-draggable', caps.html5 || caps.pointer);

        this.addDisposables(this._onDragStart);

        const buildMultiPanelsGhost = (): HTMLElement => {
            const ghostEl = document.createElement('div');
            const style = globalThis.getComputedStyle(this._element);
            const bgColor = style.getPropertyValue(
                '--kx-activegroup-visiblepanel-tab-background-color'
            );
            const color = style.getPropertyValue(
                '--kx-activegroup-visiblepanel-tab-color'
            );
            ghostEl.style.backgroundColor = bgColor;
            ghostEl.style.color = color;
            ghostEl.style.padding = '2px 8px';
            ghostEl.style.height = '24px';
            ghostEl.style.fontSize = '11px';
            ghostEl.style.lineHeight = '20px';
            ghostEl.style.borderRadius = '12px';
            ghostEl.style.whiteSpace = 'nowrap';
            ghostEl.style.boxSizing = 'border-box';
            // HTML5 setDragImage snapshots the element as appended to the
            // document; a default block-level div would stretch to the
            // body's width and render as a viewport-wide bar.
            ghostEl.style.display = 'inline-block';
            ghostEl.textContent = `Multiple Panels (${this.group.size})`;
            return ghostEl;
        };

        const buildGhostSpec = (): IDragGhostSpec => {
            // The custom-ghost resolution (createGroupDragGhostComponent) is
            // owned by the AdvancedDnD module; core keeps the default chip and
            // falls back to it when no custom ghost is produced (incl. when
            // the module is absent).
            const customGhost = this.accessor.buildGroupDragGhost?.(this.group);
            if (customGhost) {
                return customGhost;
            }
            return {
                element: buildMultiPanelsGhost(),
                offsetX: 30,
                offsetY: -10,
            };
        };

        const sharedDragOptions: DragSourceOptions = {
            getData: () => {
                this.panelTransfer.setData(
                    [new PanelTransfer(this.accessor.id, this.group.id, null)],
                    PanelTransfer.prototype
                );
                return {
                    dispose: () => {
                        this.panelTransfer.clearData(PanelTransfer.prototype);
                    },
                };
            },
            createGhost: buildGhostSpec,
            onDragStart: (event) => {
                this._onDragStart.fire(event);
            },
            getDragStateElements: () => [
                this.group.element,
                this.accessor.rootElement,
            ],
        };

        this.html5DragSource = html5Backend.createDragSource(this._element, {
            ...sharedDragOptions,
            disabled: !caps.html5,
            isCancelled: (event) => {
                if (
                    this.group.api.location.type === 'edge' &&
                    this.group.size === 0
                ) {
                    return true;
                }
                return this.isMoveLocked();
            },
        });

        this.pointerDragSource = pointerBackend.createDragSource(
            this._element,
            {
                ...sharedDragOptions,
                disabled: !caps.pointer,
                touchOnly: !caps.pointerHandlesMouse,
                touchInitiationDelay: () => 250,
                pressTolerance: () => 8,
                isCancelled: () => {
                    if (
                        !resolveDndCapabilities(this.accessor.options).pointer
                    ) {
                        return true;
                    }
                    if (
                        this.group.api.location.type === 'edge' &&
                        this.group.size === 0
                    ) {
                        return true;
                    }
                    return this.isMoveLocked();
                },
                onDragStart: (event) => {
                    this._onDragStart.fire(event);
                },
            }
        );

        this.addDisposables(this.html5DragSource, this.pointerDragSource);
    }

    /** `lock.move`: the group can't be dragged. */
    private isMoveLocked(): boolean {
        return !!this.accessor.getGroupLock?.(this.group)?.move;
    }

    updateDragAndDropState(): void {
        const caps = resolveDndCapabilities(this.accessor.options);
        this._element.draggable = caps.html5;
        toggleClass(this._element, 'kx-draggable', caps.html5 || caps.pointer);
        this.html5DragSource.setDisabled(!caps.html5);
        this.pointerDragSource.setDisabled(!caps.pointer);
        this.pointerDragSource.setTouchOnly(!caps.pointerHandlesMouse);
    }
}
