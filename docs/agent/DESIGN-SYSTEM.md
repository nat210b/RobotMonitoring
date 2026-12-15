# Robot Monitoring Design System

This is the reference for the visual language and reusable UI in this project. The interactive examples live at [`/design`](../../app/design/page.tsx); shared styles and tokens live in [`app/globals.css`](../../app/globals.css), and reusable controls live in [`app/component/ui/`](../../app/component/ui/).

## Product identity

- Product: **Robot Monitoring** for the ****.
- Team: **CP-Innovation · AI Team**. Use the project signature assets and shared components in `app/component/signature/BrandMarks.tsx` for the team badge, theme-aware marks, and app icon.
- The team badge uses `public/badge-light.svg` / `public/badge-dark.svg`, follows the selected theme, and opens the developer credits modal.
- The shared app frame uses a compact header, flexible workspace, and pinned footer. Keep the main monitoring experience within one dynamic viewport (`100dvh`); allow inner panels to scroll when content exceeds their space.
- Footer credit format: `Developed by CP-Innovation · AI Team ({developerName}) ID: {appID} · v{package.version} | BuildID: {build_ID}`. The app icon is `public/app-icon.svg`.

## Visual direction

Use a futuristic operations HUD: cool cyan accents, dark or light layered surfaces, a faint technical grid, fine borders, restrained glow, and square geometry. Reserve glow for focus, active selection, and status emphasis. Keep text and controls readable over the background.

### Color tokens

All tokens are defined as `oklch(L% C H)` (see [`app/globals.css`](../../app/globals.css)); `color-mix()` throughout the stylesheet also interpolates `in oklch` to match. Three.js has no OKLCH parser, so any color that also feeds a three.js material (room/machine model colors, `ROOM_SECTIONS` colors in `floorPlan.ts`) is produced by the `oklch()` / `oklchCss()` helpers in [`app/lib/color.ts`](../../app/lib/color.ts) instead of a literal `oklch(...)` string — same math, just converted to a hex number/string three.js can read. A plain DOM/CSS color (no three.js involved) should always be a literal `oklch(...)` string.

| Token | Light | Dark / use |
| --- | --- | --- |
| `--brand` | `oklch(75.35% 0.139 232.7)` | Primary cyan accent in both themes |
| `--brand-hover` | `oklch(68.47% 0.148 237.3)` | Hover accent |
| `--brand-active` | `oklch(58.76% 0.139 242.0)` | Pressed accent |
| `--brand-soft` | `oklch(95.72% 0.022 230.5)` | Dark: `oklch(31.14% 0.066 246.6)`; selected and soft brand fills |
| `--on-brand` | `oklch(27.26% 0.057 240.8)` | Text on primary brand fill |
| `--background` | `oklch(100% 0 0)` | Dark: `oklch(19.74% 0.024 254.4)`; page backdrop |
| `--surface` | `oklch(100% 0 0)` | Dark: `oklch(24.42% 0.034 254.5)`; panels and controls |
| `--surface-2` | `oklch(97.83% 0.007 260.7)` | Dark: `oklch(28.00% 0.038 252.2)`; secondary panels |
| `--surface-3` | `oklch(95.70% 0.013 262.4)` | Dark: `oklch(32.09% 0.046 255.2)`; hover and nested surfaces |
| `--foreground` | `oklch(28.05% 0.031 252.7)` | Dark: `oklch(94.57% 0.008 236.6)`; primary text |
| `--muted` | `oklch(61.26% 0.019 215.5)` | Supporting text |
| `--border` | `oklch(87.43% 0.050 233.5)` | Dark: `oklch(45.60% 0.091 242.3)`; lines and dividers |
| `--success` | `oklch(62.71% 0.170 149.2)` | PASS state; dark text/dots may use `--success-light` (`oklch(72.27% 0.192 149.6)`, dark `oklch(80.03% 0.182 151.7)`) |
| `--danger` | `oklch(59.66% 0.182 24.5)` | FAIL state and destructive actions |
| `--warning` | `oklch(70.60% 0.151 71.9)` | Maintenance and caution |
| `--info` | `oklch(58.54% 0.204 277.1)` | Informational state |

Use semantic tokens (`text-danger`, `bg-success`, and `Badge` tones) instead of hard-coded status colors. Pair color with a visible label or icon: PASS is green, FAIL is red, and maintenance is amber.

### Theme and shape

- Support both light and dark themes. `app/component/settings/useSettings.ts` stores the choice and applies `data-theme` to the document root; follow the CSS token values rather than adding per-component theme overrides.
- When no explicit theme is set, CSS follows `prefers-color-scheme`.
- `--radius-card` and `--radius-control` are both `0px`. Keep cards, fields, badges, and buttons square; circular indicators such as status dots may stay round.
- Focus-visible controls use a 2px brand outline with 2px offset.

### Typography and layout

