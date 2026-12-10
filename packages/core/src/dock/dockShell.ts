import type { Event } from '../events';
import { Emitter } from '../events';
import type { IDisposable } from '../lifecycle';
import { CompositeDisposable, MutableDisposable } from '../lifecycle';
import type {
    IView} from '../splitview/splitview';
import {
    LayoutPriority,
    Orientation,
    Splitview,
} from '../splitview/splitview';
import { isInDocument, watchElementResize } from '../dom';

export type EdgeGroupPosition = 'top' | 'bottom' | 'left' | 'right';

export const EDGE_POSITIONS: readonly EdgeGroupPosition[] = [
    'left',
    'right',
    'top',
    'bottom',
];

/**
 * How an auto-hide rail shows itself:
 * - `overlay`: it floats above the grid at its pinned-open size; the grid
 *   does not resize.
 * - `push`: it expands in place and the grid shrinks.
 */
export type EdgeGroupReveal = 'overlay' | 'push';

export interface EdgeGroupAutoHideOptions {
    /** Default `'overlay'`. */
    reveal?: EdgeGroupReveal;
    /** Hover time in ms before the rail is revealed. Default 0. */
    openDelay?: number;
    /** Time in ms the rail stays open once nothing holds it. Default 600. */
    closeDelay?: number;
}

/** `true` is auto-hide with every default; `false` turns it off. */
export type EdgeGroupAutoHide = boolean | EdgeGroupAutoHideOptions;

export const EDGE_AUTO_HIDE_DEFAULTS: Required<EdgeGroupAutoHideOptions> = {
    reveal: 'overlay',
    openDelay: 0,
    closeDelay: 600,
};

/** The settings in effect, or `undefined` when auto-hide is off. */
export function resolveEdgeGroupAutoHide(
    value: EdgeGroupAutoHide | undefined
): Required<EdgeGroupAutoHideOptions> | undefined {
    if (!value) {
        return undefined;
    }
    if (value === true) {
        return { ...EDGE_AUTO_HIDE_DEFAULTS };
    }
    return {
        reveal: value.reveal ?? EDGE_AUTO_HIDE_DEFAULTS.reveal,
        openDelay: value.openDelay ?? EDGE_AUTO_HIDE_DEFAULTS.openDelay,
        closeDelay: value.closeDelay ?? EDGE_AUTO_HIDE_DEFAULTS.closeDelay,
    };
}

export interface EdgeGroupOptions {
    id: string;
    initialSize?: number;
    minimumSize?: number;
    maximumSize?: number;
    collapsedSize?: number;
    collapsed?: boolean;
    /**
     * Collapse the rail to its strip and reveal it on hover, strip click,
     * keyboard focus, `expand()` or a drag hovering over it. An auto-hide
     * rail starts collapsed.
     */
    autoHide?: EdgeGroupAutoHide;
    /**
     * Remove the rail when its last panel leaves, inside the same batch and
     * with its reason. Default `true`. A rail in a protected zone is always
     * kept, whatever this says.
     */
    removeWhenEmpty?: boolean;
    /** Zone label (see the dock's `zones` option). Saved in `toJSON`. */
    zone?: string;
}

export interface SerializedEdgeGroup {
    size: number;
    visible: boolean;
    collapsed?: boolean;
    autoHide?: EdgeGroupAutoHide;
    /** Only written when the rail opted out (`false`). */
    removeWhenEmpty?: false;
    zone?: string;
    group?: unknown;
}

export interface SerializedEdgeGroups {
    top?: SerializedEdgeGroup;
    bottom?: SerializedEdgeGroup;
    left?: SerializedEdgeGroup;
    right?: SerializedEdgeGroup;
}

/**
 * Minimal interface for a edge group host.
 * Avoids circular imports by not referencing DockGroupPanel directly.
 */
export interface IEdgeGroupHost {
    readonly element: HTMLElement;
    layout(width: number, height: number): void;
}

export class EdgeGroupView implements IView {
    private readonly _group: IEdgeGroupHost;
    private readonly _orientation: 'horizontal' | 'vertical';
    private readonly _onDidChange = new Emitter<{
        size?: number;
        orthogonalSize?: number;
    }>();

    readonly onDidChange: Event<{ size?: number; orthogonalSize?: number }> =
        this._onDidChange.event;

    readonly snap = false;
    readonly priority = LayoutPriority.Low;

    private _isCollapsed = false;
    // Pinned open size while a sash drag is in progress (`lock.resize`).
    private _frozenSize: number | undefined;
    // Revealed as an overlay: not collapsed, but still occupying only its
    // collapsed slot in the splitview while the element floats above the grid.
    private _isOverlay = false;
    private _lastExpandedSize: number;
    private _lastOrthogonalSize = 0;

    // Sizing is stored as pre-gap "base" values plus the current gap
    // contribution (_gapAdd) so the effective collapsed size can be recomputed
    // whenever either the theme gap OR the measured tab-strip size changes.
    private _baseCollapsedSize: number;
    private _baseMinimumSize: number | undefined;
    private _gapAdd: number;
    private readonly _expandedMaximumSize: number;

