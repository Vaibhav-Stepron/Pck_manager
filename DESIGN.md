# PkgPilot Design System

Design language: **ClickUp-style** — light-first, flat, purple-accented productivity-SaaS UI,
adapted for a desktop application shell.

> This is a desktop app (Electron), not a web dashboard. ClickUp's actual sidebar is a dark,
> colour-coded tree of Spaces/Folders/Lists — this app has a fixed 6-item sidebar with no nesting,
> so it stays light and flat like the rest of the shell rather than copying that specific chrome.
> What carries over is the visual system: light surfaces, the periwinkle-purple brand accent, flat
> cards with hairline borders and short-throw shadows, pill badges, and no blur, glow, or gradient
> decoration anywhere.

---

## Philosophy

- Light theme first; dark is a flat counterpart, not the primary target
- Flat surfaces — separation comes from a `1px` border plus a soft, short shadow, never blur
- Colour is reserved for the brand accent and status (success/warning/danger/info), not decoration
- Small, consistent radii (`8px` controls and cards, `10px` panels) — squarer than a marketing site
- Rounded pill badges and buttons read as "product," not "landing page"
- Motion is short and functional: it confirms an action, it doesn't perform

---

## Color

All colors live as CSS custom properties in `src/renderer/src/styles/globals.css`. Components never
hardcode hex values; they use the Tailwind tokens mapped from those properties.

### Surfaces (light — primary)

| Token       | Value     | Use                           |
| ----------- | --------- | ------------------------------ |
| `base`      | `#F9F9FC` | App background                |
| `surface-1` | `#FFFFFF` | Cards, sidebar, title bar      |
| `surface-2` | `#F4F4F8` | Inputs, insets, section fill   |
| `surface-3` | `#EAEAF1` | Raised chips, hover fill       |
| `overlay`   | `rgb(23 23 32 / 0.45)` | Modal scrim (no blur) |

### Surfaces (dark)

| Token       | Value     |
| ----------- | --------- |
| `base`      | `#17171F` |
| `surface-1` | `#1E1E29` |
| `surface-2` | `#262631` |
| `surface-3` | `#2F2F3C` |

### Borders

| Token         | Light                     | Dark                       |
| ------------- | -------------------------- | --------------------------- |
| `subtle`      | `rgb(23 23 32 / 0.07)`     | `rgb(255 255 255 / 0.07)`  |
| `line`        | `rgb(23 23 32 / 0.12)`     | `rgb(255 255 255 / 0.11)`  |
| `line-strong` | `rgb(23 23 32 / 0.2)`      | `rgb(255 255 255 / 0.18)`  |

### Accent — periwinkle purple

| Token           | Light       | Dark        |
| --------------- | ----------- | ----------- |
| `accent`        | `#7B68EE`   | `#8B7CF6`   |
| `accent-strong` | `#6A56E0` (hover) | `#9C8FFF` (hover) |
| `accent-soft`   | `rgb(123 104 238 / 0.12)` | `rgb(139 124 246 / 0.16)` |
| `accent-ring`   | `rgb(123 104 238 / 0.32)` | `rgb(139 124 246 / 0.4)`  |

No gradient. The accent is a single flat colour throughout — buttons, active nav state, focus
rings, and the running-task indicator all use the same solid `accent`.

### Status

| Token     | Light     | Dark      |
| --------- | --------- | --------- |
| `success` | `#2FBD6A` | `#3ED686` |
| `warning` | `#F5A623` | `#FFC24B` |
| `danger`  | `#F2454B` | `#FF6B6F` |
| `info`    | `#3B82F6` | `#5B9DFF` |

### Text (light)

| Token         | Value     |
| ------------- | --------- |
| `primary`     | `#1B1F27` |
| `secondary`   | `#5D6472` |
| `muted`       | `#8A90A0` |
| `placeholder` | `#AEB3C1` |

### Package-manager brand accents

`npm` `#CB3837` · `yarn` `#2C8EBB` · `pnpm` `#D99400` (light) / `#FFC63D` (dark) · `bun` `#B3805E`
(light) / `#F0C9A8` (dark) · `deno` `#4A4A4A` (light) / `#D0D0D0` (dark)

---

## Typography

Font stack: `Inter`, then `system-ui`. Mono: `JetBrains Mono`, `SF Mono`.

| Role            | Size    | Weight | Notes                          |
| --------------- | ------- | ------ | ------------------------------ |
| Onboarding hero | 34px    | 700    | `-0.03em`, line-height `1.05`  |
| H1 (page)       | 22px    | 650    | `-0.02em`                      |
| H2 (section)    | 17px    | 600    |                                |
| H3 (card)       | 14px    | 600    |                                |
| Body            | 13.5px  | 400    | line-height `1.6`              |
| Small / meta    | 12px    | 500    |                                |
| Label / eyebrow | 11px    | 600    | uppercase, `0.08em` tracking   |
| Mono            | 12px    | 400    | logs, paths, versions          |

Body base is `calc(14px * var(--app-font-scale))` so the Settings font-scale control works.

---

## Spacing & radius

| Token          | Value  |
| -------------- | ------ |
| Page gutter    | 24px   |
| Section gap    | 24px   |
| Card padding   | 16px   |
| Panel padding  | 20px   |
| Grid gap       | 12–16px |
| `radius-card`  | 8px    |
| `radius-panel` | 10px   |
| `radius-control` (buttons, inputs) | 8px |
| Pill / badge   | 999px  |

Content max width: `1200px`, centered in wide windows. Radii are deliberately smaller and squarer
than a marketing-site aesthetic — ClickUp's product surfaces read as tools, not hero sections.

