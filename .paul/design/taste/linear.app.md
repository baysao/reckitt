# Design Map

Source: https://linear.app (home page, 1440x900 viewport, captured 2026-11-14; one page analysed; screenshots: linear.app-viewport.jpeg, linear.app-mid.jpeg, linear.app-footer.jpeg)

## Spacing Scale
- Base unit: 4px
- Values by frequency: 8px (135), 4px (128), 6px (76), 12px (46), 10px (35), 24px (18), 2px (19), 48px (9)
- Optical exceptions: 11px, 14px, 19px; h1 and h2 margin-left -2px
- Section gap: ~224px (visible empty space between sections; no dividers)
- Side inset: ~80px at 1440px

## Font Hierarchy
- h1: 64px / 64px line-height, weight 510, letter-spacing -1.408px, Inter Variable
- h2: 48px / 48px, weight 510, letter-spacing -1.056px, Inter Variable
- h3: 20px / 26.6px, weight 590, letter-spacing -0.24px
- h4: 16px / 28px, weight 590
- body: 15px / 24px, weight 400
- UI labels: 13px, weight 510; small UI: 12px, weight 400 (most frequent size)
- Smallest: 11px, 10px
- Codes and IDs: Berkeley Mono, ~12px

## Color Palette
- Background: #08090A (64.4% of area)
- Panel: #0F1011 (20.5%)
- Raised panel: #161718
- Border: #2E2E32; inset ring #23252A
- Text primary: #F7F8F8; secondary: #D0D6E0; tertiary: #8A8F98; muted: #62666D (all tinted cool)
- Accent (status only): #F3CD00, under 1% of surface
- Decorative, not palette: #F79CE0 pink, rgba(0,255,5,0.1) green tint

## Image Ratios
- Hero product render: 1.79:1 (2560x1429, rendered full width 1440px)
- Avatars and icons: 1:1, rendered 14 to 16px

## Component Tokens
- Radius: 9999px (pill buttons), 12px (panels), 12px 12px 0 0 (attached frames), 9px (comment cards), 8px (small controls), 6px and 4px (chips, inline code)
- Nested radius: 12px frame containing 8 to 9px panels; pill icon buttons inside 8px toolbars
- Rings: rgba(255,255,255,0.08) 0 0 0 0.5px inset; rgba(255,255,255,0.05) 0 0 0 1px inset; #23252A 0 0 0 1px inset
- Shadows: rgba(0,0,0,0.2) 0 0 0 1px; rgba(0,0,0,0.25) 0 2px 32px (floating panels only, 5 nodes)
- Buttons: 13px, weight 400 or 510, padding 0 12px, radius 9999px or 8px; primary pair is light pill plus dark pill
- Grid: app frame 232px sidebar + 1072px content; footer 6 columns at ~224px pitch
- Motion: color, background, border-color, filter only; 100ms and 160ms; cubic-bezier(0.25, 0.46, 0.45, 0.94); prefers-reduced-motion respected; :focus-visible present

---

# Taste DNA

### Colour is reserved for state
- **Trigger**: When the designers decided where saturated colour goes on a near-black surface.
- **Decision**: Colour appears only on status glyphs ("In Progress" yellow, the starred item). The rejected alternative is the common one: a brand-coloured primary button, links and headings.
- **Reason**: In a working tool people scan for what changed or what is blocked. Colour spent on decoration stops pointing at problems.
- **Evidence**: accent #F3CD00 covers under 1% of the surface; buttons are a neutral light pill and dark pill; pink #F79CE0 and the green tint each stay under 5%.

### Hierarchy built from tone and weight
- **Trigger**: When dense lists and panels needed several levels of importance.
- **Decision**: 4 grey tones and 3 weights (400, 510, 590) of one family, over colour-coded sections, a second display typeface, or icon-heavy labels.
- **Reason**: A reader can rank rows in a 13px list at a glance only when the differences are tonal and consistent. Decorative differences compete with each other.
- **Evidence**: text tones #F7F8F8, #D0D6E0, #8A8F98 (192 nodes), #62666D (131 nodes); Inter Variable on 2,407 nodes; Berkeley Mono only for codes and IDs.

### Depth from hairlines, not shadow
- **Trigger**: When layering panels, windows and comment cards on a dark page.
- **Decision**: Layers are separated by 0.5 to 1px inset rings and three surface tones. Soft drop shadows, glow and glass blur were all available alternatives and were left out.
- **Reason**: On dark surfaces shadows vanish or turn muddy. A crisp edge tells the eye "new container" without pulling attention from the content.
- **Evidence**: rgba(255,255,255,0.08) 0.5px inset ring; surfaces #08090A, #0F1011, #161718; only 5 nodes use the 0 2px 32px float.

### Calm frame, dense contents
- **Trigger**: When showing a data-heavy product on a page meant to persuade.
- **Decision**: Real-scale app windows (12 to 13px text, 4 to 8px spacing) sit inside ~224px section gaps. The rejected options were shrinking the product into thumbnails or inflating it to marketing scale.
- **Reason**: People judge a tool by whether real-sized data looks manageable. The empty space around it reads as control.
- **Evidence**: ~224px section gap; 12px on 201 nodes and 13px on 139; spacing 8px x135 and 4px x128; app frame grid 232px + 1072px.