    // The live cross-axis size of the group's tab strip. When defined it wins
    // over _baseCollapsedSize so a collapsed edge group tracks the tab height
    // even when it is changed dynamically via the
    // `--kx-tabs-and-actions-container-height` CSS variable (which the theme
    // machinery never sees).
    private _measuredTabSize: number | undefined;

    private readonly _tabSizeDisposables = new MutableDisposable();

    /**
     * The effective (pre-gap) collapsed size: the measured tab-strip size when
     * available, otherwise the configured/theme base.
     */
    private get _effectiveBaseCollapsed(): number {
        return this._measuredTabSize ?? this._baseCollapsedSize;
    }

    /** Pin the open size for a sash gesture; `undefined` releases it. */
    setFrozenSize(size: number | undefined): void {
        this._frozenSize = size;
    }

    get minimumSize(): number {
        // When collapsed, lock size to collapsedSize so sash can't drag it open
        if (this.isSlotCollapsed) {
            return this.collapsedSize;
        }
        if (this._frozenSize !== undefined) {
            return this._frozenSize;
        }
        // If the caller explicitly provides a minimumSize, respect it.
        // Otherwise fall back to collapsedSize + 50 so the expanded state is
        // visually distinguishable from the collapsed state.
        return this._baseMinimumSize !== undefined
            ? this._baseMinimumSize + this._gapAdd
            : this._effectiveBaseCollapsed + 50 + this._gapAdd;
    }

    get maximumSize(): number {
        // When collapsed, lock size to collapsedSize so sash can't drag it open
        if (this.isSlotCollapsed) {
            return this.collapsedSize;
        }
        return this._frozenSize ?? this._expandedMaximumSize;
    }

    get element(): HTMLElement {
        return this._group.element;
    }

    get isCollapsed(): boolean {
        return this._isCollapsed;
    }

    /** Revealed above the grid rather than in place. */
    get isOverlay(): boolean {
        return this._isOverlay;
    }

    /**
     * Whether the rail takes only its collapsed size in the splitview. True
     * when collapsed, and also while it is revealed as an overlay.
     */
    get isSlotCollapsed(): boolean {
        return this._isCollapsed || this._isOverlay;
    }

    get lastExpandedSize(): number {
        return this._lastExpandedSize;
    }

    get collapsedSize(): number {
        return this._effectiveBaseCollapsed + this._gapAdd;
    }

    constructor(
        options: EdgeGroupOptions,
        group: IEdgeGroupHost,
        orientation: 'horizontal' | 'vertical',
        gapAdd = 0
    ) {
        this._group = group;
        this._orientation = orientation;

        group.element.classList.add('kx-edge-group');
        group.element.dataset.testid = `kx-edge-group-${options.id}`;

        this._baseCollapsedSize = options.collapsedSize ?? 35;
        this._baseMinimumSize = options.minimumSize;
        this._gapAdd = gapAdd;
        this._expandedMaximumSize =
            options.maximumSize ?? Number.POSITIVE_INFINITY;

        this._lastExpandedSize = options.initialSize ?? 200;

        if (options.collapsed) {
            this._isCollapsed = true;
            group.element.setAttribute('data-collapsed', '');
        }

        this._observeTabStrip();
    }

    /**
     * Watch the group's tab strip so the collapsed size follows the live tab
     * height. The strip's cross-axis size (height for top/bottom, width for
     * left/right) is exactly what a collapsed edge group should occupy; a
     * ResizeObserver keeps them in sync when the tab height changes at runtime.
     */
    private _observeTabStrip(): void {
        const strip = this._group.element.querySelector(
            '.kx-tabs-and-actions-container'
        ) as HTMLElement | null;
        if (!strip) {
            return;
        }
        this._tabSizeDisposables.value = watchElementResize(strip, () => {
            this._applyMeasuredTabSize(
                this._orientation === 'vertical'
                    ? strip.offsetHeight
                    : strip.offsetWidth
            );
        });
    }

    /** Disconnect (or reconnect) the tab-strip observer. */
    setSuspended(suspended: boolean): void {
        if (suspended) {
            this._tabSizeDisposables.dispose();
        } else {
            this._observeTabStrip();
        }
    }

    /**
     * Apply a freshly-measured tab-strip cross size. When the group is
     * collapsed this resizes it in the parent splitview so the collapsed strip
     * always shows the full tab height.
     */
    private _applyMeasuredTabSize(size: number): void {
        if (size <= 0 || size === this._measuredTabSize) {
            return;
        }
        this._measuredTabSize = size;
        if (this.isSlotCollapsed) {
            this._onDidChange.fire({ size: this.collapsedSize });
        }
    }

    layout(size: number, orthogonalSize: number): void {
        // Track the last expanded size so we can restore it after collapsing
        if (!this.isSlotCollapsed) {
            this._lastExpandedSize = size;
        }
        this._lastOrthogonalSize = orthogonalSize;

        // An overlay rail is drawn at its pinned-open size, whatever its slot is.
        const groupSize = this._isOverlay ? this._lastExpandedSize : size;

        // horizontal (left/right): size=width, orthogonalSize=height → layout(width, height)
        // vertical (top/bottom): size=height, orthogonalSize=width → layout(width, height)
        if (this._orientation === 'horizontal') {
            this._group.layout(groupSize, orthogonalSize);
        } else {
            this._group.layout(orthogonalSize, groupSize);
        }
    }