---

## Shadows

No blur, no glow. Separation is a `1px` border plus one of three flat, short-throw shadows.

| Token           | Light                                                        | Dark                        |
| --------------- | ------------------------------------------------------------- | ---------------------------- |
| `shadow-card`   | `0 1px 2px rgb(23 23 32 / .06)`                               | `0 1px 2px rgb(0 0 0 / .4)`  |
| `shadow-raised` | `0 4px 12px rgb(23 23 32 / .08), 0 1px 2px rgb(23 23 32 / .04)` | `0 6px 18px rgb(0 0 0 / .4)` |
| `shadow-float`  | `0 12px 32px rgb(23 23 32 / .14), 0 2px 6px rgb(23 23 32 / .06)` | `0 16px 40px rgb(0 0 0 / .5)` |

Hover on interactive cards: `translateY(-4px)` plus `shadow-raised` and an accent border — the lift
is the only "effect," no glow accompanies it.

---

## Motion

| Interaction       | Change                  | Duration | Ease                       |
| ------------------ | ------------------------ | -------- | --------------------------- |
| Page enter         | `opacity 0→1`, `y 12→0`   | 420ms    | `power3.out`                |
| Card stagger       | `opacity 0→1`, `y 40→0`   | 600ms    | `power3.out`, 70ms stagger  |
| Card hover         | `translateY(-4px)`        | 200ms    | ease-out                    |
| Sidebar indicator  | slide `top`/`height`      | 340ms    | `power3.out`                |
| Toast enter        | `opacity 0→1`, `x 24→0`   | 340ms    | `power3.out`                |
| Skeleton shimmer   | background sweep loop     | 1.8s     | linear, infinite            |
| Running-task dot   | `breathe` opacity+scale   | 2.4s     | ease-in-out, infinite       |

No decorative loops (no floating panels, no pulsing glow) — the only continuous animations are
functional: a shimmer for loading skeletons and a breathing dot for "something is running."

Everything respects `prefers-reduced-motion` and the app's own `data-reduced-motion` attribute,
which collapses all durations to ~0.

---

## Components

Primitives live in `src/renderer/src/components/ui/`.

### Button

- **Primary**: flat solid `accent`, white text, one-step darken on hover (`accent-strong`), no
  lift, no glow.
- **Secondary**: solid `surface-1` fill with a `line` border; hover fills `surface-2`.
- **Ghost**: no border, hover tints `surface-2`.
- **Outline**: transparent, border becomes accent on hover.
- **Danger / Success**: solid status fill.
- Sizes: `sm` 28px, `md` 32px, `lg` 40px.

### Card / Panel

Solid `surface-1` fill, `1px` subtle border, radius 8px (panel 10px), flat `shadow-card`.
`interactive` adds a `-4px` hover lift, accent border, and `shadow-raised`. Tones: `default`,
`accent`, `success`, `warning`, `danger` — tinted tones use the status's soft background instead of
`surface-1`.

### Input

Height 44px (`sm` 36px), radius 8px, `surface-2` fill, subtle border. Focus: accent border plus a
3px accent-soft ring. Checkboxes and toggles use solid `accent` when checked, no gradient.

### Badge

Pill, 11px semibold, soft status fill with matching text colour and a matching soft border.
`ManagerBadge` adds the brand dot.

### Progress

Track on `surface-2`, solid `accent` fill (no gradient), shimmer while loading, indeterminate sweep
when no total is known.

### Modal

Solid `surface-1` panel, radius 10px, `shadow-float`, plain `overlay` scrim (no backdrop blur).
Enters with `scale 0.97→1` + fade.

### Icons

Lucide, `1.5–2px` stroke, `16–18px` in dense UI, accent-tinted when active.

---

## App shell

```
┌───────────────────────────────────────────────┐
│ TitleBar — solid surface-1, 44px, drag region │
├──────────┬────────────────────────────────────┤
│ Sidebar  │ Page content (max 1200px, 24px pad)│
│ 248/68px │                                    │
│ solid    │ ────────────────────────────────── │
│          │ TaskDock — solid panel, bottom     │
└──────────┴────────────────────────────────────┘
```

- **TitleBar**: solid `surface-1`, bottom hairline border, no blur. Project name, version, git
  branch, running-task pill, theme cycle, window controls (non-macOS).
- **Sidebar**: solid `surface-1`, 248px expanded / 68px collapsed, sliding accent-soft indicator,
  solid accent logo mark, auto-collapses under 1080px.
- **Pages**: Dashboard, Package Manager, Dependencies, Scripts, Terminal, Settings.
- **TaskDock**: solid panel docked bottom-right with live progress for running commands.

---

## Responsive

The window is the viewport. Breakpoints are window widths.

| Width     | Behavior                                                 |
| --------- | ---------------------------------------------------------- |
| `<1080px` | Sidebar auto-collapses to icons                            |
| `<900px`  | Stat grids drop to 2 columns; split layouts stack           |
| `<720px`  | Single column; secondary metadata hidden; dock compresses   |

---

## Accessibility

- Contrast: body text ≥ 4.5:1, large text ≥ 3:1 against its surface.
- Visible focus ring on every interactive element (`2px` accent, `2px` offset).
- Icon-only controls require a `label` prop, rendered as `aria-label` and `title`.
- Status is never conveyed by colour alone — dots pair with text, progress pairs with percentages.
- Motion is fully suppressible.

Full WCAG conformance needs manual testing with assistive technology and expert review; this
document covers the design-level rules only.

---

## Design keywords

Flat · Light-first · Purple accent · Productivity SaaS · Pill badges · High contrast · Functional
motion
