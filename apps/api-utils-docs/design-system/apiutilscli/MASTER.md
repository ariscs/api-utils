# ApiUtilsCli Docs — MASTER design system
*Adapted from UI UX Pro Max for Developer Tool / CLI, dark-first, ink + green accent, adapted Starlight theme.*

## Deviations from raw UI UX Pro Max output
- Palette green `#22C55E` instead of amber for "run" / success semantics; AA deepened green `#15803D` on light backgrounds
- Dark default enforced via ThemeProvider override; light toggle kept and fully designed
- Splash pattern adapted from "FAQ/Documentation Landing" to Starlight native hero + terminal below; no invented FAQ/support CTA
- Logos: evolved `>_` mark (ink tile, green `>`, light `_`) replacing generic identity; favicon updated accordingly
- Pattern: whole-site CSS reskin (tokens + overrides) rather than one-off design system only

## Language
*Domain terms from root GLOSSARY.md are preserved unchanged:* ApiUtilsCli, Method, Environment, Configuration, Header, Detail, Match mapping, Header reference field, Miss report

## Tokens
```json
{
  "color": {
    "background": "#0F172A",
    "surface": "#1B2336",
    "foreground": "#F8FAFC",
    "accent": "#22C55E",
    "accentDark": "#15803D",
    "border": "#475569",
    "muted": "#94A3B8",
    "destructive": "#EF4444",
    "white": "#FFFFFF"
  },
  "typography": {
    "headingFont": "'IBM Plex Sans', sans-serif",
    "bodyFont": "'IBM Plex Sans', sans-serif",
    "monoFont": "'JetBrains Mono', ui-monospace, Menlo, Monaco, Consolas, 'Liberation Mono', monospace"
  },
  "spacing": {
    "contentWidth": "45rem",
    "contentPadX": "1rem",
    "contentGapY": "1rem"
  }
}
```

## Colour system
### Dark mode (default)
- `--sl-color-bg`: `#0F172A` — exact favicon tile
- `--sl-color-bg-surface`: `#1B2336` — card/panel base
- `--sl-color-text`: `#F8FAFC` — body copy
- `--sl-color-accent`: `#22C55E` — CTA, active states, success
- `--sl-color-accent-dark`: `#15803D` — green-on-light safe
- `--sl-color-border`: `#475569`
- `--sl-color-muted`: `#94A3B8`
- `--sl-color-destructive`: `#EF4444`

### Light mode (toggle)
- `--sl-color-bg`: `#0F172A` warm paper (set via CSS)
- `--sl-color-text`: warm ink
- Same accent/destructive mapping
- Grid removed; radial glow disabled

## Typography
- `--sl-font`: IBM Plex Sans (Google Fonts, `display=swap`)
- `--sl-font-mono`: JetBrains Mono (Google Fonts, `display=swap`)

## Starlight config override
- `customCss: ['./src/styles/custom.css']`
- `logo: { light: './src/assets/logo-light.svg', dark: './src/assets/logo-dark.svg' }` — two SVG assets (same `>_` mark, ink variant for light)
- `favicon: '/assets/logo-dark.svg'` — updated favicon
- ThemeProvider overrides enforcing dark-first
- Two-colour logo variants for light/dark mode toggle

## Layout
- Splash: native stacked hero (existing title/tagline/CTAs verbatim) → interactive terminal demo → 4-step flow (simplified, link to *How it works*) → quickstart strip → existing 5 explore cards restyled
- Interior: full CSS reskin — header/search, sidebar (mono uppercase group labels, accent active indicator), TOC, headings/links/tables/code blocks, callouts (note/tip/caution/danger restyled), pagination cards, inline code/comment

## Accessibility (UI UX Pro Max checklist)
- Contrast ≥ 4.5:1 everywhere (primary `#22C55E` on `#F8FAFC` = ~8:1; `#15803D` on `#FFFFFF` = 5.4:1; `#EF4444` on `#FFFFFF` = 5.2:1)
- Visible focus: `box-shadow: 0 0 0 2px var(--sl-color-accent)` on focusable elements
- Hover states: 150–300ms transitions, smooth, respects `prefers-reduced-motion`
- `prefers-reduced-motion`: terminal animation skipped; static text only
- Keyboard: `cursor-pointer` on all clickable elements; `tabindex` preserved
- Responsive: 375px, 768px, 1024px, 1440px breakpoints

## Version
v1.0.0 — initial persisted design system for ApiUtilsCli docs visual overhaul.