    /**
     * @param overlay when expanding, reveal above the grid instead of in
     * place. Ignored when collapsing.
     */
    setCollapsed(collapsed: boolean, overlay = false): void {
        const isOverlay = !collapsed && overlay;
        if (this._isCollapsed === collapsed && this._isOverlay === isOverlay) {
            return;
        }
        const slotWasCollapsed = this.isSlotCollapsed;
        this._isCollapsed = collapsed;
        this._isOverlay = isOverlay;

        const element = this._group.element;
        element.toggleAttribute('data-collapsed', collapsed);

        const sizeProperty =
            this._orientation === 'horizontal' ? 'width' : 'height';
        if (isOverlay) {
            element.dataset.reveal = 'overlay';
            element.style[sizeProperty] = `${this._lastExpandedSize}px`;
        } else {
            delete element.dataset.reveal;
            element.style[sizeProperty] = '';
        }

        // When the slot changes size ShellManager resizes the view, which
        // lays the group out. When it does not (collapsed <-> overlay), the
        // splitview is left alone, so lay the group out here.
        if (slotWasCollapsed && this.isSlotCollapsed) {
            this.layout(this.collapsedSize, this._lastOrthogonalSize);
        }
    }

    setVisible(_visible: boolean): void {
        // visibility is managed by the parent splitview
    }

    /**
     * Restore the last-expanded size from serialized state without triggering
     * a layout. Must be called before setCollapsed(true) during fromJSON so
     * that expanding after deserialization restores the correct size.
     */
    restoreExpandedSize(size: number): void {
        this._lastExpandedSize = size;
    }

    /**
     * Apply a new base (pre-gap) collapsed size, base minimum size and gap
     * contribution after a theme or gap change. Base values come from the
     * original config; the ShellManager owns the gap arithmetic. A live
     * measured tab size (if any) continues to win over the base collapsed size.
     */
    updateSizing(
        baseCollapsedSize: number,
        baseMinimumSize: number | undefined,
        gapAdd: number
    ): void {
        this._baseCollapsedSize = baseCollapsedSize;
        this._baseMinimumSize = baseMinimumSize;
        this._gapAdd = gapAdd;
    }

    dispose(): void {
        this._tabSizeDisposables.dispose();
        this._onDidChange.dispose();
    }
}

/** The grid's height limits, pinned for a sash gesture. */
export interface FrozenCenter {
    minimumWidth: number;
    maximumWidth: number;
    minimumHeight: number;
    maximumHeight: number;
}

class CenterView implements IView {
    readonly priority = LayoutPriority.High;
    /** Set for the length of a sash gesture when grid groups are pinned. */
    frozen: FrozenCenter | undefined;

    get minimumSize(): number {
        return this.frozen ? Math.max(100, this.frozen.minimumHeight) : 100;
    }

    get maximumSize(): number {
        return this.frozen?.maximumHeight ?? Number.POSITIVE_INFINITY;
    }

    private readonly _onDidChange = new Emitter<{
        size?: number;
        orthogonalSize?: number;
    }>();
    readonly onDidChange: Event<{ size?: number; orthogonalSize?: number }> =
        this._onDidChange.event;

    get element(): HTMLElement {
        return this._dockElement;
    }

    constructor(
        private readonly _dockElement: HTMLElement,
        private readonly _layoutDock: (
            width: number,
            height: number
        ) => void
    ) {}

    layout(size: number, orthogonalSize: number): void {
        // Lives in a VERTICAL middle-column splitview:
        // size = height alloc, orthogonalSize = width
        this._layoutDock(orthogonalSize, size);
    }

    setVisible(_visible: boolean): void {
        // center is always visible
    }

    dispose(): void {
        this._onDidChange.dispose();
    }
}

/**
 * The vertical centre column: top (optional) | center | bottom (optional).
 * This view sits between the left and right edge panels in the outer
 * horizontal splitview, so its primary axis is width (horizontal).
 */
class MiddleColumnView implements IView, IDisposable {
    private readonly _element: HTMLElement;
    private readonly _splitview: Splitview;
    private readonly _onDidChange = new Emitter<{
        size?: number;
        orthogonalSize?: number;
    }>();

    readonly onDidChange: Event<{ size?: number; orthogonalSize?: number }> =
        this._onDidChange.event;
    readonly priority = LayoutPriority.High;

    get minimumSize(): number {
        const frozen = this._centerView.frozen;
        return frozen ? Math.max(100, frozen.minimumWidth) : 100;
    }

    get maximumSize(): number {
        return (
            this._centerView.frozen?.maximumWidth ?? Number.POSITIVE_INFINITY
        );
    }

    private _topIndex: number | undefined;
    private _centerIndex: number;
    private _bottomIndex: number | undefined;

    get element(): HTMLElement {
        return this._element;
    }

