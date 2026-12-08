import type { PanelInitParameters } from '../panel/types';
import type { SplitViewOptions, LayoutPriority } from './splitview';
import type { SplitviewPanel } from './splitviewPanel';
import type { SplitviewComponent } from './splitviewComponent';
import type { CreateComponentOptions } from '../dockview/options';

export interface PanelViewInitParameters extends PanelInitParameters {
    minimumSize?: number;
    maximumSize?: number;
    snap?: boolean;
    priority?: LayoutPriority;
    accessor: SplitviewComponent;
}

export interface SplitviewOptions extends SplitViewOptions {
    disableAutoResizing?: boolean;
    className?: string;
}

export interface SplitviewFrameworkOptions {
    createComponent: (options: CreateComponentOptions) => SplitviewPanel;
}

export type SplitviewComponentOptions = SplitviewOptions &
    SplitviewFrameworkOptions;

export const PROPERTY_KEYS_SPLITVIEW: (keyof SplitviewOptions)[] = (() => {
    /**
     * by readong the keys from an empty value object TypeScript will error
     * when we add or remove new properties to `DockviewOptions`
     */
    const properties: Record<keyof SplitviewOptions, undefined> = {
        orientation: undefined,
        descriptor: undefined,
        proportionalLayout: undefined,
        styles: undefined,
        margin: undefined,
        disableAutoResizing: undefined,
        className: undefined,
    };

    return Object.keys(properties) as (keyof SplitviewOptions)[];
})();
