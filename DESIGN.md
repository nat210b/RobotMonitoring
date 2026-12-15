# Robot Monitoring: Component Catalog

A map of every component in the project: what it is for, where it lives and its main props. For colors, tokens, theme, shape, typography and HUD styling see [docs/agent/DESIGN-SYSTEM.md](docs/agent/DESIGN-SYSTEM.md); live examples of the UI kit are at the `/design` route ([app/design/page.tsx](app/design/page.tsx)). This file does not repeat those rules.

**Rule of thumb:** compose from `app/component/ui` first. If a generic part is missing, add it to the kit, then use it (see [CODING-STANDARDS.md](docs/agent/CODING-STANDARDS.md)). Prop lists below are the main ones; the component file is the source of truth.

## Where things live

| Folder | Holds |
| --- | --- |
| `app/component/ui/` | Generic UI kit, imported from `app/component/ui` (no robot knowledge) |
| `app/component/room/` | The 3D room, its data (`floorPlan.ts`) and the main workspace screen |
| `app/component/robot/` | Side bars, forms and panels for robots, sections and the status log |
| `app/component/machine/` | The shared Three.js viewer and one folder per machine assembly |
| `app/component/settings/` | Settings drawer, theme / view settings hook, yield setup |
| `app/component/signature/` | CP-Innovation branding marks and splash |

Routes using them: `/` (main screen), `/show` (presentation, read-only), `/sample` (main screen with a simulated status log), `/design` (kit preview).

## UI kit (`app/component/ui`)

### Actions and status

| Component | Use it for | Main props |
| --- | --- | --- |
| `Button` | Every action. `buttonClass()` gives the same look to a link | `variant` primary / secondary / ghost / danger, `size` sm / md / lg, `loading`, `fullWidth` |
| `Badge` | Small status pill | `tone` brand / success / neutral / danger / warning / info |
| `StatCard` | Large glowing number (PASS / FAIL counts) | `label`, `value`, `tone` brand / success / danger / warning, `size` md / sm |
| `StatusIcon` | Illustrated power-off / warning marker | `kind` `"power-off"` or `"warning"` |
| `Clock` | Live HUD clock; renders empty until mounted | `className` |

### Containers and layout

| Component | Use it for | Main props |
| --- | --- | --- |
| `Card` | Titled content block | `title`, `description`, `actions`, `footer`, `padded`, `compact` |
| `Sidebar` / `SidebarItem` | Docked side panel with scrolling body; selectable list row inside it | `title`, `description`, `actions`, `footer`, `side` left / right. Item: `label`, `meta`, `trailing`, `active` |
| `Modal` | Dialogs and confirmations (never `confirm()` / `alert()`) | `open`, `onClose`, `title`, `description`, `footer`, `width`, `height` |
| `ZoomModal` | Dialog that expands out of a preview and shrinks back | `open`, `onClose`, `originRef`, `title` |
| `Grid` / `Col` | 12-column responsive grid | `Grid`: `gap`. `Col`: `span`, `sm`, `md`, `lg` (1-12) |

### Form controls

| Component | Use it for | Main props |
| --- | --- | --- |
| `Input` / `Textarea` | Text fields with label, hint and error | `label`, `hint`, `error`, plus native props |
| `Select` | Dropdown | `options` (`value`, `label`, `disabled`) |
| `DatePicker` | Native date (and time) input, themed | `label`, `hint`, `error`, `min`, `max`, `withTime` |
| `Toggle` | On / off switch (there is no checkbox) | `checked`, `onChange`, `label`, `hint`, `size` md / sm |
| `Selector` | Segmented single choice (ISO / TOP / Free, time ranges) | `value`, `options`, `onChange`, `ariaLabel` |
| `OptionCard` | Selectable tile in settings grids | `selected`, `icon`, `label`, `preview` |
| `Field` | Shared label / hint / error wrapper; `controlClass` is the shared control look | Used by the controls above; use it when building a new control |

### Data display

| Component | Use it for | Main props |
| --- | --- | --- |
| `DataTable<T>` | Sortable, paged table | `columns` (`key`, `header`, `cell`, `sortValue`, `align`), `data`, `rowKey`, `pageSize`, `compact`, `onRowClick` |
| `Pagination` | Page buttons | `page` (1-based), `pageCount`, `onPageChange`, `size` md / sm |
| `DonutChart` | Ring with a centre label | `segments` (`label`, `value`, `color`), `size`, `thickness`, `children` |
| `BarChart` | Stacked horizontal or vertical bars | `labels`, `series` (`label`, `data`, `color`), `vertical`, `fill`, `line`, `height` |
| `Slideshow` | Looping jump-cut pictures with Play / Pause and step buttons | `label`, `slides` (`key`, `src`, `alt`), `intervalMs`, `onSlideClick` |
| `SortableList<T>` | List reordered by drag, or by the arrow keys on a focused grip | `items`, `getKey`, `getLabel`, `onReorder`, `renderItem`, `disabled` |
| `MiddleTruncate` | One line cut in the middle so endings (unit numbers) stay visible | `text` |

### Helpers