    constructor(
        private readonly _centerView: CenterView,
        gap = 0
    ) {
        const centerView = _centerView;
        this._element = document.createElement('div');
        this._element.className = 'kx-shell-middle-column';
        this._element.style.height = '100%';
        this._element.style.width = '100%';

        this._splitview = new Splitview(this._element, {
            orientation: Orientation.VERTICAL,
            proportionalLayout: false,
            margin: gap,
        });

        this._centerIndex = 0;
        this._splitview.addView(centerView, { type: 'distribute' }, 0);
    }

    addTopView(view: EdgeGroupView, initialSize: number): void {
        // Insert before center
        this._splitview.addView(view, initialSize, 0);
        this._topIndex = 0;
        this._centerIndex += 1;
        if (this._bottomIndex !== undefined) {
            this._bottomIndex += 1;
        }
    }

    addBottomView(view: EdgeGroupView, initialSize: number): void {
        // Append after center (and any existing bottom — shouldn't happen but safe)
        const newIndex = this._splitview.length;
        this._splitview.addView(view, initialSize, newIndex);
        this._bottomIndex = newIndex;
    }

    removeView(position: 'top' | 'bottom'): void {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index === undefined) {
            return;
        }
        this._splitview.removeView(index);
        if (position === 'top') {
            this._topIndex = undefined;
            // center (and bottom if present) shift down by one
            this._centerIndex -= 1;
            if (this._bottomIndex !== undefined) {
                this._bottomIndex -= 1;
            }
        } else {
            this._bottomIndex = undefined;
            // center and top are unaffected
        }
    }

    layout(size: number, orthogonalSize: number): void {
        // Outer horizontal splitview: size = width, orthogonalSize = height
        // Inner vertical splitview: layout(height, width)
        this._splitview.layout(orthogonalSize, size);
    }

    setVisible(_visible: boolean): void {
        // middle column is always visible
    }

    setViewVisible(position: 'top' | 'bottom', visible: boolean): void {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index !== undefined) {
            this._splitview.setViewVisible(index, visible);
        }
    }

    isViewVisible(position: 'top' | 'bottom'): boolean {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index !== undefined) {
            return this._splitview.isViewVisible(index);
        }
        return false;
    }

    getViewSize(position: 'top' | 'bottom'): number {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index !== undefined) {
            return this._splitview.getViewSize(index);
        }
        return 0;
    }

    resizeView(position: 'top' | 'bottom', size: number): void {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index !== undefined) {
            this._splitview.resizeView(index, size);
        }
    }

    /** Grow the rail by `delta`, taking the space from the centre only. */
    resizeViewBy(position: 'top' | 'bottom', delta: number): number {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index === undefined) {
            return 0;
        }
        return this._splitview.resizePair(index, this._centerIndex, delta);
    }

    updateMargin(gap: number): void {
        this._splitview.margin = gap;
    }

    /** The sash between the given rail and the centre. */
    getSashElement(position: 'top' | 'bottom'): HTMLElement | undefined {
        const index = position === 'top' ? this._topIndex : this._bottomIndex;
        if (index === undefined) {
            return undefined;
        }
        return this._splitview.getSashElement(
            position === 'top' ? index : index - 1
        );
    }

    dispose(): void {
        this._onDidChange.dispose();
        this._splitview.dispose();
    }
}

export class ShellManager implements IDisposable {
    private readonly _outerSplitview: Splitview;
    private readonly _middleColumn: MiddleColumnView;
    private readonly _centerView: CenterView;
    private readonly _shellElement: HTMLElement;

    private _topView: EdgeGroupView | undefined;
    private _bottomView: EdgeGroupView | undefined;
    private _leftView: EdgeGroupView | undefined;
    private _rightView: EdgeGroupView | undefined;

    // Indices in the outer HORIZONTAL splitview
    private _leftIndex: number | undefined;
    private _middleIndex: number;
    private _rightIndex: number | undefined;

    private readonly _disposables = new CompositeDisposable();

    // Retained for updateTheme() recalculations.
    private readonly _viewConfigs = new Map<
        EdgeGroupPosition,
        EdgeGroupOptions
    >();
    private _currentWidth = 0;
    private _currentHeight = 0;
    private _gap: number;
    private _defaultCollapsedSize: number;
    private _suspended = false;
    private readonly _shellResize = new MutableDisposable();

    constructor(
        container: HTMLElement,
        dockElement: HTMLElement,
        layoutGrid: (width: number, height: number) => void,
        gap = 0,
        defaultCollapsedSize = 35
    ) {
        this._gap = gap;
        this._defaultCollapsedSize = defaultCollapsedSize;

        this._shellElement = document.createElement('div');
        this._shellElement.className = 'kx-shell';
        this._shellElement.style.height = '100%';
        this._shellElement.style.width = '100%';
        this._shellElement.style.position = 'relative';
        container.appendChild(this._shellElement);

        const centerView = new CenterView(dockElement, layoutGrid);
        this._centerView = centerView;

        this._middleColumn = new MiddleColumnView(centerView, gap);

        this._outerSplitview = new Splitview(this._shellElement, {
            orientation: Orientation.HORIZONTAL,
            proportionalLayout: false,
            margin: gap,
        });

        this._middleIndex = 0;
        this._outerSplitview.addView(
            this._middleColumn,
            { type: 'distribute' },
            0
        );

        this._observeShell();

        this._disposables.addDisposables(
            this._shellResize,
            this._outerSplitview,
            this._middleColumn,
            centerView
        );
    }

