# Frontend Styling Guide

This is the project standard for new and updated frontend styling. Use the
existing blue-and-white design system; do not create a separate visual language
for an individual feature.

## Tailwind setup

- The project uses Tailwind CSS 4 with `@tailwindcss/vite` in `vite.config.js`.
- The CSS entry point is imported by `src/main.jsx`. `src/index.css` starts with
  `@import "tailwindcss";` and defines the design tokens with the CSS-first
  `@theme` syntax.
- There is no `tailwind.config.*` content-glob configuration. Tailwind 4
  discovers project sources automatically.
- Prefer Tailwind utility classes in JSX for new layout and component styling.
  Keep complete class names statically present in source. Avoid constructing
  fragments such as `` `bg-${color}-600` `` because production scanning cannot
  reliably discover those classes. For variants, use explicit maps of complete
  class strings, as `src/components/ui/Button.jsx` does.
- If a future source directory is outside automatic detection, register it
  explicitly with Tailwind's CSS `@source` directive rather than adding an
  incompatible legacy configuration.

## Design tokens

The shared tokens are declared in `src/index.css`; use their utility names rather
than introducing one-off semantic colors.

| Purpose | Existing tokens and values |
| --- | --- |
| Brand ramp | `brand-50` `#eff6ff`, `brand-100` `#dbeafe`, `brand-200` `#bfdbfe`, `brand-500` `#3b82f6`, `brand-600` `#2563eb`, `brand-700` `#1d4ed8`, `brand-950` `#172554` |
| Actions | `primary` `#2563eb`, `primary-hover` `#1d4ed8`, `secondary` `#0f172a`, `accent` `#6366f1` |
| Surfaces and text | `background` `#f8fafc`, `surface` `#ffffff`, `text-primary` `#0f172a`, `text-secondary` `#475569`, `text-muted` `#64748b`, `border` `#e2e8f0`, `divider` `#f1f5f9` |
| Status | `success` `#047857` / `success-soft` `#ecfdf5`; `warning` `#b45309` / `warning-soft` `#fffbeb`; `error` `#b91c1c` / `error-soft` `#fef2f2`; `information` `#1d4ed8` / `information-soft` `#eff6ff`; `disabled` `#64748b` / `disabled-soft` `#e2e8f0` |
| Typography | `font-sans` (Inter with system fallbacks), `font-mono` (system monospace fallbacks) |
| Radius | `rounded-sm` `0.5rem`, `rounded-md` `0.75rem`, `rounded-lg` `1rem`, `rounded-xl` `1.5rem`, `rounded-full` `9999px` |
| Shadows | `shadow-card`, `shadow-card-hover`, `shadow-soft`, `shadow-modal` |
| Spacing | `page-x` `1.5rem`, `section` `3.5rem`, `card` `1.5rem`, `grid` `1.25rem`, `form` `1rem` |

Use success for completed operations, warning for caution or low stock, error
for failures/destructive actions, and information for neutral guidance. Neutral
Tailwind shades are appropriate for supporting borders and surfaces; use the
semantic tokens when a color communicates meaning.

When a genuinely new semantic color is needed, add it to the CSS-first `@theme`
block in `src/index.css`, use it consistently in the affected components, and
update this guide. Do not add a one-off color token for a single element.

## Typography and layout

- The base font is the `font-sans` theme token. Shared hierarchy utilities are
  available as `.ds-page-title`, `.ds-section-title`, `.ds-subsection-title`,
  `.ds-card-title`, `.ds-body`, `.ds-secondary`, `.ds-muted`, `.ds-label`, and
  `.ds-meta` in `src/index.css`.
- Reuse `.ds-page` for the shared centered page width and responsive horizontal
  padding (up to 1200px wide, with mobile-first horizontal padding), and
  `.ds-section` for standard section separation where appropriate.
- The spacing tokens can be used as Tailwind spacing utilities, for example
  `px-page-x`, `mt-section`, `p-card`, `gap-grid`, and `gap-form`.
- Breakpoints are customized in `@theme`: `xs` 30rem, `sm` 40rem, `md` 48rem,
  `lg` 64rem, `xl` 75rem, and `2xl` 96rem. Use mobile-first classes and verify
  narrow layouts rather than only shrinking a desktop layout.

