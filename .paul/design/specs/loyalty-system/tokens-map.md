# Token map: one design-tokens.json for three surfaces

Companion to [loyalty-system.md](../loyalty-system.md), Detailed
Implementation Plan, `loyalty-admin/design-tokens.json`. It resolves review
findings S9-07 (token names collide) and S9-08 (token distribution).

**Sources read:**

*   `.paul/design/opendesign/shop-app/assets/theme.css` and `tokens.json`;
*   `.paul/design/opendesign/rep-app/assets/theme.css` and `tokens.json`;
*   `.paul/design/opendesign/admin/assets/theme.css` and `tokens.json`.

`theme.css` is the fuller source on each surface. `tokens.json` covers
colour, spacing, radius and type only. Where the two disagree on a name,
`theme.css` wins (each `DESIGN.md` says so).

**Scope:** light theme only for the first release. No dark values are defined
or tested.

## 1. Rules for the merged names

1.  **Tiers.** Tokens have three tiers:
    *   **Base values:** palette and scales.
    *   **Semantic tokens:** `color.*`, `space.*`, `radius.*`, `font.*`,
        `motion.*`, `size.*`, `z.*`.
    *   **Per-surface aliases:** the only tokens that differ between the
        admin and the apps.
2.  **Meaning, not appearance.** A name says what the token means. The old
    `color.primary` meant "tenant accent" in the apps and "ink button" in the
    admin. Both meanings stay, under separate names:
    *   `color.accent`: the tenant colour, everywhere.
    *   `color.action-primary`: the fill of the one primary button. It is an
        alias set per surface: `{color.accent}` in the apps and
        `{color.ink}` in the admin.
3.  **CSS output names.** Every CSS variable is the DTCG path with dots
    replaced by dashes, prefixed `--ls-` (for example `--ls-color-accent`).
    The old `--color-*`, `--c-*`, `--dur-*`, `--duration-*`, `--fs-*`,
    `--s-*` and `--r-*` names are retired. During the build, the screens in
    `opendesign/` are reference only and are not ported line by line.

## 2. Collisions and differing values