    get element(): HTMLElement {
        return this._shellElement;
    }

    /**
     * Add an edge group view at the given position. The view wraps the
     * provided group element inside the shell's splitview layout.
     * Throws if a group at this position is already registered.
     */
    addEdgeView(
        position: EdgeGroupPosition,
        options: EdgeGroupOptions,
        group: IEdgeGroupHost
    ): EdgeGroupView {
        if (this.hasEdgeGroup(position)) {
            throw new Error(
                `karapax: edge group already registered at position '${position}'`
            );
        }

        this._viewConfigs.set(position, options);

        // Recompute gap adjustments now that _viewConfigs has grown.
        const outerN =
            1 +
            (this._viewConfigs.has('left') ? 1 : 0) +
            (this._viewConfigs.has('right') ? 1 : 0);
        const innerN =
            1 +
            (this._viewConfigs.has('top') ? 1 : 0) +
            (this._viewConfigs.has('bottom') ? 1 : 0);
        const outerGapAdd =
            outerN > 1 ? (this._gap * (outerN - 1)) / outerN : 0;
        const innerGapAdd =
            innerN > 1 ? (this._gap * (innerN - 1)) / innerN : 0;

        const isHorizontal = position === 'left' || position === 'right';
        const gapAdd = isHorizontal ? outerGapAdd : innerGapAdd;
        const orientation = isHorizontal ? 'horizontal' : 'vertical';

        const view = new EdgeGroupView(
            {
                collapsedSize: this._defaultCollapsedSize,
                ...options,
                // The resting state of an auto-hide rail is collapsed.
                collapsed: options.collapsed || !!options.autoHide,
            },
            group,
            orientation,
            gapAdd
        );
        group.element.dataset.edge = position;
        if (this._suspended) {
            view.setSuspended(true);
        }

        const initialSize = view.isCollapsed
            ? view.collapsedSize
            : view.lastExpandedSize;

        switch (position) {
            case 'left':
                // Insert before the middle column
                this._outerSplitview.addView(view, initialSize, 0);
                this._leftIndex = 0;
                this._middleIndex += 1;
                if (this._rightIndex !== undefined) {
                    this._rightIndex += 1;
                }
                this._leftView = view;
                break;
            case 'right':
                // Append after the middle column
                {
                    const idx = this._outerSplitview.length;
                    this._outerSplitview.addView(view, initialSize, idx);
                    this._rightIndex = idx;
                    this._rightView = view;
                }
                break;
            case 'top':
                this._middleColumn.addTopView(view, initialSize);
                this._topView = view;
                break;
            case 'bottom':
                this._middleColumn.addBottomView(view, initialSize);
                this._bottomView = view;
                break;
        }

        this._disposables.addDisposables(view);

        // Recalculate gap adjustments for all views now that n has changed.
        // updateTheme already guards the layout() call by _currentWidth/_currentHeight.
        this.updateTheme(this._gap, this._defaultCollapsedSize);

        return view;
    }

    private _observeShell(): void {
        this._shellResize.value = watchElementResize(this._shellElement, (entry) => {
            /**
             * When the shell (or an ancestor) becomes hidden — e.g. a
             * nested dock whose `onlyWhenVisible` host panel is
             * deactivated — the element collapses to (0, 0) or is detached
             * from the DOM. Propagating that zero size would relayout the
             * edge-group splitview at 0, clamping the low-priority edge
             * groups down to their minimum size and destroying the user's
             * sizing. Skip these cases so sizes are preserved while hidden;
             * mirrors the guard in the `Resizable` base class. See #1495.
             *
             * offsetParent === null is equivalent to display: none on the
             * element or one of its ancestors.
             * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/offsetParent
             */
            if (!this._shellElement.offsetParent) {
                return;
            }

            if (!isInDocument(this._shellElement)) {
                return;
            }

            const width = Math.round(entry.contentRect.width);
            const height = Math.round(entry.contentRect.height);
            if (
                width === this._currentWidth &&
                height === this._currentHeight
            ) {
                return;
            }
            this._currentWidth = width;
            this._currentHeight = height;
            this.layout(width, height);
            // Suspended while still unsized: that first size was all it
            // was waiting for.
            if (this._suspended) {
                this._shellResize.dispose();
            }
        });
    }

    /** Whether the shell has measured itself at a real (non-zero) size. */
    get hasMeasuredSize(): boolean {
        return this._currentWidth > 0 && this._currentHeight > 0;
    }