## Shared components and visual patterns

Use existing primitives from `src/components/ui/` when their behavior fits:

- `Button`: `primary`, `secondary`, `outline`, `ghost`, `danger`, and `success`
  variants; `sm`, `md`, and `lg` sizes. It supports `loading`, `disabled`,
  `type`, and `className`. Its default `type` is `button`; set `type="submit"`
  explicitly for form submission. Variants are explicit class maps: primary,
  secondary, and danger use shared `.ds-button-*` styles; other variants use
  complete utility strings. Class names are joined locally; there is no
  `clsx`/`tailwind-merge` dependency.
- `FormField`: input, textarea, select, checkbox, and radio controls with
  associated labels, optional description/error text, required indicators,
  and accessible description/error relationships. Use its `error` prop for
  validation feedback.
- `StatusBadge`: `success`, `warning`, `error`, `info`, and `neutral` variants.
- `AlertMessage`: `success`, `warning`, `error`, and `info` variants with
  status/live-region behavior.
- `EmptyState`: consistent icon, title, description, and action layout.

For cards, start with `.ds-card` and add `.ds-card-hover` only when the card is
interactive. Keep card actions and content aligned with the existing page
patterns; there is not currently a universal product-card component.

There is no shared table component. Use semantic `<table>` markup inside an
intentional responsive wrapper. Existing patterns include
`.compare-table-wrapper`, `.orders-table-wrapper`, and `.products-table-wrapper`;
allow horizontal scrolling for genuinely wide data and keep important actions
reachable on small screens. Do not let a wide table expand the document itself.

There is no general-purpose modal primitive. The activity-log detail dialog in
`src/admin/AdminActivityLogs.jsx` is the current dialog example: preserve its
dialog semantics, focus handling, keyboard operation, and responsive sizing
when maintaining it. New dialogs should be reusable only when more than one
feature needs the same behavior; do not duplicate a modal implementation
otherwise.

## Forms and interaction states

- Prefer `FormField` for labeled controls. Keep validation text next to the
  control and associate it through the component's `error`/description props.
- Use the shared `Button` variants instead of inventing new button colors or
  dimensions. Keep disabled and loading states distinguishable.
- Provide hover, focus-visible, active, selected, disabled, and error states as
  appropriate. Do not make hover the only way to discover an action.
- Global focus-visible outlines, disabled affordances, active feedback, and
  reduced-motion handling are defined in `src/index.css`. Preserve these rules;
  respect `prefers-reduced-motion` for new animations.
- Use semantic headings and landmarks, keyboard-operable controls, meaningful
  image alternatives, sufficient contrast, and non-color status cues.

## Custom CSS

Do not add a CSS file for ordinary spacing, color, typography, or responsive
layout. Prefer utilities and existing shared patterns. Use CSS when it has a
clear technical advantage, such as `@page`/`@media print` invoice behavior,
complex geometry, or a component-specific behavior that is awkward to express
and reuse with utilities. Put genuinely shared patterns in the existing
component layer in `src/index.css`; keep page-only rules out of global styles.
Use `@apply` sparingly for shared patterns, not as a substitute for JSX utility
classes.

The remaining route-specific stylesheet imports are:
`src/admin/Admin.css`, `src/pages/OrderDetails.css`, and
`src/components/OrderInvoice.css`. The wishlist, comparison, product-detail, and
order-history page stylesheets have been removed after their styles were moved
or confirmed absent. `src/index.css` contains shared rules and reusable legacy
page/component selectors, so inspect its selectors before removing or adding
rules there. `src/components/OrderInvoice.css` contains print rules. For new
styling, follow the Tailwind conventions above rather than extending these
legacy stylesheets; remove old rules only after confirming their selectors are
unused and their behavior is covered.

## Before finishing a UI change

1. Reuse tokens and shared UI components where appropriate.
2. Check keyboard focus, labels, error/disabled states, and reduced motion.
3. Inspect the result at mobile, tablet, and desktop widths; check for page
   overflow and usable tables/dialogs.
4. Run `npm run lint`, `npm run build`, the relevant tests, and
   `git diff --check`. Confirm new utility classes appear in the production
   build when adding conditional or less common variants.
