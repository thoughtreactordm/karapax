import type { IDisposable } from '../lifecycle';
import type { DockGroupPanel } from './dockGroupPanel';
import type { EdgeGroupPosition } from './dockShell';
import { defineModule } from './modules';

/**
 * EdgeGroupService is a pure registry: it tracks which positions are
 * occupied and owns each edge group's per-instance cleanup disposable.
 *
 * The ShellManager (layout infrastructure) and the addEdgeGroup
 * orchestration remain on DockComponent.
 */
export interface IEdgeGroupServiceHost {
    // Intentionally empty — the service has no callbacks into the host.
}

export interface IEdgeGroupService extends IDisposable {
    add(
        position: EdgeGroupPosition,
        group: DockGroupPanel,
        autoCollapseDisposable: IDisposable
    ): void;
    remove(position: EdgeGroupPosition): void;

    get(position: EdgeGroupPosition): DockGroupPanel | undefined;
    has(position: EdgeGroupPosition): boolean;
    hasAny(): boolean;
    entries(): IterableIterator<[EdgeGroupPosition, DockGroupPanel]>;
    includes(group: DockGroupPanel): boolean;
    findPositionOf(group: DockGroupPanel): EdgeGroupPosition | undefined;

    disposeAll(): void;
}

export class EdgeGroupService implements IEdgeGroupService {
    private readonly _edgeGroups = new Map<
        EdgeGroupPosition,
        DockGroupPanel
    >();
    private readonly _edgeGroupDisposables = new Map<
        EdgeGroupPosition,
        IDisposable
    >();

    // No constructor needed — the host is currently unused. The
    // IEdgeGroupServiceHost slot stays for symmetry with the other modules
    // and to leave room for future host callbacks.

    add(
        position: EdgeGroupPosition,
        group: DockGroupPanel,
        autoCollapseDisposable: IDisposable
    ): void {
        this._edgeGroups.set(position, group);
        this._edgeGroupDisposables.set(position, autoCollapseDisposable);
    }

    remove(position: EdgeGroupPosition): void {
        this._edgeGroupDisposables.get(position)?.dispose();
        this._edgeGroupDisposables.delete(position);
        this._edgeGroups.delete(position);
    }

    get(position: EdgeGroupPosition): DockGroupPanel | undefined {
        return this._edgeGroups.get(position);
    }

    has(position: EdgeGroupPosition): boolean {
        return this._edgeGroups.has(position);
    }

    hasAny(): boolean {
        return this._edgeGroups.size > 0;
    }

    entries(): IterableIterator<[EdgeGroupPosition, DockGroupPanel]> {
        return this._edgeGroups.entries();
    }

    includes(group: DockGroupPanel): boolean {
        for (const edgeGroup of this._edgeGroups.values()) {
            if (edgeGroup === group) {
                return true;
            }
        }
        return false;
    }

    findPositionOf(group: DockGroupPanel): EdgeGroupPosition | undefined {
        for (const [position, edgeGroup] of this._edgeGroups) {
            if (edgeGroup === group) {
                return position;
            }
        }
        return undefined;
    }

    disposeAll(): void {
        for (const disposable of this._edgeGroupDisposables.values()) {
            disposable.dispose();
        }
        this._edgeGroupDisposables.clear();
        this._edgeGroups.clear();
    }

    dispose(): void {
        this.disposeAll();
    }
}

export const EdgeGroupModule = defineModule<
    'edgeGroupService',
    IEdgeGroupServiceHost
>({
    name: 'EdgeGroup',
    serviceKey: 'edgeGroupService',
    create: () => new EdgeGroupService(),
});