| # | Issue | Shop | Rep | Admin | Merged decision |
|---|---|---|---|---|---|
| C1 | `color.primary` means two things | accent `#b8336a` | accent `#b8336a` | ink `#141414` | `color.accent` = tenant colour; `color.ink` = `#141414`; `color.action-primary` is an alias per surface |
| C2 | Accent hover | `#9f2c5c` | `#a02c5c` | not defined | Derived from the tenant accent by section 3. Sample result `#a7205c` |
| C3 | Accent active | `#85244c` | `#87244d` | not defined | Derived. Sample result `#96054e` |
| C4 | Tint ink | `#6b1d3e` | `#6b1d3e` | not defined | Derived. Sample result `#58012c` |
| C5 | Tint | `#fdf2f7` | `#fdf2f7` | not defined | Derived. Sample result `#fff1f5` |
| C6 | Tint border | not defined | `#f1c9db` | not defined | Derived. Sample result `#f7c4d3`, used by both apps |
| C7 | Control border | `--color-border-strong` `#6b7280` | `--color-border-control` `#7d838d` | `--c-border-strong` `#c9c9c9` | `color.border-control` = `#6b7280` in both apps (4.83:1 on white, against 3.82:1 for `#7d838d`). The admin keeps `#c9c9c9` as `color.border-strong` (a divider, not a control edge) |
| C8 | Duration names | `--dur-fast` 150, `--dur-base` 240, `--dur-exit` 160 | `--duration-fast` 150, `--duration-base` 200, `--duration-exit` 130 | `--dur-fast` 150, `--dur` 200, `--dur-exit` 130 | `motion.duration.fast` 150ms, `.base` 200ms, `.exit` 130ms. The shop 240 and 160 are dropped, because two surfaces agree on 200 and 130 |
| C9 | Ease curves | out `0.2,0.8,0.2,1` | out `0.2,0,0,1` | out `0.2,0.7,0.3,1`, in `0.5,0,0.8,0.4` | `motion.ease.out` = `cubic-bezier(0.2, 0, 0, 1)`; `motion.ease.in` = `cubic-bezier(0.4, 0, 1, 1)` (shop and rep agree) |
| C10 | Heading name | `--text-heading` 24 | `--text-headline` 24 | `--fs-h1` 24 | `font.size.heading` 24px |
| C11 | Display size | `--text-display` 36 | `--text-display` 40 | `--fs-lead` 40 | `font.size.display` 40px. Shop screens move from 36 to 40 |
| C12 | Radius scale | control 8, card 12 | control 8, card 12 | control 6, card 8 | Per-surface aliases: `radius.control` and `radius.card` are 8 and 12 in the apps, 6 and 8 in the admin. `radius.bar` (4) and `radius.pill` (999) are shared |
| C13 | Positive green | `#247b50` | `#247b50` | `#2e7d32` | `color.positive` = `#247b50` everywhere (5.22:1 on white, against 5.13:1) |
| C14 | Muted text | `#5f6672` | `#5f6672` | `#6b6b6b` | Kept per surface: the admin is achromatic by design. `color.muted` is an alias |
| C15 | Neutrals | cool grey (`#f9fafb`, `#e5e7eb`, `#111827`) | same | pure grey (`#f8f8f8`, `#e6e6e6`, `#0a0a0a`) | Kept per surface as aliases of two neutral ramps, `neutral.cool.*` and `neutral.grey.*` |
| C16 | Target size | `--size-target` 44 | `--size-target` 48 | `--ctl-h` 40 | `size.target` 48px in both apps (shop moves from 44 to 48). The admin keeps `size.control` 40px (desktop pointer) |
| C17 | Icon sizes | 18, 22, 24, 32 | 18, 20, 24 | 14, 16, 20, 32 | `size.icon.xs` 14, `.sm` 16, `.md` 20, `.lg` 24, `.xl` 32. The shop's 18 and 22 move to 20 and 24; the rep's 18 moves to 20 |

## 3. Tenant ladder derivation (OKLCH)

A tenant supplies one hex. Every other accent token is derived from it in
OKLCH, keeping its hue H.

| Token | L | C | H |
|---|---|---|---|
| `color.accent` | tenant L | tenant C | tenant H |
| `color.accent-hover` | L minus 0.05 | tenant C | tenant H |
| `color.accent-active` | L minus 0.10 | tenant C | tenant H |
| `color.on-accent` | fixed `#ffffff` | | |
| `color.tint` | 0.97 | 0.02 | tenant H |
| `color.tint-ink` | 0.30 | min(tenant C, 0.12) | tenant H |
| `color.tint-border` | 0.87 | min(tenant C, 0.06) | tenant H |

**Out-of-range results.** A derived value outside sRGB is brought into range
by lowering C (L and H are kept), then rounded to hex.

**Required pairs.** Onboarding rejects an accent unless all three pass:

| Pair | Minimum |
|---|---|
| white text on `color.accent` | 4.5:1 |
| `color.accent` on white | 3:1 |
| `color.tint-ink` on `color.tint` | 4.5:1 |

Contrast between two colours is the same in both directions, so on a white
surface the first pair always decides the second. The 3:1 check is kept
because `color.accent` is also drawn on `color.tint` and the ground colours.

### Measured values

These were computed by
`C:/Users/Dell/AppData/Local/Temp/claude/345d7156b61f9d06/48a381ee-aa29-4063-9718-670a434910fb/scratchpad/tokens/ladder.mjs`.
It uses the WCAG 2.x relative luminance formula and the OKLab matrices. The
build must ship the same algorithm as `scripts/derive-ladder.mjs` and re-run
these numbers in CI.

