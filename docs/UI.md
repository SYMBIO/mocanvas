# The default UI

`<Mocanvas />` ships a small, opinionated interface: a toolbar, a zoom bar, a
style panel, an optional statistics chip, and the chrome the editor draws on the
canvas itself. All of it is optional and all of it is themeable from CSS.

## Loading the stylesheet

The theme is published as `@mocanvas/mocanvas/mocanvas.css` and your app
imports it:

```ts
import "@mocanvas/mocanvas/mocanvas.css"
```

The package's JavaScript entry does not import it. That is deliberate: Node has
no loader for `.css`, so a CSS import inside `dist/index.js` makes
`import "@mocanvas/mocanvas"` throw `ERR_UNKNOWN_FILE_EXTENSION` anywhere there
is no bundler — vitest, SSR, a plain script. Up to and including 4.0.2 it did,
and the emitted file was content-hashed (`dist/ui-4C5V5GYT.css`) so there was no
stable name to import instead. Both are fixed; the cost is this one line in your
app.

`<Canvas />` from `@mocanvas/editor` carries fallback values for the canvas
chrome tokens, so an editor mounted without the stylesheet still renders
legibly — but the toolbar, panels, menus and dialogs need it.

Source lives in `packages/mocanvas/src/ui/`:

| File | What it holds |
| --- | --- |
| `DefaultUi.tsx` | The toolbar, the zoom bar, the stats chip, and the `DefaultUi` wrapper |
| `StylePanel.tsx` | The style panel and `getStylePanelSections`, the rule for which rows appear |
| `icons.tsx` | The icon set: Phosphor artwork, our own drawings, the generated geo icons, and the aliases |
| `icons-phosphor.ts` | Generated — Phosphor path data. Re-run `pnpm icons:generate`, never edit |
| `overlays.tsx` | The shared tooltip and popover layers, and `placeNear` |
| `ui.css` | Every design token and every rule |
| `useKeyboardShortcuts.ts` | The default key bindings |

## Design tokens

Tokens are declared on `.mocanvas` (the editor container), on `.mocanvas-panel`,
and on `.mocanvas-layer` (the floating tooltip and popover, which sit outside the
panels in the DOM). Override any of them on `.mocanvas`, on a wrapper, or on a
single panel.

### Surfaces and colour

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--mocanvas-ui-panel` | `#ffffff` | `#1b1d22` | Panel, popover and picker background |
| `--mocanvas-ui-panel-border` | `#d6d9e0` | `#3c404a` | Panel hairline, dividers, group separators |
| `--mocanvas-ui-control` | `rgba(16,24,40,.06)` | `rgba(255,255,255,.08)` | Recessed background of a segmented button |
| `--mocanvas-ui-text` | `#16181d` | `#eceef3` | Icon and label colour |
| `--mocanvas-ui-muted` | `#5c6070` | `#a4a9b4` | Row labels, stats text |
| `--mocanvas-ui-accent` | `#2563eb` | `#6ea8fe` | Selected control, focus ring |
| `--mocanvas-ui-accent-fg` | `#ffffff` | `#0e1116` | Icon on an accent fill |
| `--mocanvas-ui-accent-soft` | 12% accent | 18% accent | Hover on a segmented button, open disclosure |
| `--mocanvas-ui-hover` | 6% ink | 9% white | Hover on a bare button |
| `--mocanvas-ui-active` | 13% ink | 18% white | Pointer-down on a bare button |
| `--mocanvas-ui-shadow` | — | — | Panel elevation |
| `--mocanvas-ui-tip-bg` / `-fg` / `-muted` | — | — | Tooltip pill, its label, its shortcut |

Every text-on-background pair is at or above 4.5:1 in both palettes. Measured on
the shipped values, the tightest are `accent` on a segmented control (4.58 light,
5.54 dark) and `muted` on the panel (6.25 light, 7.16 dark). Disabled controls
render at 35% opacity, which WCAG exempts.

### Metrics

