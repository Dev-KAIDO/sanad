# SANAD — Design System Specification

> **Design Direction:** Editorial Civic / Swiss Humanitarian Ledger
> **Locale & Direction:** Arabic-first (`lang="ar"`, `dir="rtl"`), seamless bi-directional support for IDs/codes/emails (`dir="ltr"`).
> **Quality Bar:** Authoritative, calm, trustworthy enterprise software — zero visual clutter, zero decorative bloat.

---

## 1. Design Principles

1. **Clarity over Decoration:** Every border, spacing step, badge, and motion serves comprehension and operational speed.
2. **Dignified Restraint:** No neon/purple gradients, no excessive glassmorphism, no generic dashboard template clones, no decorative fake charts.
3. **Arabic-First Craft:** Built natively in RTL using CSS logical properties (`ps-*`, `pe-*`, `ms-*`, `me-*`, `start-*`, `end-*`, `text-start`) — never patched with RTL overrides after the fact.
4. **Honest Controls:** No dead links, placeholder buttons, or simulated actions. If a module belongs to a future phase, it is clearly documented rather than disguised as an interactive button.
5. **Accessible by Default:** WCAG 2.1 AA minimum (`>= 4.5:1` normal text contrast, `>= 3:1` large text & UI controls), visible `:focus-visible` rings, semantic HTML, full keyboard operability, and `prefers-reduced-motion` support.

---

## 2. Color Tokens (OKLCH — Single Source of Truth)

We use **Deep Humanitarian Teal / Cedar** as the single restrained brand accent against warm alabaster/stone neutral surfaces.

| Token | OKLCH Value | Approx. Hex | Usage | Contrast Check |
|---|---|---|---|---|
| `--color-canvas` | `oklch(0.982 0.004 90)` | `#F7F6F2` | Application background | — |
| `--color-surface` | `oklch(1 0 0)` | `#FFFFFF` | Cards, tables, dialogs, sidebar | — |
| `--color-surface-subtle` | `oklch(0.962 0.006 90)` | `#F1F0EB` | Table headers, secondary panels | — |
| `--color-border` | `oklch(0.895 0.008 90)` | `#DEDCD5` | Hairline structural borders | — |
| `--color-border-strong` | `oklch(0.79 0.012 90)` | `#BCB9B0` | Focused/input rest borders | `>= 3:1` on surface (inputs) |
| `--color-ink` | `oklch(0.205 0.012 245)` | `#161A20` | Primary body & headings | `> 14:1` on surface |
| `--color-ink-secondary` | `oklch(0.41 0.015 245)` | `#464E59` | Descriptions, labels, secondary meta | `> 7.5:1` on surface |
| `--color-ink-muted` | `oklch(0.51 0.012 245)` | `#636A73` | Captions, placeholders, timestamps | `> 5.1:1` on surface |
| `--color-primary` | `oklch(0.40 0.088 182)` | `#125C58` | Primary actions, active nav, focus accent | `> 7.4:1` with white text |
| `--color-primary-hover` | `oklch(0.34 0.082 182)` | `#0D4A47` | Primary hover state | `> 9.5:1` with white text |
| `--color-primary-soft` | `oklch(0.948 0.018 182)` | `#E5F1EF` | Active nav surface, subtle brand badge | — |
| `--color-success` / `-soft` | `oklch(0.42 0.105 152)` / `oklch(0.955 0.024 152)` | `#1F6B43` / `#E7F5EC` | Healthy, active, verified | `> 6:1` |
| `--color-warning` / `-soft` | `oklch(0.46 0.115 70)` / `oklch(0.965 0.032 82)` | `#80530F` / `#FAF1DF` | Pending review, lockout, caution | `> 5.5:1` |
| `--color-danger` / `-soft` | `oklch(0.46 0.155 25)` / `oklch(0.955 0.022 25)` | `#A12622` / `#FAEAEA` | Destructive, denied, errors | `> 5.8:1` |
| `--color-info` / `-soft` | `oklch(0.43 0.095 245)` / `oklch(0.955 0.020 245)` | `#245582` / `#EBF1F8` | Informational notices, system tags | `> 6.2:1` |

Flutter mirrors these exact hex values in `apps/mobile/lib/core/theme/sanad_tokens.dart` so web and mobile feel unmistakably unified.

---

## 3. Typography