    /**
     * While suspended the shell does no work for size changes: its resize
     * observers (the shell itself and every rail's tab strip) are
     * disconnected. Resuming reconnects them and applies the current size in
     * one layout pass.
     *
     * @param unsized the dock has never had a size. The shell then keeps
     * watching itself until its first real measurement, so a dock that
     * starts suspended still splits at its real size.
     * @returns whether a resume could measure the shell.
     */
    setSuspended(suspended: boolean, unsized = false): boolean {
        if (this._suspended === suspended) {
            return false;
        }
        this._suspended = suspended;

        for (const view of this._edgeViews()) {
            view.setSuspended(suspended);
        }

        if (suspended) {
            if (!unsized) {
                this._shellResize.dispose();
            }
            return false;
        }

        this._observeShell();

        if (
            !this._shellElement.offsetParent ||
            !isInDocument(this._shellElement)
        ) {
            return false;
        }

        const width = Math.round(this._shellElement.clientWidth);
        const height = Math.round(this._shellElement.clientHeight);
        if (width !== this._currentWidth || height !== this._currentHeight) {
            this._currentWidth = width;
            this._currentHeight = height;
            this.layout(width, height);
        }
        return true;
    }

    private _edgeViews(): EdgeGroupView[] {
        return [
            this._topView,
            this._bottomView,
            this._leftView,
            this._rightView,
        ].filter((view): view is EdgeGroupView => view !== undefined);
    }

    layout(width: number, height: number): void {
        // Outer splitview is HORIZONTAL: layout(size=width, orthogonalSize=height)
        this._outerSplitview.layout(width, height);
    }

    /**
     * Called when the active theme changes. Updates splitview margins and
     * edge-group collapsed sizes so the layout matches the new theme's gap
     * and tab-strip dimensions.
     */
    updateTheme(gap: number, defaultCollapsedSize: number): void {
        this._gap = gap;
        this._defaultCollapsedSize = defaultCollapsedSize;

        const outerN =
            1 +
            (this._viewConfigs.has('left') ? 1 : 0) +
            (this._viewConfigs.has('right') ? 1 : 0);
        const innerN =
            1 +
            (this._viewConfigs.has('top') ? 1 : 0) +
            (this._viewConfigs.has('bottom') ? 1 : 0);
        const outerGapAdd = outerN > 1 ? (gap * (outerN - 1)) / outerN : 0;
        const innerGapAdd = innerN > 1 ? (gap * (innerN - 1)) / innerN : 0;

        // Update splitview margins.
        this._outerSplitview.margin = gap;
        this._middleColumn.updateMargin(gap);

        // Recompute effective collapsed sizes from the original config values.
        const updateView = (
            view: EdgeGroupView,
            baseCfg: EdgeGroupOptions,
            gapAdd: number
        ) => {
            const baseCS = baseCfg.collapsedSize ?? defaultCollapsedSize;
            view.updateSizing(baseCS, baseCfg.minimumSize, gapAdd);
        };

        const topCfg = this._viewConfigs.get('top');
        if (this._topView && topCfg) {
            updateView(this._topView, topCfg, innerGapAdd);
        }
        const bottomCfg = this._viewConfigs.get('bottom');
        if (this._bottomView && bottomCfg) {
            updateView(this._bottomView, bottomCfg, innerGapAdd);
        }
        const leftCfg = this._viewConfigs.get('left');
        if (this._leftView && leftCfg) {
            updateView(this._leftView, leftCfg, outerGapAdd);
        }
        const rightCfg = this._viewConfigs.get('right');
        if (this._rightView && rightCfg) {
            updateView(this._rightView, rightCfg, outerGapAdd);
        }

        // Resize currently-collapsed groups to their new collapsed size so
        // they immediately match the new theme's tab-strip dimensions.
        if (
            this._leftView?.isSlotCollapsed &&
            this._leftIndex !== undefined
        ) {
            this._outerSplitview.resizeView(
                this._leftIndex,
                this._leftView.collapsedSize
            );
        }
        if (
            this._rightView?.isSlotCollapsed &&
            this._rightIndex !== undefined
        ) {
            this._outerSplitview.resizeView(
                this._rightIndex,
                this._rightView.collapsedSize
            );
        }
        if (this._topView?.isSlotCollapsed) {
            this._middleColumn.resizeView('top', this._topView.collapsedSize);
        }
        if (this._bottomView?.isSlotCollapsed) {
            this._middleColumn.resizeView(
                'bottom',
                this._bottomView.collapsedSize
            );
        }

        // Re-run layout with the current shell dimensions.
        if (this._currentWidth > 0 && this._currentHeight > 0) {
            this.layout(this._currentWidth, this._currentHeight);
        }
    }

    removeEdgeView(position: EdgeGroupPosition): void {
        const view = this._getView(position);
        if (!view) {
            return;
        }

        switch (position) {
            case 'left':
                this._outerSplitview.removeView(this._leftIndex!);
                this._leftIndex = undefined;
                this._leftView = undefined;
                // middle and right shift left by one
                this._middleIndex -= 1;
                if (this._rightIndex !== undefined) {
                    this._rightIndex -= 1;
                }
                break;
            case 'right':
                this._outerSplitview.removeView(this._rightIndex!);
                this._rightIndex = undefined;
                this._rightView = undefined;
                break;
            case 'top':
                this._middleColumn.removeView('top');
                this._topView = undefined;
                break;
            case 'bottom':
                this._middleColumn.removeView('bottom');
                this._bottomView = undefined;
                break;
        }

        // Deregister before disposing to avoid double-dispose when ShellManager
        // itself is eventually disposed.
        this._disposables.removeDisposable(view);
        view.dispose();

        this._viewConfigs.delete(position);

        // Recalculate gap adjustments for remaining views.
        this.updateTheme(this._gap, this._defaultCollapsedSize);
    }

