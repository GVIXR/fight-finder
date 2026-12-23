# Design system — Fight Finder

Direction: dark-first, athletic, premium combat-sports identity. Custom design system, no UI
framework. Inspired by modern sport/fitness apps, but with an original visual language
(no copied brand marks).

## Principles

1. **Intensity without noise** — bold type and a strong accent, but calm surfaces and clear hierarchy.
2. **Status always visible** — pending/accepted/declined/waitlist/registered states use labels + colors
   (never color alone).
3. **Mobile-first** — designed at 360 px, comfortable at 560 px shell; tap targets >= 44 px.
4. **Fit is explainable** — match scores show component reasons/flags, not just a number.
5. **Calm in safety moments** — safety/blocking/acceptance screens use clear, non-alarmist copy.

## Tokens (`web/src/styles.css`)

- Colors: `--bg #0b0c10`, raised `#12141b`, surface `#161923`, surface-2 `#1c2030`,
  border `#262b3d`, text `#f2f3f7`, dim `#9aa1b5`, faint `#626a80`,
  accent `#ff4d3d` → deep `#c1121f` (gradient), ok `#3ddc84`, warn `#ffb347`, danger `#ff5d6c`.
- Typography: system stack (`Inter, Segoe UI, system-ui…`); display = 900 weight, uppercase,
  letter-spacing 0.04–0.12em; section titles 13 px 800 uppercase; body 15 px.
- Radius: 14 px cards, 9 px inputs/buttons, 999 px badges/chips.
- Spacing: 16 px page gutter; card padding 14 px; 8/12/16/24 rhythm.
- Shadow: `0 10px 30px rgba(0,0,0,0.45)` for toasts/modals only.
- Components: `.card`, `.card.clickable`, `.btn` (primary/ghost/danger/ok, sm), `.chip`/`.chip-row`,
  `.badge` (default/accent/ok/warn/danger), `.avatar` (md/lg), `.score-ring` (conic-gradient),
  `.modal` (bottom sheet on mobile), `.bubble`/`.chat-composer`, `.safety-note`, `.toast`,
  `.tab-bar` (fixed, safe-area inset), `.app-bar` (sticky).

## Layout & navigation

- Max shell width 560 px with side borders on wide screens (phone-like on desktop).
- Bottom tab bar (5 items): Discover, Match, Crew, Events, Profile — with icons + labels,
  active state in accent color. Chat page replaces the tab bar (full-screen conversation).
- Pages: sticky app bar with back/brand/actions; scrollable `.page` with bottom padding for the
  tab bar.

## Interaction & motion

- Subtle: card press scale (0.985), button press (0.97), modal slide-up (0.22 s), toast slide-up.
- No scrolling animations/parallax; respects reduced-motion by keeping motion minimal.
- Filters use chips (toggle) with result counts; empty states suggest relaxing filters.

## Accessibility & safety in UI

- Keyboard focusable controls; semantic labels on inputs; modal has role="dialog".
- Contrast: text on dark surfaces is high-contrast; status badges include text labels.
- Flow safeguards: sparring request requires a checked safety agreement; chat access is explained
  ("only accepted partners"); block/report buttons are adjacent to profiles and requests.
- Dangerous actions (end match, cancel registration, leave community, unblock) use confirm modals.