- **Primary Family (Web):** `IBM Plex Sans Arabic` (self-hosted via `@fontsource/ibm-plex-sans-arabic` — weights `400`, `500`, `600`, `700`). Works offline with zero CDN dependency.
- **Primary Family (Mobile):** System Arabic sans (`IBM Plex Sans Arabic` bundled or platform fallback documented in `apps/mobile/README.md`).
- **Monospace:** `ui-monospace, 'Cascadia Code', 'SFMono-Regular', monospace` for IDs, permission codes (`users:read`), API paths, and request IDs (`dir="ltr"`).
- **Scale:**
  - Page Title (`h1`): `1.5rem` (24px) / `font-semibold` / `line-height: 1.35`
  - Section Heading (`h2`): `1.125rem` (18px) / `font-semibold` / `line-height: 1.4`
  - Card Title (`h3`): `0.9375rem` (15px) / `font-semibold` / `line-height: 1.45`
  - Body: `0.875rem` (14px) / `font-normal` / `line-height: 1.65` (generous line-height for Arabic ascenders/descenders!)
  - Mobile inputs: `>= 16px` (`text-base md:text-sm`) to avoid iOS auto-zoom.
  - Caption / Table meta: `0.75rem` (12px) / `font-medium` / `line-height: 1.5`
- **Numerals:** Always apply `tabular-nums` on counts, dates, IDs, pagination, and numeric table columns.

---

## 4. Spacing, Radius & Elevation

- **Base grid:** `4px` spacing rhythm (`4, 8, 12, 16, 20, 24, 32, 40, 48px`).
- **Layout:**
  - Desktop sidebar (inline-start = right in RTL): `252px` fixed (`<aside>`), collapsing into an accessible slide-over drawer below `lg` (`1024px`).
  - Topbar height: `60px`, hairline bottom border (`border-b border-border`).
  - Content max-width: `1280px` (`max-w-7xl`), generous page padding (`p-4 sm:p-6 lg:p-8`).
- **Border Radius:** Restrained institutional radii (`--radius-sm: 6px`, `--radius-md: 8px`, `--radius-lg: 12px`, `--radius-full: 9999px`).
- **Elevation:** Flat-first surface hierarchy using crisp hairline borders (`1px`). Shadows reserved strictly for floating overlays (`dialog`, dropdowns, drawer): `0 12px 32px -8px oklch(0.2 0.01 245 / 0.14)`.

---

## 5. Icons, Motion & Interaction

- **Icons:** `lucide-react` (1.75px stroke, consistent sizes `16px` inline, `18px` nav, `20px` headers). Decorative icons carry `aria-hidden="true"`. Directional icons use `rtl:rotate-180`.
- **Motion:**
  - Micro-interactions (hover, active, focus): `150ms cubic-bezier(0, 0, 0.2, 1)`.
  - Drawers / dialogs / tabs: `220ms cubic-bezier(0, 0, 0.2, 1)`.
  - Animate **only** `transform` and `opacity` — never `transition: all` or `width`/`height` animations.
  - Honor `@media (prefers-reduced-motion: reduce)`.
- **Touch targets:** `>= 44×44px` on touch/mobile viewports; `>= 36px` standard control height on desktop (`h-9` / `h-10`).

---

## 6. Core Reusable Component Inventory (`apps/web/src/components/ui/`)

| Component | Purpose | Key Standards |
|---|---|---|
| `Button` | `primary`, `secondary`, `ghost`, `danger` + `sm`/`md`/`lg` + `loading` | Native `<button>`, focus ring, spinner preserves width |
| `Input` / `Select` / `Textarea` | Form controls | Clickable `<Label htmlFor>`, error state `aria-invalid`, `aria-describedby` |
| `Field` | Label + control + helper/error wrapper | Consistent spacing and inline validation |
| `Checkbox` | Accessible checkbox with full label hit target | No dead click zone |
| `Badge` | `neutral`, `primary`, `success`, `warning`, `danger`, `info` | Crisp semantic colors, optional `StatusDot` |
| `Card` | Header / Body / Footer surface container | Hairline border, zero decorative shadow |
| `Alert` | Inline `info`, `success`, `warning`, `danger` banners | `role="alert"` / `aria-live="polite"` |
| `Dialog` | Accessible modal dialog | Focus management, `Escape` close, `overscroll-behavior: contain`, backdrop |
| `DataTable` | Enterprise table wrapper | Sticky header, RTL alignment, `tabular-nums`, loading skeletons, empty state, responsive horizontal scroll |
| `Pagination` | Server-side pagination control | Disabled boundaries, Arabic count summary, RTL mirrored arrows |
| `Tabs` | Accessible tablist | `role="tablist"`, keyboard arrow navigation |
| `EmptyState` | Structured empty view | Icon, clear Arabic explanation, optional real CTA |
| `Skeleton` | Content-preserving loading placeholder | Subtly animated opacity, zero CLS |
| `Spinner` | Inline loading indicator | `aria-label` in Arabic |
| `CopyableCode` | Monospace LTR code/ID pill with copy action | Safe isolation (`dir="ltr"`), feedback state |