| Token | Value | Meaning |
| --- | --- | --- |
| `--mocanvas-ui-btn` | `40px` | Every hit target — buttons, swatches, popover cells |
| `--mocanvas-ui-icon` | `20px` | Icon size inside a button |
| `--mocanvas-ui-gap` | `2px` | Gap between adjacent controls |
| `--mocanvas-ui-pad` | `4px` | Padding of a bar |
| `--mocanvas-ui-pad-lg` | `10px` | Padding of the style panel, gap between its groups |
| `--mocanvas-ui-inset` | `12px` | Distance from a panel to the viewport edge |
| `--mocanvas-ui-radius` / `-sm` | `12px` / `8px` | Panel radius / control radius |
| `--mocanvas-ui-dock` | `300px` | Width the bottom-left and bottom-right docks reserve beside the centred toolbar |
| `--mocanvas-ui-bottom-dock` | `62px` (`124px` under 1290px) | Height the bottom edge occupies; the style panel stops above it |
| `--mocanvas-ui-font` / `-mono` | system stacks | Panel type / stats chip |

`--mocanvas-ui-dock` is the mechanism that keeps the three bottom panels apart:
the toolbar is centred on the viewport but may not grow into the reservation, so
it wraps rather than collide. Shrink it if your zoom bar is narrower than the
default one.

### Canvas chrome

These are read by the editor's indicator layer (`Canvas.tsx`), not by the panels,
so they apply even with `hideUi`. They are deliberately **not** redefined for the
dark UI: the canvas keeps its own background, which does not follow
`prefers-color-scheme`.

| Token | Value | Used for |
| --- | --- | --- |
| `--mocanvas-selection` | `#2f6fe4` | Selection and hover outlines, handle strokes, brush border |
| `--mocanvas-selection-fg` | `#ffffff` | Fill behind a solid handle |
| `--mocanvas-brush-fill` | 12% selection | Brush rectangle interior |
| `--mocanvas-snap` | `#cf3fe0` | Snap lines and their end markers |

The two stroke colours clear 3:1 against a light canvas (`#f9fafb`: 4.45 and
3.69) and against a dark one (`#1b1d22`: 3.63 and 4.37). If you render a dark
canvas, swap `--mocanvas-selection-fg` for a dark value so handles stay filled
with the canvas colour rather than white.

Handles are drawn at 9px (corners), 6px (shape handles) and 5.5px (rotate) in
screen space, with a 1.5px stroke. Their hit radius is a separate editor
constant, `HANDLE_HIT_RADIUS` in `packages/editor/src/editor/selectionHandles.ts`.

## Where the icons come from

The set is 154 drawings plus 26 aliases, from three sources. Which one an icon
uses is decided by what the icon has to say.