| Accent | Hover | Active | Tint | Tint ink | Tint border | White on accent | Tint ink on tint | Accent on tint | Result |
|---|---|---|---|---|---|---|---|---|---|
| `#b8336a` (sample) | `#a7205c` | `#96054e` | `#fff1f5` | `#58012c` | `#f7c4d3` | 5.65:1 | 13.16:1 | 5.15:1 | pass |
| `#0f6b6b` (brand B) | `#075c5c` | `#044d4d` | `#e7faf9` | `#003636` | `#a6e1e0` | 6.30:1 | 12.30:1 | 5.83:1 | pass |
| `#2a4fc7` (brand C) | `#1e3fb6` | `#132ea5` | `#f1f5ff` | `#112669` | `#c2d4fd` | 6.90:1 | 12.79:1 | 6.33:1 | pass |
| `#f2a7c3` (failing example) | `#e197b3` | `#d088a4` | `#fff1f5` | `#501330` | `#f6c5d6` | 1.89:1 | 12.97:1 | 1.73:1 | rejected |

The same script measured white on the derived hover and active colours for
the sample: 6.99:1 and 8.65:1. Darker steps only raise white-text contrast,
so an accent that passes at rest also passes on hover and when pressed.

Other values the same script measured:

| Colour | Background | Ratio |
|---|---|---|
| `#6b7280` control border | white | 4.83:1 |
| `#6b7280` control border | `#f9fafb` | 4.63:1 |
| `#7d838d` (retired rep border) | white | 3.82:1 |
| `#5f6672` muted | `#f9fafb` | 5.54:1 |
| `#6b6b6b` admin muted | `#f8f8f8` | 5.02:1 |

The hand-picked hover values in the exported screens are also in range:
`#9f2c5c` measured 7.03:1 and `#a02c5c` measured 6.98:1. They are replaced by
derived values so that one rule serves every tenant.

## 4. Full name map

Values not listed in section 2 are equal across the surfaces that define
them. "n/a" means the surface does not define the token.

### Colour

