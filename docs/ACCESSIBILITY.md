# Accessibility

Target: **WCAG 2.2 level AA**, as a goal. This project has **not had a formal accessibility audit** and has **not been tested with screen readers**. What follows is what is implemented and what was measured, so you can judge for yourself.

## Implemented

- **Keyboard:** all controls are real `<button>`/`<input>` elements or carry correct ARIA roles; filter chips are `role="switch"` with `aria-pressed`; the timeline uses native range inputs with labels. The tour responds to `←` `→` `Space` `Esc`.
- **Focus:** a global `:focus-visible` outline (terracotta, 4.3:1 against the day background, above the 3:1 required for non-text indicators). A **skip link** ("Skip to source detail").
- **Dialogs:** the About panel moves focus in, traps Tab inside, marks the app behind it `inert`, closes on `Esc`, and returns focus to the control that opened it. The tour card is a non-modal dialog (the map must stay usable during a tour), so it traps Tab within its own controls only and does not claim `aria-modal`.
- **The chronology bars** are a mouse and touch shortcut; the two range sliders next to them are the keyboard and screen-reader route to the same choice. The "sources at this location" tree is a native `<details>` list of real buttons, so it works with the keyboard.
- **Motion:** `prefers-reduced-motion` zeroes the animation/transition durations and disables the tour's reveal animation.
- **Target size:** icon buttons are 42×42 px; filter chips, the panel close button and timeline slider handles are at least 24×24 px (WCAG 2.2 SC 2.5.8).
- **Language and structure:** `lang="en"`; a `<header>` and a labelled `<aside>` ("Source explorer") landmark; icon-only buttons carry `aria-label`s; the page has one `h1` once the loading screen (which has its own) is gone.
- **No raster images in the interface:** iconography is inline SVG (purely decorative SVG is hidden from assistive technology where marked).

## Colour contrast (measured from the actual stylesheet tokens)

| Element | Day | Night |
|---|---|---|
| Body secondary text / small labels (`--text-secondary`) | 6.52 : 1 | 8.29 : 1 |
| Links (`--c-link`) | 5.68 : 1 | 6.22 : 1 |
| Primary buttons (ivory on `--c-bronze-dark`, both themes) | 6.48 : 1 | 6.48 : 1 |
| Map credit text / links | 7.43 / 6.48 : 1 | 7.57 / 5.68 : 1 |

All pass AA for normal text (4.5 : 1). Two pre-release contrast failures (link colour and small labels) and one mis-themed button were found by measurement and fixed. If you change a colour token, **re-measure**; don't eyeball it.

## Known limitations

- **No `<main>` landmark**, and the skip link targets the source-detail panel rather than a main region. Wrapping the map/explorer in a `<main>` and pointing the skip link at it is a small, worthwhile fix that has not been made (it needs checking in a browser).
- **The map itself is visual.** Individual markers inside the map canvas are not focusable. The **Explore list** (which follows the same filters and search) and the detail panel are the keyboard- and screen-reader-accessible route to every source. MapLibre's own keyboard handling (arrow keys to pan, `+`/`-` to zoom when the map has focus) is left at its defaults.
- **Not verified with assistive technology** (NVDA, JAWS, VoiceOver, TalkBack). Treat screen-reader behaviour as untested.
- The day/night theme is chosen by the visitor, not detected from the operating system (`prefers-color-scheme`), and is not remembered between visits.
- Unit tests check structural accessibility properties (no inline handlers etc.) but there is no automated axe/Lighthouse run in CI yet.

## Reporting an issue

Please open an issue describing what you were doing, what you expected, and your browser and assistive technology.
