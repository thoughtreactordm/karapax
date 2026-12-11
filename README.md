# Karapax

**App-shell layout engine for the web.** Docking panels, tabs, splits, and grids in plain TypeScript, unstyled, with no framework requirement.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
![Status: pre-release](https://img.shields.io/badge/status-pre--release-orange.svg)

Karapax gives you the structure behind IDE-style interfaces: resizable splits, tabbed groups, drag-and-drop docking, collapsible edge rails, and serializable layouts. It stays out of your way on looks. Karapax ships no bundled theme, so you supply the theme object and the CSS.

> [!NOTE]
> Karapax is in early development (`0.0.0`). APIs may change without notice until the first tagged release.

## Features

- **Docking layout.** Panels live in tabbed groups that you can split, move, maximize, and rearrange in any direction.
- **Edge groups.** Collapsible rails on the top, bottom, left, or right of the main grid, for sidebars, panels, and consoles.
- **Tab groups.** Colored, collapsible groups of tabs with chips, a customizable palette, and custom chip renderers.
- **Pointer-based drag and drop.** A unified pointer backend that supports touch and long-press, with HTML5 DnD as a fallback (`dndStrategy: 'auto' | 'pointer' | 'html5'`).
- **Smooth tab motion.** Optional animated tab reordering (`tabAnimation: 'smooth'`).
- **Serializable layouts.** Save a layout with `toJSON()` and restore it with `fromJSON()`.
- **Accessible by design.** Keyboard navigation in the tab strip, plus screen-reader announcements through a live region with localizable messages.
- **Splitview and Gridview.** Lower-level primitives for simpler resizable layouts.
- **Framework adapters.** A first-class Vue 3 adapter. The core runs in plain TypeScript.

## Packages

| Package | Description |
| --- | --- |
| [`@karapax/core`](./packages/core) | Framework-agnostic layout engine. |
| [`@karapax/vue`](./packages/vue) | Vue 3 adapter. Re-exports everything from `@karapax/core`. |

## Installation

```sh
# Vanilla TypeScript / JavaScript
pnpm add @karapax/core

# Vue 3 (requires vue ^3.5)
pnpm add @karapax/vue
```

Both packages ship as ESM only.

## Quick start

### Vanilla TypeScript

```ts
import { createDock, type IContentRenderer } from '@karapax/core';

class Panel implements IContentRenderer {
  readonly element = document.createElement('div');

  init() {
    this.element.textContent = 'Hello from Karapax';
  }
}

const api = createDock(document.getElementById('app')!, {
  createComponent: () => new Panel(),
});

api.addPanel({ id: 'editor', component: 'panel', title: 'Editor' });
api.addPanel({
  id: 'preview',
  component: 'panel',
  title: 'Preview',
  position: { referencePanel: 'editor', direction: 'right' },
});
```

The container needs a size. Karapax resizes itself automatically through a `ResizeObserver`. If you set `disableAutoResizing`, call `api.layout(width, height)` yourself.

### Vue 3

```vue
<script setup lang="ts">
import { DockVue, type DockReadyEvent } from '@karapax/vue';
import Editor from './Editor.vue';
import Sidebar from './Sidebar.vue';

function onReady({ api }: DockReadyEvent) {
  api.addPanel({ id: 'editor', component: 'editor', title: 'Editor' });
  api.addPanel({
    id: 'files',
    component: 'sidebar',
    title: 'Files',
    position: { referencePanel: 'editor', direction: 'left' },
  });
}
</script>

<template>
  <DockVue
    style="height: 100vh"
    :components="{ editor: Editor, sidebar: Sidebar }"
    @ready="onReady"
  />
</template>
```

Panel components get a `params` prop. Karapax renders them through Vue teleports, so they stay in your app's component tree and keep its provide/inject context.

## Core concepts

| Concept | What it is |
| --- | --- |
| **Panel** | A unit of content, rendered by your component. |
| **Group** | A tabbed container that holds one or more panels. |
| **Edge group** | A collapsible rail at the edge of the layout (`addEdgeGroup`). |
| **Tab group** | A named, colored set of tabs inside a group (`createTabGroup`). |
| **Theme** | A `DockTheme` object: class name, gaps, DnD overlay style, tab animation. |

### Saving and restoring layouts

```ts
api.onDidLayoutChange(() => {
  localStorage.setItem('layout', JSON.stringify(api.toJSON()));
});

const saved = localStorage.getItem('layout');
if (saved) api.fromJSON(JSON.parse(saved));
```

### Common API

The `DockApi` returned by `createDock` (or passed to the Vue `ready` event) includes:

- **Panels and groups:** `addPanel`, `removePanel`, `getPanel`, `addGroup`, `removeGroup`, `activePanel`, `activeGroup`
- **Layout:** `toJSON`, `fromJSON`, `clear`, `layout`, `focus`, `maximizeGroup`, `exitMaximizedGroup`
- **Edge groups:** `addEdgeGroup`, `setEdgeGroupVisible`, `removeEdgeGroup`
- **Tab groups:** `createTabGroup`, `addPanelToTabGroup`, `dissolveTabGroup`, `getTabGroups`
- **Events:** `onDidLayoutChange`, `onDidAddPanel`, `onDidRemovePanel`, `onDidActivePanelChange`, `onDidDrop`, `onWillDrop`, and more

For simpler layouts, use `createSplitview` and `createGridview`.

## Styling

Karapax is unstyled. It ships one structural stylesheet, `@karapax/core/structure.css`, and no themes. Style the layout with your own CSS, which can target Karapax's DOM structure and its `--kx-*` custom properties. Pass a `DockTheme` object to set a theme class name and layout behavior.

State is exposed as `data-*` attributes on the elements, such as `data-active` on the active group and tab, and `data-empty` on a group with no panels. Karapax draws nothing inside an empty group, so a placeholder is yours to add:

```css
.kx-groupview[data-empty] > .kx-content-container {
  display: grid;
  place-items: center;
}
.kx-groupview[data-empty] > .kx-content-container::before {
  content: 'Drop a tab here';
  opacity: 0.5;
}
```

For a component instead of CSS text, render into the empty group's `.kx-content-container` yourself.

## Development

This repository is a pnpm workspace.

**Requirements:** Node `^22.13.0 || >=24.0.0` and pnpm 12.

```sh
pnpm install
pnpm build       # build all packages
pnpm test        # run the test suites (Vitest)
pnpm typecheck   # type-check all workspaces
pnpm lint        # ESLint
```

```
packages/
  core/         @karapax/core, the layout engine
  vue/          @karapax/vue, the Vue 3 adapter
apps/
  website/      karapax.dev (Vite + Vue + Tailwind)
  playground/   Development sandbox
```

Run an app locally with `pnpm --filter @karapax/website dev` or `pnpm --filter @karapax/playground dev`.

## Acknowledgements

Karapax is a fork of [dockview](https://github.com/mathuo/dockview) v7.0.4 by mathuo, used under the MIT License. See [NOTICE](./NOTICE) for full provenance details.

## License

[MIT](./LICENSE) © Karapax contributors