| Merged DTCG name | Shop (CSS / DTCG) | Rep (CSS / DTCG) | Admin (CSS / DTCG) | Value |
|---|---|---|---|---|
| `color.accent` | `--color-accent` / `color.primary` | `--color-accent` / `color.primary` | `--c-accent` / `color.accent` | tenant (sample `#b8336a`) |
| `color.accent-hover` | `--color-accent-hover` / `color.primary-hover` | `--color-accent-hover` / `color.primary-hover` | n/a | derived (C2) |
| `color.accent-active` | `--color-accent-active` / `color.primary-active` | `--color-accent-active` / `color.primary-active` | n/a | derived (C3) |
| `color.on-accent` | `--color-on-accent` / `color.on-primary` | `--color-on-accent` / `color.on-primary` | n/a | `#ffffff` |
| `color.tint` | `--color-tint` / `color.tint` | `--color-tint` / `color.tint` | n/a | derived (C5) |
| `color.tint-ink` | `--color-tint-ink` / `color.tint-ink` | `--color-tint-ink` / `color.tint-ink` | n/a | derived (C4) |
| `color.tint-border` | n/a | `--color-tint-border` / `color.tint-border` | n/a | derived (C6) |
| `color.ink` | n/a | n/a | `--c-primary` / `color.primary` | `#141414` |
| `color.ink-hover` | n/a | n/a | `--c-primary-hover` / `color.primary-hover` | `#333333` |
| `color.ink-active` | n/a | n/a | `--c-primary-active` / `color.primary-active` | `#000000` |
| `color.on-ink` | n/a | n/a | `--c-on-primary` / `color.on-primary` | `#ffffff` |
| `color.action-primary` (alias) | `{color.accent}` | `{color.accent}` | `{color.ink}` | per surface |
| `color.action-primary-hover` (alias) | `{color.accent-hover}` | `{color.accent-hover}` | `{color.ink-hover}` | per surface |
| `color.action-primary-active` (alias) | `{color.accent-active}` | `{color.accent-active}` | `{color.ink-active}` | per surface |
| `color.on-action-primary` (alias) | `{color.on-accent}` | `{color.on-accent}` | `{color.on-ink}` | `#ffffff` |
| `color.action-secondary` | n/a | n/a | `--c-secondary` / `color.secondary` | `#e5e5e5` |
| `color.action-secondary-hover` | n/a | n/a | `--c-secondary-hover` / `color.secondary-hover` | `#d6d6d6` |
| `color.action-secondary-active` | n/a | n/a | `--c-secondary-active` | `#c7c7c7` |
| `color.on-action-secondary` | n/a | n/a | `--c-on-secondary` / `color.on-secondary` | `#0a0a0a` |
| `color.ground` | `--color-ground` / `color.ground` | same | `--c-ground` / `color.ground` | cool `#f9fafb`, grey `#f8f8f8` (C15) |
| `color.surface` | `--color-surface` | `--color-surface` | `--c-surface` | `#ffffff` |
| `color.raised` | `--color-raised` | `--color-raised` | `--c-raised` | cool `#f3f4f6`, grey `#eeeeee` (C15) |
| `color.border` | `--color-border` | `--color-border` | `--c-border` (also in `--hair`) | cool `#e5e7eb`, grey `#e6e6e6` (C15) |
| `color.border-control` | `--color-border-strong` / `color.border-strong` | `--color-border-control` / `color.border-control` | n/a | `#6b7280` (C7) |
| `color.border-strong` | n/a | n/a | `--c-border-strong` / `color.border-strong` | `#c9c9c9` |
| `color.rule` | n/a | n/a | `--c-rule` (also in `--hair-rule`) | `#f0f0f0` |
| `color.text` | `--color-text` | `--color-text` | `--c-text` | cool `#111827`, grey `#0a0a0a` (C15) |
| `color.text-2` | n/a | n/a | `--c-text-2` / `color.text-2` | `#3d3d3d` |
| `color.muted` | `--color-muted` | `--color-muted` | `--c-muted` | `#5f6672` apps, `#6b6b6b` admin (C14) |
| `color.on-inverse` | n/a | `--color-on-inverse` | n/a | `#ffffff` |
| `color.hover-overlay` | n/a | n/a | `--c-hover` | `#f4f4f4` |
| `color.selected` | n/a | n/a | `--c-selected` | `#eeeeee` |
| `color.focus` | n/a (uses accent) | n/a (uses accent) | `--c-focus` | apps `{color.accent}`, admin `#141414` |
| `color.scrim` | `--color-scrim` | n/a | `--c-scrim` | apps `rgba(17, 24, 39, 0.48)`, admin `rgba(10, 10, 10, 0.4)` |
| `color.positive` | `--color-positive` | `--color-positive` | `--c-positive` | `#247b50` (C13) |
| `color.negative` | `--color-negative` | `--color-negative` | `--c-negative` | `#c4242a` |
| `color.warning` | `--color-warning` | `--color-warning` | `--c-warning` | `#92400e` |
| `color.pill.positive.bg` / `.ink` | n/a | n/a | `--pill-pos-bg` / `--pill-pos-ink` | `#dcfae5` / `#04250e` |
| `color.pill.negative.bg` / `.ink` | n/a | n/a | `--pill-neg-bg` / `--pill-neg-ink` | `#ffedea` / `#831c1e` |
| `color.pill.warning.bg` / `.ink` | n/a | n/a | `--pill-warn-bg` / `--pill-warn-ink` | `#fffbeb` / `#92400e` |
| `color.pill.neutral.bg` / `.ink` | n/a | n/a | `--pill-neu-bg` / `--pill-neu-ink` | `#eeeeee` / `#3d3d3d` |
| `color.chart.current` | n/a | n/a | `{color.accent}` | tenant |
| `color.chart.prior` | n/a | n/a | `--c-series-prior` / `color.series-prior` | `#8f8f8f` |
| `color.track` | n/a | n/a | `--c-track` / `color.track` | `#eeeeee` |

### Type