    hasEdgeGroup(position: EdgeGroupPosition): boolean {
        switch (position) {
            case 'top':
                return this._topView !== undefined;
            case 'bottom':
                return this._bottomView !== undefined;
            case 'left':
                return this._leftView !== undefined;
            case 'right':
                return this._rightView !== undefined;
        }
    }

    setEdgeGroupVisible(position: EdgeGroupPosition, visible: boolean): void {
        switch (position) {
            case 'left':
                if (this._leftIndex !== undefined) {
                    this._outerSplitview.setViewVisible(
                        this._leftIndex,
                        visible
                    );
                }
                break;
            case 'right':
                if (this._rightIndex !== undefined) {
                    this._outerSplitview.setViewVisible(
                        this._rightIndex,
                        visible
                    );
                }
                break;
            case 'top':
            case 'bottom':
                this._middleColumn.setViewVisible(position, visible);
                break;
        }
    }

    isEdgeGroupVisible(position: EdgeGroupPosition): boolean {
        switch (position) {
            case 'left':
                if (this._leftIndex !== undefined) {
                    return this._outerSplitview.isViewVisible(this._leftIndex);
                }
                return false;
            case 'right':
                if (this._rightIndex !== undefined) {
                    return this._outerSplitview.isViewVisible(this._rightIndex);
                }
                return false;
            case 'top':
            case 'bottom':
                return this._middleColumn.isViewVisible(position);
        }
    }

    /**
     * @param overlay when expanding, reveal the rail above the grid at its
     * pinned-open size instead of resizing the grid. Ignored when collapsing.
     */
    setEdgeGroupCollapsed(
        position: EdgeGroupPosition,
        collapsed: boolean,
        overlay = false
    ): void {
        const view = this._getView(position);
        if (!view) {
            return;
        }
        const slotWasCollapsed = view.isSlotCollapsed;
        view.setCollapsed(collapsed, overlay);
        if (slotWasCollapsed === view.isSlotCollapsed) {
            // collapsed <-> overlay: the slot keeps its size, so the grid is
            // not resized.
            return;
        }
        this._resizeView(
            position,
            view.isSlotCollapsed ? view.collapsedSize : view.lastExpandedSize
        );
    }

    isEdgeGroupCollapsed(position: EdgeGroupPosition): boolean {
        return this._getView(position)?.isCollapsed ?? false;
    }

    /** Whether the rail is currently revealed as an overlay above the grid. */
    isEdgeGroupOverlay(position: EdgeGroupPosition): boolean {
        return this._getView(position)?.isOverlay ?? false;
    }

    getEdgeGroupAutoHide(
        position: EdgeGroupPosition
    ): EdgeGroupAutoHide | undefined {
        return this._viewConfigs.get(position)?.autoHide || undefined;
    }

    /** Records the setting only; the caller applies its effect on state. */
    setEdgeGroupAutoHide(
        position: EdgeGroupPosition,
        autoHide: EdgeGroupAutoHide | undefined
    ): void {
        this._updateConfig(position, { autoHide: autoHide || undefined });
    }

    /**
     * Pin sizes for a sash gesture (`lock.resize`): the given rails keep
     * their open size, and the centre keeps within the grid's limits.
     * `undefined` releases everything.
     */
    freezeSizes(
        frozen:
            | { rails: EdgeGroupPosition[]; center: FrozenCenter | undefined }
            | undefined
    ): void {
        for (const position of EDGE_POSITIONS) {
            const view = this._getView(position);
            view?.setFrozenSize(
                frozen?.rails.includes(position)
                    ? this._getViewSize(position)
                    : undefined
            );
        }
        this._centerView.frozen = frozen?.center;
    }

    setEdgeGroupZone(position: EdgeGroupPosition, zone: string | undefined): void {
        this._updateConfig(position, { zone });
    }

    /** The rail's options as they stand now (copy). */
    getEdgeGroupOptions(
        position: EdgeGroupPosition
    ): EdgeGroupOptions | undefined {
        const config = this._viewConfigs.get(position);
        return config ? { ...config } : undefined;
    }

    /**
     * The options that would recreate the rail as it is now: its current
     * settings and its open size. Collapsed state is left out.
     */
    captureEdgeGroupOptions(
        position: EdgeGroupPosition
    ): EdgeGroupOptions | undefined {
        const config = this._viewConfigs.get(position);
        const view = this._getView(position);
        if (!config || !view) {
            return undefined;
        }
        const { collapsed: _collapsed, ...rest } = config;
        return {
            ...rest,
            initialSize: view.isSlotCollapsed
                ? view.lastExpandedSize
                : this._getViewSize(position),
        };
    }