- Geist Sans is the interface font; Geist Mono is for IDs, timestamps, and technical values.
- Use `hud-title` for compact uppercase section labels. Use sentence case for explanatory text and action labels.
- The shared `Grid` / `Col` system is a responsive 12-column container grid with 480px, 720px, and 1024px container breakpoints. Prefer it for multi-column component examples and forms.
- At narrow widths, wrap header actions and stack panels. Keep the 3D room flexible; overlays should scroll internally and avoid pushing the canvas out of view.

## HUD surfaces and motion

- `.hud` gives panels a subtle tinted gradient, brand glow, and corner brackets.
- `.hud-glass` is the chamfered translucent treatment for timeline cards and overlays; retain readable contrast and clear boundaries.
- `.hud-bar` is for the app header/footer strips. `.hud-title` sets the tracked uppercase HUD label style.
- `.hud-success` and `.hud-danger` add green and red emphasis for PASS and FAIL results. A log card takes its status colour for its outline, tabs, dividers and picture frame.
- Use the shared motion tokens (`--ease`, `--duration-fast`, `--duration-base`, `--duration-slow`). Honor `prefers-reduced-motion`; the global stylesheet reduces transitions and disables the status pulse when requested.

## Component patterns

- Import shared primitives from `app/component/ui`: `Button`, `Badge`, `Card`, `Sidebar`, `Modal`, `Toggle`, `StatCard`, `Clock`, form controls, `DataTable`, charts, and layout helpers.
- Use `Button` variants `primary`, `secondary`, `ghost`, and `danger`; preserve built-in disabled, loading, and focus-visible behavior.
- Use semantic `Badge` tones: `success` for PASS, `danger` for FAIL, `warning` for MAINTAIN, and `brand` for selected/online metadata.
- `Card` provides optional title, description, actions, and footer. `Sidebar` is a docked panel with a scrolling body. `Modal` uses a native dialog and handles focus, Escape, and inert background behavior.
- `Toggle` is the on/off control (there is no checkbox): an angular HUD switch with `role="switch"`, a label, an optional hint, an ON/OFF readout, and sizes `md` and `sm` (dense lists). Disabled toggles fade and cannot be pressed.
- `Modal` also takes `width` and `height` (Tailwind class literals; default width `w-[26rem]`, height up to 80% of the screen) and a `footer` pinned under the scrolling body for actions and status. It keeps a 1rem margin plus the device safe area on every side. Use it for confirmations too, not the browser's `confirm()`.
- `StatCard` shows a spaced-out label over a large glowing number, tones `brand`, `success`, `danger`, `warning`; use it for PASS / FAIL counts. `size="sm"` fits four across a side bar. A zoomed section's machine list shows Total / Pass / Fail / Yield per machine, the yield coloured by `app/lib/yieldTone.ts` (red below 95 %, amber 95–97.99 %, green 98 %+ by default; the two fail-% limits are edited in Settings → Setup, `YieldSetupModal`; the dashed target line on the chart sits at the green limit). `.hud-warning` is the amber counterpart of `.hud-success` / `.hud-danger`.
- `Slideshow` loops pictures with jump cuts (no slide or fade), with Play / Pause and numbered step buttons; a single picture shows without controls, and it starts paused under `prefers-reduced-motion`. A zoomed section uses it for its part's production step images.
- `SortableList` is a vertical list reordered by dragging: press and drag a row (mouse / pen; its buttons stay clickable) or its grip handle (touch). While a row is held, the others slide out of its way and a dashed brand outline shows the space it will drop into; Escape cancels. From the keyboard, the focused grip moves its row with the up / down arrow keys, so rows need no move buttons. Section machine order and production step images use it.
- `Clock` is the live HUD clock (24-hour time, English date). It renders empty until mounted, so it never reads the time during render; do the same for any time-based UI to avoid prerender errors.
- Keep controls labeled, keyboard-operable, and supplied with accessible names. Do not rely on color alone to communicate robot state.
- Use `lucide-react` for icons (e.g. `<Settings size={16} aria-hidden />`) instead of hand-drawn inline SVG, so icons stay visually consistent; add an `aria-label`/`title` on the button when the icon is the only content. `StatusIcon` (power-off / warning) stays a bespoke illustrated SVG — it is a styled status badge, not a plain icon.

## Machine visualization

The combined-room view and assembly previews use Three.js. Reuse the existing machine components and room layout data; do not approximate calibrated machine positions or dimensions with decorative substitutes. Keep camera controls and machine overlays usable at responsive sizes.

A machine that is off has a red floor in the combined room and its animation stops. It also carries a small warning icon (on `/`, `/show` and `/sample`; hidden while zoomed into a section or machine), and selecting it opens a box up and to the right saying why it is off.

## Keep this guide accurate

When changing shared tokens or component patterns, update this document and the `/design` examples together. Treat `app/globals.css` and the reusable component implementations as the source of truth for exact values and behavior.