| Merged DTCG name | Shop | Rep | Admin | Value |
|---|---|---|---|---|
| `font.family.base` | `--font-family` | `--font-family` | `--font` | `"Be Vietnam Pro", system-ui, -apple-system, "Segoe UI", sans-serif` |
| `font.size.display` | `--text-display` 36 | `--text-display` 40 | `--fs-lead` 40 | 40px (C11) |
| `font.size.heading` | `--text-heading` | `--text-headline` | `--fs-h1` | 24px (C10) |
| `font.size.title` | `--text-title` | `--text-title` | `--fs-xl` | 20px |
| `font.size.lead` | n/a | `--text-lead` | `--fs-lg` | 18px |
| `font.size.body` | `--text-body` | `--text-body` | `--fs-body` | 16px |
| `font.size.caption` | `--text-caption` | `--text-caption` | `--fs-sm` | 14px |
| `font.size.label` | n/a | n/a | `--fs-xs` | 13px (admin only) |
| `font.size.micro` | n/a | n/a | `--fs-2xs` | 12px (admin only, never body copy) |
| `font.weight.regular` / `.medium` / `.semibold` | `--weight-*` | `--weight-*` | `--w-regular`, `--w-medium`, `--w-strong` | 400 / 500 / 600 |
| `font.leading.body` | `--leading-body` | `--leading-body` | `--lh` | 1.5 |
| `font.leading.snug` | n/a | `--leading-snug` | n/a | 1.35 |
| `font.leading.tight` | `--leading-tight` 1.25 | `--leading-tight` 1.2 | `--lh-tight` 1.2 | 1.2 (shop moves from 1.25) |
| `font.feature.figures` | in DESIGN.md | in DESIGN.md | in DESIGN.md | `"tnum" 1` on every number |

### Space, radius, size, motion, layers

| Merged DTCG name | Shop | Rep | Admin | Value |
|---|---|---|---|---|
| `space.1` to `space.16` | `--space-*` / `spacing.*` | `--space-*` / `spacing.*` | `--s-*` / `spacing.*` | 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px |
| `radius.bar` | `--radius-bar` / `rounded.bar` | `--radius-track` / `rounded.track` | `--r-bar` / `rounded.bar` | 4px |
| `radius.control` (alias) | `--radius-control` | `--radius-control` | `--r-ctl` | apps 8px, admin 6px (C12) |
| `radius.card` (alias) | `--radius-card` | `--radius-card` | `--r-card` | apps 12px, admin 8px (C12) |
| `radius.pill` | `--radius-pill` / `rounded.full` | `--radius-pill` / `rounded.full` | n/a | 999px |
| `border.width.hairline` | `--border-hairline` | `--border-hairline` | inside `--hair` | 1px |
| `focus.width` | `--focus-width` | `--focus-ring-width` | n/a | 2px |
| `focus.offset` | n/a | `--focus-ring-offset` | n/a | 2px |
| `opacity.disabled` | `--opacity-disabled` | `--opacity-disabled` | n/a | 0.5 |
| `opacity.map-fill` / `opacity.accuracy` | n/a | `--opacity-map-fill` / `--opacity-accuracy` | n/a | 0.06 / 0.12 (rep check-in map) |
| `size.target` | `--size-target` 44 | `--size-target` 48 | n/a | 48px (C16) |
| `size.control` | `--size-control` 48 | n/a | `--ctl-h` 40, `--ctl-h-sm` 32 | apps 48px; admin 40px, small 32px |
| `size.tile` / `size.tile-sm` | `--size-tile` / `--size-tile-sm` | `--size-type-tile`, `--size-badge` | n/a | 40px / 28px; badge 32px |
| `size.tab-bar` | n/a | `--size-tab` | n/a | 56px |
| `size.progress` | n/a | `--size-progress` | n/a | 8px |
| `size.pill` | n/a | n/a | `--pill-h` | 24px |
| `size.icon.xs` to `.xl` | `--od-icon-size` 18, 22, 24, 32 | `--size-icon-xs`, `-sm`, `--size-icon` | `--icon-sm`, `-md`, `-lg`, `-xl` | 14, 16, 20, 24, 32 (C17) |
| `layout.sidebar` / `layout.rail` / `layout.queue` | n/a | n/a | `--sidebar-w` / `--rail-w` / `--queue-w` | 240 / 320 / 340 px |
| `layout.topbar` / `layout.page-max` / `layout.chart-h` | n/a | n/a | `--topbar-h` / `--page-max` / `--chart-h` | 64 / 1200 / 280 px |
| `motion.duration.fast` / `.base` / `.exit` / `.spin` | `--dur-*` | `--duration-*` | `--dur-fast`, `--dur`, `--dur-exit` | 150 / 200 / 130 / 900 ms (C8) |
| `motion.ease.out` / `.in` | `--ease-*` | `--ease-*` | `--ease-*` | see C9 |
| `z.sticky` / `z.popover` / `z.toast` | n/a | n/a | `--z-sticky` / `--z-pop` / `--z-toast` | 10 / 30 / 50 |