| Helper | Purpose |
| --- | --- |
| `cn` | Joins class names |
| `useDismiss(onDismiss, enabled)` | Closes a drawer / popover on outside press or Escape. Mark its toggle button `data-dismiss-ignore` |
| `usePresence(open, ms)` | Keeps a panel mounted while its exit animation plays: returns `mounted` and `visible` |
| `chartTheme` (`resolveColor`, `useThemeVersion`) | Resolves CSS variables for canvas charts and redraws them when the theme changes |

## Room (`app/component/room`)

| Component | Role |
| --- | --- |
| `RoomWorkspace` | The whole main screen: 3D room, overview, side bars, status log, controls row, settings drawer. Props: `presentation` (read-only `/show`), `sample` (`/sample`), `buildInfo` |
| `Room` (`room.tsx`) | The 3D combined room. Props: `fill`, `view`, `lockRotation`, `idleRotateMs`, `selectedId`, `badges`, `lamps`, `offIds`, `zoneAlerts`, `focusZoneId`, `focusMachineId`, `onSelect`, `onZoneSelect`. Wraps `MachineViewer` |
| `MachineOverview` | Left panel: PASS / FAIL chart and the ON / OFF machine table |
| `PanoramaViewer` | Full 360° video viewer with hand-placed hotspots to other points |

Data and helpers (no JSX): `floorPlan.ts` holds `ROOM_LAYOUT` (every machine's id, type and position), `ROOM_SECTIONS` (the sections and their machine ids) and `MACHINE_IDS`. `model.ts` builds the room's Three.js scene, `agv.ts` the moving AGV, `thumbnail.ts` renders cached machine thumbnails.

## Robot panels (`app/component/robot`)

| Component | Role |
| --- | --- |
| `RobotSidebar` | Left side bar while one machine is selected; wraps `RobotForm` |
| `RobotForm` | Edit a machine's robot record: ID, name, status, description, remark, order in its section |
| `SectionSidebar` | Left side bar while a section is zoomed: video, yield chart, machine list with Total / Pass / Fail / Yield, step images, 360° points |
| `RobotStatusLog` | Right-hand timeline of inspection results (newest first, capped with "show more") |
| `StatusLogForm` | Dialog to generate status log entries |
| `RobotStatusBadge` | PASS / FAIL / MAINTAIN pill; "Not set" when no robot record |
| `RobotVideo` | A machine's video: YouTube embed or a looping muted file |
| `MachineVideoPanel` | Upload / replace / remove the video of a machine type or section, with enlarge |
| `SectionImagePanel` | A section's production step pictures: slideshow, add / replace / reorder / remove |
| `SectionPanoramaPanel` | A section's 360° video points: add / replace / remove, open the viewer |

The three upload panels take `readOnly` for the presentation route and share `uploadFile` (`app/lib/upload.ts`).

## Machines (`app/component/machine`)

`MachineViewer` is the one Three.js viewer (renderer, camera controls, selection, badges, zones, fly-to). The room and every assembly preview use it, passing a `create` function that builds the model. Each assembly folder has a `model.ts` (geometry and motion) and an `index.tsx` wrapper with `height`, `animate`, `autoRotate`, `className`:

`FeedRollerGearClusterAssembly`, `LeftTransmissionAssembly`, `PadElastomerAssembly`, `PhotoTrayAssembly`, `PickArmAssembly1`, `PickArmAssembly2`, `PickDriveAssembly`, `PillarSidePlateLeftAssembly`, `PulleyTurnaroundAssembly`, `UpgAssembly`. Shared pieces are in `parts.ts`.

Follow [THREEJS-GUIDELINES.md](docs/agent/THREEJS-GUIDELINES.md) for any change here (dispose resources, keep calibrated dimensions).

## Settings (`app/component/settings`)

| Component | Role |
| --- | --- |
| `SettingsPanel` | Right drawer: theme, view options, version / Build ID, opens Setup |
| `YieldSetupModal` | Edit the yield fail-% limits (red / amber / green) used by `app/lib/yieldTone.ts` |
| `useSettings` | Settings state, saved to `localStorage` and applied to `<html data-theme>` |
| `FullscreenOnFirstClick` | Enters fullscreen on the first click |

## Branding (`app/component/signature`)

| Component | Role |
| --- | --- |
| `AppIcon`, `TeamBadge`, `BrandLogo` (`BrandMarks.tsx`) | App icon, theme-aware "Built by AI Team" badge, wide CP-Innovation logo. Source of truth for the signature |
| `CpaiSplash` / `markAppReady` | Start-up splash and the call that dismisses it |
| `Signature` (`SignatureKit`) | Loads the signature kit's CSS and script |

## Adding or changing a component

1. Look for an existing one here and in `app/component/ui` first.
2. Generic and reusable: put it in `ui/`, export it from `ui/index.ts`, add an example to `/design`.
3. Use semantic tokens, support both themes, keep it keyboard-operable and labeled.
4. Update this file and [DESIGN-SYSTEM.md](docs/agent/DESIGN-SYSTEM.md) when a shared component or token changes.