| Source | Covers | Count |
| --- | --- | --- |
| [Phosphor Icons](https://phosphoricons.com) (MIT, `regular`) | Generic chrome: tools, history, alignment, distribution, text formatting, status, brands | 103 |
| Our own drawings | Anything describing *this* canvas: fill and dash styles, size steps, font families, text-alignment marks, arrowheads | 31 |
| The canvas geometry | The `geo-*` icons, generated from `getGeoGeometry` | 20 |

Phosphor's path data is inlined into `icons-phosphor.ts` by
`scripts/generate-phosphor-icons.mjs` (`pnpm icons:generate`). mocanvas takes no
runtime dependency on `@phosphor-icons/react` — that package is a devDependency
used only to run the generator, and the published bundle does not name it.
`NOTICE` carries the MIT notice we redistribute. Re-run the generator after
upgrading Phosphor, and review the diff: the map in the script is the only place
the correspondence is recorded.

Phosphor draws *filled* outlines on a 256 grid rather than strokes on ours, so
those are scaled into the same 24×24 box and painted with `fill`. The seam is
invisible at button sizes because Phosphor's `regular` weight is a 16/256
stroke — 1.5 on our grid, against our 1.75.

## Aliases

`ICON_ALIASES` maps a second spelling onto artwork that already exists, mostly
tldraw's names, so an app ported from it asks for a name that answers instead of
falling back to an initial: `tool-pointer` → `select`, `size-small` → `size-s`,
`horizontal-align-start` → `text-align-left`, and so on.

An alias never introduces a drawing. If two names should look different they
belong in `ICONS`, and the distinctness test enforces that — aliases are exempt
by construction, because sharing one drawing is the whole point.

`hasIcon(name)` reports whether the set answers to a name, alias included;
`resolveIconName(name)` maps an alias to the name that owns the artwork.

### Objects and text align differently

`align-left`, `align-center`, `align-right`, `align-top`, `align-bottom`,
`align-center-horizontal` and `align-center-vertical` align **objects** to each
other. `text-align-left`, `text-align-center` and `text-align-right` align
**text** within its box, and are what a shape label's horizontal alignment uses
(`horizontal-align-*` aliases onto them).

These were one set of names for both jobs until 4.9.0, which is why the align
menu used to show three ragged lines of text. A test asserts they never converge
again.

## Icon grid rules

The hand-drawn icons — everything that is not Phosphor — are original artwork on
a 24×24 viewBox, painted with `currentColor`.

- **Grid.** 24×24. Ink, stroke included, stays inside it.
- **Weight.** Stroke 1.75, round caps and joins. Only texture marks deviate and
  say so at the call site: the fill hatching (1.25), the dotted rule (2.6 with a
  zero-length dash, so the caps draw the dots), the mono rails (1.4).
- **Centring.** Ink is optically centred on (12, 12), within half a grid unit.
  The only exceptions are semantic: `valign-top` and `valign-bottom` sit high and
  low on purpose.
- **Extent.** The longest ink dimension lands between 16 and 18.25 units — about
  17.75 for a full-bleed form — so no icon reads heavier than its neighbour. The
  `size-*` ramp is exempt: its whole job is to differ in size.
- **Distinctness.** No two icons may draw the same artwork; `icons.test.tsx`
  enforces this. It is why the handwriting font is a script `a` rather than a
  fourth capital A, and why `oval` gets a wider box than `ellipse`.
- **Geo icons** are generated from `getGeoGeometry`, the same code the canvas
  draws with, so a toolbar button always matches the shape it creates. Each kind
  is fitted into the box `getGeoIconBox(kind)` returns: square at `GEO_BOX` (16)
  by default, and flatter or narrower for kinds whose name implies a proportion
  (`rectangle`, `oval`, the four arrows). The longest side is always `GEO_BOX`.
- **Arrowheads** share one shaft, drawn by the `SHAFT` helper, so the eight read
  as a family and the terminal is the only thing that changes between them.

`icons.test.tsx` checks what is checkable from the markup. The rest — whether an
icon reads heavier than its neighbour, whether two drawings are confusable — is
the gallery pass: `pnpm icons:gallery` renders every drawing to one page.

Render one with `<Icon name="select" size={20} />`. `size` sets the SVG's
attributes; buttons additionally take their icon size from `--mocanvas-ui-icon`,
so inline marks like the "mixed" badge keep the size they ask for.

## Keyboard shortcuts

Press `Ctrl+Shift+?` on macOS, Windows or Linux to open **Keyboard shortcuts**
in the default UI. The dialog reflects the current tool and action lists, host
overrides and read-only state. It is also available from the main menu.

The defaults follow Figma Design for common [tools](https://help.figma.com/hc/en-us/articles/360040450133-Shape-tools),
[frames](https://help.figma.com/hc/en-us/articles/360041539473-Frames-in-Figma-Design),
[selection](https://help.figma.com/hc/en-us/articles/360040449873-Select-layers-and-objects)
and [zoom](https://help.figma.com/hc/en-us/articles/360041065034-Adjust-your-zoom-and-view-options).
Use Command for `Mod` on macOS and Control on Windows or Linux. On Mac keyboards
`Alt` is Option.

| Task | Keys |
| --- | --- |
| Select, hand, rectangle, ellipse, text, line | `V`, `H`, `R`, `O`, `T`, `L` |
| Frame, arrow, pencil | `F` or `A`, `Shift+L`, `Shift+P` |
| Pan or zoom temporarily | Hold Space to drag, hold `Z` to click or drag a zoom box. Alt-click zooms out. |
| Reset zoom, fit all, fit selection | `Shift+0`, `Shift+1`, `Shift+2` |
| Next or previous sibling | `Tab`, `Shift+Tab` with a single layer selected |
| Enter a container or edit a label, select parent | `Enter`, `Shift+Enter` |
| Invert selection within a parent | `Mod+Shift+A` |
| Group, frame selection, ungroup or remove frame | `Mod+G`, `Mod+Alt+G`, `Mod+Shift+G` |
| Fit frame to content, lock or unlock | `Mod+Alt+Shift+R`, `Mod+Shift+L` |
| Move one layer down or up | `Mod+[`, `Mod+]` |
| Send to back or bring to front | `[`, `]` or add Command+Option on macOS and Ctrl+Shift on Windows |
| Align left, horizontal center, right | `Alt+A`, `Alt+H`, `Alt+D` |
| Align top, vertical center, bottom | `Alt+W`, `Alt+V`, `Alt+S` |
| Copy and paste supported styles and opacity within this editor | `Mod+Alt+C`, `Mod+Alt+V` |
| Copy a 2× PNG, place images or video | `Mod+Shift+C`, `Mod+Shift+K` |
| Set opacity | `5` sets 50%, `0` sets 100%, `00` sets 0%. Type two digits within 600 ms for an exact percentage. |
| Show or hide the UI | `Mod+\` |

The previous zoom bindings (`Mod+0/1/2`) and drawing keys (`D`, `P`, `B`) still
work. The keyboard handler leaves text input, composition and dialog events to
the active control. PNG copy needs clipboard write access. Placement uses the
editor's registered external file handler. The pack command uses mocanvas's
own packing algorithm. Figma-specific features such as Auto Layout and
components have no corresponding action here.

## Overriding the UI

### Turn it off

```tsx
<Mocanvas hideUi />
```

This drops the toolbar, zoom bar, style panel and stats chip. The stylesheet is
imported by your app, not by the component, so the canvas chrome tokens above
keep working. Default keyboard
shortcuts are wired by `<Mocanvas />` itself and are unaffected; call
`useKeyboardShortcuts(editor)` yourself if you build on `<Canvas />` directly.

### Replace the canvas chrome

```tsx
<Mocanvas components={{ Indicators: MyIndicators, Brush: MyBrush, Background: MyGrid }} />
```

`components` is forwarded to `<Canvas />`. `Indicators` draws selection and hover
outlines and handles, `Brush` the marquee, `Background` a layer behind the canvas.
Each receives `{ editor }` and renders into the SVG overlay (`Background` into a
plain DOM layer). Omit one to keep the default.

### Rebuild the panels

Compose your own from the exported parts:

```tsx
import { Mocanvas, Toolbar, ZoomBar, StylePanel, UiTooltip, Icon } from "mocanvas"

<Mocanvas hideUi>
  <Toolbar />
  <MyOwnInspector />
  <UiTooltip />
</Mocanvas>
```

`Toolbar`, `ZoomBar`, `StylePanel`, `DebugStats`, `Popover`, `UiTooltip`, `Icon`
and `TOOLBAR_GROUPS` are all exported. Children of `<Mocanvas>` render above the
canvas inside the editor container, so the tokens apply to them too.

### Restyle it

```css
.mocanvas {
  --mocanvas-ui-accent: #12b886;
  --mocanvas-ui-radius: 6px;
  --mocanvas-ui-btn: 44px;
  --mocanvas-selection: #12b886;
}
```

## The panels

### Toolbar — bottom centre

Tools in four groups separated by dividers: select and hand; draw and eraser; the
five common geo kinds plus a disclosure for the other fifteen; text, note, and
whichever of arrow, line and frame the app registered. Entries whose tool is not
registered disappear, so a cut-down `tools` prop yields a cut-down bar. The
active tool is `aria-pressed`; a geo button is pressed only when its own kind is
active. The disclosure opens a 5-column popover of the remaining kinds and is
itself marked pressed when one of them is active. The bar is centred on the
viewport, wraps to more rows rather than growing into the docks, and moves to a
row of its own below 1290px.

### Zoom bar — bottom left

Zoom out, the current percentage (a button that resets to 100%), zoom in, zoom to
fit, then a divider and undo/redo. Undo and redo are `disabled` when there is
nothing to undo or redo, at 35% opacity and without a tooltip.

### Style panel — top right

Appears when the selection carries at least one style, or when a drawing tool is
active with nothing selected. Rows are grouped, and separated by a hairline:

1. **Shape** — the geo kind, as one button showing the current shape that opens a
   20-cell popover.
2. **Colour** — the stroke colour, and the label colour when the selection can
   carry one; twelve swatches each, six to a row.
3. **Stroke and fill** — Fill, Dash and Size, four choices each.
4. **Text** — Font, then horizontal and vertical alignment sharing one row.
5. **Opacity** — a slider; only with a selection, since it edits shapes rather
   than a style.

Which rows appear is decided by `getStylePanelSections(editor)`, which reads
`editor.getSharedStyles()` for a selection and
`editor.getStylePropsForType(toolId)` otherwise. A selection of two lines
therefore shows Colour, Dash and Size and nothing else. A row whose selected
shapes disagree shows a dashed "mixed" badge beside its label. The panel scrolls
when it is taller than the space above the bottom dock, with a fade and a shadow
at whichever edge has more content behind it. Below 560px it spans the width and
is capped at 42% of the height.

### Statistics chip — bottom right

Shape counts, drawn versus culled, and milliseconds per frame. Toggled with
`Mod+Alt+D`, or with the `showStats` prop. It moves above the zoom bar below 560px.

### Tooltip and popover

Both are single, `position: fixed`, viewport-clamped layers (`overlays.tsx`).
A tooltip labels any element with `data-tooltip`, adding `data-shortcut` in a
muted weight; it appears after a 500ms rest, immediately on keyboard focus, sits
above its control so it never covers it, and flips below when there is no room.
`placeNear` does the arithmetic and is unit-tested. Popovers dismiss on outside
pointer-down and on Escape, which also returns focus to the button.

## States

| State | Bare button | Segmented button | Swatch |
| --- | --- | --- | --- |
| Rest | transparent | `--mocanvas-ui-control` | transparent |
| Hover | `--mocanvas-ui-hover` | `--mocanvas-ui-accent-soft` | `--mocanvas-ui-hover` |
| Pointer down | `--mocanvas-ui-active`, scaled 0.94 | as hover, scaled 0.94 | scaled 0.92 |
| Selected | accent fill, accent-fg icon | accent fill, accent-fg icon | double ring in accent |
| Selected + hover | accent fill plus an inset ring | same | same |
| Focus (keyboard) | 2px accent outline, 2px offset | same | same |
| Disabled | 35% opacity, no tooltip, default cursor | — | — |

The focus ring is offset by 2px so a ring of panel colour separates it from an
accent-filled button; without that gap, focus would be invisible on the active
tool. `prefers-reduced-motion` removes every transition.

## Pointer targets

Selection handles use a 24x24 px pointer target (`HANDLE_HIT_RADIUS = 12` in
`packages/editor/src/editor/selectionHandles.ts`), which is the WCAG 2.2
minimum. Two rules keep that from swallowing small shapes:

- Edge handles (top, right, bottom, left) only appear once that edge is at
  least `4 * HANDLE_HIT_RADIUS` long on screen; below that the two corners
  already cover the whole edge.
- On a selection smaller than six handles across, `getHandleHitRadius` scales
  the target down (never below 4 px) so the shape's interior stays draggable.

Both measure the *screen-space* edge lengths of the transformed corners, so a
rotated selection behaves the same as an upright one.