    private _updateConfig(
        position: EdgeGroupPosition,
        patch: Partial<EdgeGroupOptions>
    ): void {
        const config = this._viewConfigs.get(position);
        if (config) {
            this._viewConfigs.set(position, { ...config, ...patch });
        }
    }

    getEdgeGroupElement(position: EdgeGroupPosition): HTMLElement | undefined {
        return this._getView(position)?.element;
    }

    /** The sash between the given rail and the rest of the layout. */
    getEdgeGroupSash(position: EdgeGroupPosition): HTMLElement | undefined {
        switch (position) {
            case 'left':
                return this._leftIndex === undefined
                    ? undefined
                    : this._outerSplitview.getSashElement(this._leftIndex);
            case 'right':
                return this._rightIndex === undefined
                    ? undefined
                    : this._outerSplitview.getSashElement(
                          this._rightIndex - 1
                      );
            case 'top':
            case 'bottom':
                return this._middleColumn.getSashElement(position);
        }
    }

    private _getView(position: EdgeGroupPosition): EdgeGroupView | undefined {
        switch (position) {
            case 'top':
                return this._topView;
            case 'bottom':
                return this._bottomView;
            case 'left':
                return this._leftView;
            case 'right':
                return this._rightView;
        }
    }

    private _outerIndex(position: 'left' | 'right'): number | undefined {
        return position === 'left' ? this._leftIndex : this._rightIndex;
    }

    private _resizeView(position: EdgeGroupPosition, size: number): void {
        if (position === 'top' || position === 'bottom') {
            this._middleColumn.resizeView(position, size);
            return;
        }
        const index = this._outerIndex(position);
        if (index !== undefined) {
            this._outerSplitview.resizeView(index, size);
        }
    }

    /**
     * Grow an expanded, docked rail by `delta` pixels (negative shrinks it),
     * taking the space from the centre only. Collapsed and overlay rails are
     * left alone. Returns the delta applied.
     */
    resizeEdgeGroupBy(position: EdgeGroupPosition, delta: number): number {
        const view = this._getView(position);
        if (
            !view ||
            view.isSlotCollapsed ||
            view.isOverlay ||
            !this.isEdgeGroupVisible(position)
        ) {
            return 0;
        }
        if (position === 'top' || position === 'bottom') {
            return this._middleColumn.resizeViewBy(position, delta);
        }
        const index = this._outerIndex(position);
        if (index === undefined) {
            return 0;
        }
        return this._outerSplitview.resizePair(index, this._middleIndex, delta);
    }

    private _getViewSize(position: EdgeGroupPosition): number {
        if (position === 'top' || position === 'bottom') {
            return this._middleColumn.getViewSize(position);
        }
        const index = this._outerIndex(position);
        return index === undefined
            ? 0
            : this._outerSplitview.getViewSize(index);
    }

    toJSON(): SerializedEdgeGroups {
        const edgeGroups: SerializedEdgeGroups = {};

        for (const position of EDGE_POSITIONS) {
            const view = this._getView(position);
            if (!view) {
                continue;
            }
            const autoHide = this.getEdgeGroupAutoHide(position);
            const entry: SerializedEdgeGroup = {
                size: view.isSlotCollapsed
                    ? view.lastExpandedSize
                    : this._getViewSize(position),
                visible: this.isEdgeGroupVisible(position),
                // A revealed auto-hide rail is only open for the moment; its
                // saved state is collapsed.
                collapsed: view.isCollapsed || !!autoHide || undefined,
            };
            if (autoHide) {
                entry.autoHide =
                    typeof autoHide === 'object' ? { ...autoHide } : autoHide;
            }
            const config = this._viewConfigs.get(position);
            if (config?.removeWhenEmpty === false) {
                entry.removeWhenEmpty = false;
            }
            if (config?.zone !== undefined) {
                entry.zone = config.zone;
            }
            edgeGroups[position] = entry;
        }

        return edgeGroups;
    }

    fromJSON(data: SerializedEdgeGroups): void {
        for (const position of EDGE_POSITIONS) {
            const entry = data[position];
            const view = this._getView(position);
            if (!entry || !view) {
                continue;
            }

            this._updateConfig(position, {
                autoHide: entry.autoHide || undefined,
                removeWhenEmpty:
                    entry.removeWhenEmpty === false ? false : undefined,
                zone: entry.zone,
            });
            const collapsed = !!entry.collapsed || !!entry.autoHide;

            // Always restore the expanded size first. toJSON always records the
            // expanded size (even when collapsed), so restoredExpandedSize must
            // be applied before setCollapsed locks min/max to collapsedSize.
            view.restoreExpandedSize(entry.size);
            view.setCollapsed(collapsed);
            this._resizeView(
                position,
                collapsed ? view.collapsedSize : entry.size
            );
            if (!entry.visible) {
                this.setEdgeGroupVisible(position, false);
            }
        }
    }

    dispose(): void {
        this._disposables.dispose();
        this._shellElement.remove();
    }
}
