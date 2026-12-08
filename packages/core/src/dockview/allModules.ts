import type { DockviewModule } from './modules';
import { EdgeGroupModule } from './edgeGroupService';
import { RootDropTargetModule } from './rootDropTargetService';
import { HeaderActionsModule } from './headerActionsService';
import { LiveRegionModule } from './liveRegionService';
import { TabGroupChipsModule } from './tabGroupChipsService';
import { AdvancedDnDModule } from './advancedDnDService';

/**
 * Internal list of the built-in modules that ship with the core. Registered
 * automatically by DockviewComponent at construction time; not exported from
 * the package. Additional modules contributed by sibling packages (via
 * `registerModules(...)`) are appended at construction.
 */
export const AllModules: DockviewModule<any>[] = [
    EdgeGroupModule,
    RootDropTargetModule,
    HeaderActionsModule,
    LiveRegionModule,
    TabGroupChipsModule,
    AdvancedDnDModule,
];
