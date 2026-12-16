# StatusCraft design system

## Direction
A monitoring **instrument**, not a generic SaaS dashboard. The person using it is an
on-call engineer asking "is anything broken, and what?" Answer that first.

- World: oscilloscope, heartbeat, signal lamps, graticule, ticker tape, seismograph paper.
- Feel: calm, precise, quiet until something is wrong.
- Signature: oscilloscope-style response **trace** per monitor that **flatlines red** on
  outage (`src/components/Trace.tsx`). Logo is the same heartbeat trace.

## Color (tokens in `src/app/globals.css`)
- Surfaces, one warm-graphite hue, small lightness steps:
  `--sc-canvas` → `--sc-panel` → `--sc-panel-raised`.
  Light mode: "seismograph paper" (#f7f6f0 / #fdfcf8).
- Text, four tiers: `--sc-ink`, `--sc-ink-soft`, `--sc-ink-faint`, `--sc-ink-ghost`.
- Rules: translucent `--sc-rule` (0.08 dark / 0.09 light), `--sc-rule-strong`, `--sc-graticule`.
- Signal lamps are the ONLY saturated colors: `--sc-signal-up` (phosphor green),
  `--sc-signal-warn` (amber), `--sc-signal-down` (alarm red), `--sc-signal-idle`.
  Washes for problem rows: `--sc-alarm-wash`, `--sc-warn-wash`.
- Color means status. Never decorative. Primary accent = phosphor (`signal` Mantine color).
- Mantine vars (`--mantine-color-body/text/dimmed/default-border`) are mapped to tokens;
  `theme.ts` replaces Mantine `dark` (graphite) and `gray` (warm paper) scales.

## Typography
- IBM Plex Sans (400/500/600) for UI, IBM Plex Mono (400/500) for readouts, URLs, labels.
- Scale ~1.25 from 14px: 11 · 12 · 13 · 14 · 16 · 22 · 28.
- Panel labels: mono 11px / 500 / uppercase / 0.06em tracking / `--sc-ink-faint`.
- Headline: 28px / 600 / -0.02em, `text-wrap: balance`.
- All numbers `tabular-nums`.

## Depth & spacing
- Depth strategy: **borders-as-rings only** (`box-shadow: 0 0 0 1px var(--sc-rule)`), no drop shadows.
- Sidebar and header share the canvas color, separated by a single rule.
- Base unit 4px. Page padding 32px (16px mobile), max width 1240px.
- Section gap 40px; header → readouts 28px.
- Radius: 6px controls, 10px panels.

## Focal pattern (Overview)
1. Eyebrow (mono label) → status dot (lg) + headline stating the system state.
2. Summary sentence naming the problem monitors.
3. Readout strip: one panel, 4 cells divided by inset rules (2×2 below md).
4. Monitor board grouped by severity: Needs attention → Operational → Paused.

## Component patterns
- **Readout cell**: 16px 20px pad · label (mono 11) · value 22px/600 tabular with `<small>` unit 14px faint · meta 12px soft.
- **Monitor row**: 12px 16px cells · problem rows get wash bg + 2px inset left edge in status color.
- **Trace**: 132×32 SVG, 3 graticule lines, 1.5px stroke, 2.25r beam dot; down = faint history + red flatline; paused = dashed idle.
- **Uptime tape**: 20px tall, 2px gap, 1px radius; healthy days at 0.42 opacity, bad days full strength.
- **Status dot**: 8px (12px lg); only `down` pulses (1.6s, respects reduced motion).
- **Nav link**: 34px h · 10px pad · 6px radius · 14px/500 soft; active = raised bg + inset rule ring.
- **Primary button (dark mode)**: phosphor fill with `--sc-canvas` text (override in globals.css;
  Mantine's autoContrast judges the light shade only).
- **Form panel** (`MonitorForm`): max 640px, panel ring, sections 20px pad divided by rules, each
  with a mono section label; units as mono `rightSection` (never `suffix`, which pollutes FormData);
  footer right-aligned: Cancel (default) + primary submit.
- **Page head** (sections like Monitors): mono eyebrow (e.g. "3 of 20 used") → 22px title; primary
  action right-aligned.
- **Row actions**: `...` ActionIcon (subtle, 32px) → Menu; destructive item red, opens a confirm Modal.
- **Auth screens**: 380px column, wordmark → mono eyebrow → 22px title → lede → panel (20px pad,
  10px radius, ring). Inputs inset: `--sc-canvas` fill on the panel. Errors: alarm wash + 2px red edge.

## Monitor page (`/dashboard/monitors/[id]`)
Focal pattern: breadcrumb eyebrow (`Monitors / <url>`, url keeps its case) → status dot (lg) +
name → state sentence (state word in status color, `<strong>`) → mono meta line (checked ·
interval · threshold · timeout). Edit (default button) + `...` menu right-aligned.
Then ONE filter row (range picker) scoping everything below: readouts → Response time →
Incidents → Latest checks. Sections 40px apart, each with title + mono meta on the right.

- **Range picker**: links (`?range=24h|7d|30d`, the URL is the state), segmented look:
  inset `--sc-canvas` track, 3px pad, 8px radius; options mono 12px/500, 48px min;
  selected = `--sc-panel-raised` + strong ring.
- **Response chart** (`ResponseChart`): the big Trace. 200px plot in a panel (20px pad).
  SVG stretched with `preserveAspectRatio="none"` + `vector-effect: non-scaling-stroke`;
  all text in HTML on top. Avg per bucket in phosphor 1.75px; no-answer buckets flatline
  red at the floor (2.25px); empty buckets are gaps. Graticule gridlines, y labels mono 11
  sitting on their lines at the left. The slow threshold is the ONLY dashed line (amber 50%),
  labelled on the left (new data lives on the right). Beam dot 7px with a panel-color ring.
  Status strip under it: 10px, worst result per bucket (healthy 0.32 opacity, slow/down
  full), 1px gaps, joined when > 120 cells. x labels on round local times (4h / midnight /
  every 5th day). Crosshair + tooltip (values lead bright, labels follow faint), arrow keys
  work, "View as table" disclosure holds the same numbers.
- **Times**: `<LocalTime>` renders UTC on the server, the viewer's timezone after hydration
  (`useHydrated`), so HTML always matches.
- **Incidents** = outages only (down). Slow responses show on the chart, not as incidents.

## Public status page (`/s/[slug]`)
Reader: an END USER of the customer's product, not an engineer. Plain words, no jargon,
no URLs or error text (they can leak internals). Same tokens and type; no app chrome.
- One 760px column, 56px top pad (32px mobile). Title 28/600 → description 15px soft.
- **Banner** (focal): panel, 20px 24px pad, 3px inset left edge in the overall status color,
  alarm/warn wash layered over the panel (`linear-gradient(wash, wash), panel`) when not up.
  Status dot lg + 22px/600 text ("All systems operational", "Partial outage", ...);
  "Updated 8s ago" mono 11 faint on the right.
- **Service rows**: name 15/500 + state word right (green/amber/red; faint for not
  monitored), uptime tape (90 days; last 30 on mobile, oldest marks hidden by CSS),
  foot row mono 11: "90 days ago · 99.95% over 90 days · Today".
- **Past incidents**: list rows, open ones with alarm wash + 3px red edge; times via LocalTime.
- Footer: "Powered by" + Wordmark, 12px faint, 0.8 opacity.

## Status page form
Reuses the monitor form panel. Address input has a mono `/s/` leftSection; slug follows the
title until edited by hand. Monitor checklist = inset well (`--sc-canvas`, strong ring),
48px rows: checkbox + name 14/500 + url mono 12 faint, rows divided by rules.

## Motion
- Hover transitions 120ms `--sc-ease-out` (cubic-bezier(0.23, 1, 0.32, 1)), color/opacity only.
- Motion is reserved for alarms.

## Alerts page (`/dashboard/alerts`)
Page head (eyebrow "Settings" → 22px title → lede), then the form panel, then "Recent alerts".

- **Settings panel**: the Form panel pattern. Sections = channels (Email, Webhook), each ending in
  a small `default` xs "Send test …" button (`formAction` inside the same form) with an inline
  result (13px; amber when refused, soft when queued). Footer: mono "Saved" in phosphor on the
  left, primary save on the right.
- **Email switch**: label 14/500 with the address in mono 13; description 13 faint.
- **Secrets**: masked `PasswordInput` (mono) + Copy (default) + Rotate (subtle gray), one row.
  Explanatory hint 12px faint, header names in mono 11.
- **Delivery history**: board table. Alert = `state` label (down red / recovered green / test
  neutral) + monitor name; Sent to = mono, channel word faint at 58px min; Result = Sent (soft) /
  Retrying (amber) / Failed (red, row gets alarm wash + edge) with the error in mono 12 faint below.
  Never show a full webhook URL (it's a credential): host only.
- **Live while pending**: `AutoRefresh` re-fetches every 3s while any row is pending (cap ~2 min).

## Alert email
Table layout, inline styles. 520px white card, 3px left edge in status color, mono 11 label
(DOWN / RECOVERED / TEST), 20px name, one-sentence lede, label/value facts (values mono), one dark
"Open in StatusCraft" button. Footer 12px gray with the settings link. Every value HTML-escaped.