Two names are not tokens: `--od-icon-size` and `--od-rail-pad` are local to
the OpenDesign export, and the build does not carry them over.

## 5. Build and distribution

All of this lives in the `loyalty-admin` repository (decision D6: it owns the
tokens).

| File | Role |
|---|---|
| `design-tokens.json` | The single DTCG source. It holds three groups: base values, semantic tokens, and a `surface` group with an `admin` and an `app` alias set |
| `scripts/derive-ladder.mjs` | The section 3 algorithm. It is a pure function `deriveLadder(hex)` that returns the seven accent tokens and the three contrast results, and throws when a required pair fails. The API runs a copy of the same function at onboarding (`tenant-settings.service.ts`), and a shared test vector file keeps the two in step |
| `scripts/build-tokens.mjs` | Reads `design-tokens.json`. Writes `dist/css/admin.css` and `dist/css/app.css` (`:root` with `--ls-*` variables), `dist/ts/tokens.ts`, and `packages/loyalty_tokens/lib/tokens.dart` |
| `package.json` (`@loyalty/design-tokens`) | Private npm package for web: CSS files, `tokens.ts` and `derive-ladder.mjs`. It contains no Dart |
| `packages/loyalty_tokens/pubspec.yaml` | Dart package `loyalty_tokens`, with no dependencies beyond Flutter |
| `packages/loyalty_tokens/lib/tokens.dart` | Generated `LsTokens` constants (colours as `Color`, sizes as `double`, durations as `Duration`) and `LsTheme.light(accent: Color)`. That function runs the Dart port of `deriveLadder` at runtime for the tenant accent |
| `.github/workflows/tokens.yml` | On a `tokens-v*` tag it rebuilds, checks that `dist/` and `packages/loyalty_tokens/` match the committed files, runs the contrast vectors in section 3, and publishes the npm package |

**Flutter dependency.** Both apps declare it in `pubspec.yaml`:

```yaml
dependencies:
  loyalty_tokens:
    git:
      url: <loyalty-admin repository URL>
      path: packages/loyalty_tokens
      ref: tokens-v1.0.0
```

**Version rule.** A token change is released as a new `tokens-vX.Y.Z` tag. It
follows SemVer: renaming or removing a token is a major version, adding one is
a minor version, and a value change is a patch. The admin pins the npm
version, and each app pins the tag.

## 6. Delivering the tenant brand to clients

`GET /v1/me/memberships` returns one entry per linked brand:

```json
{
  "memberships": [
    {
      "membership_id": "uuid",
      "tenant_id": "uuid",
      "brand": {
        "app_name": "string",
        "logo_url": "https://...",
        "accent": "#b8336a"
      }
    }
  ]
}
```

*   **Only the accent hex is sent.** The client derives the ladder with the
    same function, so the API and the apps cannot disagree. The API has
    already rejected any accent that fails section 3, so a client never
    receives a failing colour.
*   **Brand switch.** The shop app and the rep app rebuild their theme with
    `LsTheme.light(accent: ...)`.
*   **Admin.** The admin sets `--ls-color-accent` and the six derived
    variables on `:root` for the active tenant, from the same response.
*   **Logo.** Served from object storage through a signed URL, with a
    1-hour cache.
