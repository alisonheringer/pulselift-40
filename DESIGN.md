---
name: PulseLift 40
description: Offline-first OLED telemetry instrument for strength, cardio, and bioimpedance evolution
colors:
  oled-black: "#000000"
  card-surface: "#1C1C1E"
  card-elevated: "#242426"
  input-surface: "#2C2C2E"
  border-hairline: "#38383A"
  ink-primary: "#F5F5F7"
  ink-muted: "#A1A1AA"
  ring-move: "#FA114F"
  ring-move-fill: "#C80A3C"
  ring-move-text: "#FF5C85"
  ring-exercise: "#A4FF00"
  ring-stand: "#00F5EA"
  signal-emerald: "#30D158"
  signal-amber: "#FF9F0A"
  signal-blue: "#0A84FF"
  signal-indigo: "#BF5AF2"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"SF Pro Text\", \"Inter\", system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"SF Pro Text\", \"Inter\", system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.35
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"SF Pro Text\", \"Inter\", system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
  kpi-mono:
    fontFamily: "\"SF Mono\", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: 1.15
    fontFeature: "\"tnum\" 1"
  input-coarse:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"SF Pro Text\", \"Inter\", system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.35
  label-mono:
    fontFamily: "\"SF Mono\", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.05em"
    fontFeature: "\"tnum\" 1"
rounded:
  hairline: "1px"
  md: "0.5rem"
  lg: "0.75rem"
  xl: "1rem"
  2xl: "1.5rem"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.5rem"
components:
  button-primary-move:
    backgroundColor: "{colors.ring-move-fill}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "12px 16px"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.input-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
    height: "44px"
  button-stepper:
    backgroundColor: "{colors.input-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    size: "44px"
  card-container:
    backgroundColor: "{colors.card-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.xl}"
    padding: "12px"
  segmented-control:
    backgroundColor: "{colors.oled-black}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.lg}"
    padding: "4px"
  input-numeric:
    backgroundColor: "{colors.input-surface}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    height: "44px"
    padding: "8px 12px"
---

# Design System: PulseLift 40

## Overview

**Creative North Star: "The Precision OLED Cockpit"**

PulseLift 40 is a pure-black OLED performance instrument built for one-handed operation under physical load—between strength sets, on a 1% incline treadmill, or during a fasted morning weigh-in. It rejects decorative chrome and tutorial clutter in favor of razor-sharp contrast, tonal surface separation, tabular telemetry, and unmistakable 44px touch targets.

**Key Characteristics:**
- Pure `#000000` OLED canvas paired with stepped charcoal layers (`#1C1C1E` card, `#242426` elevated, `#2C2C2E` input).
- Domain-locked Activity Ring signals: Move Crimson (strength), Exercise Lime (cardio/peak), Stand Cyan (telemetry/PR/focus).
- Tabular monospace metrics (`tabular-nums`) across steppers, tonnage, HR readouts, and SVG axes.
- Mobile-native ergonomics: `>= 44px` hit targets, `16px` coarse inputs, static top header, safe-area glass bottom bar, and native `<dialog>`.

## Colors

Disciplined OLED dark palette with WCAG AA verified ring accents.

### Primary
- **Move Ring** (`#FA114F`): Ring strokes, active borders, and strength chart series (never raw fill under white text).
- **Move Action Fill** (`#C80A3C`): AA-compliant primary CTA fill paired with white text (`>= 4.5:1`).
- **Move Label Rose** (`#FF5C85`): AA-compliant crimson text/icon on `#000000`, `#1C1C1E`, and `#2C2C2E`.

### Secondary
- **Exercise Lime** (`#A4FF00`): Cardio 4x4 signals, progression badges, optimal readiness, and peak heatmap cells (`#000000` text on fill).
- **Stand Cyan** (`#00F5EA`): Focus ring (`focus-visible`), BLE telemetry, e1RM/PR highlights, and chart splines (`#000000` text on fill).

### Tertiary
- **Signal Emerald** (`#30D158`): Positive readiness, completed sets, synced status, muscle gains.
- **Signal Amber** (`#FF9F0A`): Caution states, stagnation alerts, pending queue badges.
- **Signal Blue** (`#0A84FF`): Contextual actions, PWA update banner, informational notes.
- **Signal Indigo** (`#BF5AF2`): Sparingly used category identity accent.

### Neutral
- **OLED Black** (`#000000`), **Card Surface** (`#1C1C1E`), **Elevated Card** (`#242426`), **Input Surface** (`#2C2C2E`), **Hairline Border** (`#38383A`), **Primary Ink** (`#F5F5F7`), **Muted Ink** (`#A1A1AA`, `>= 4.5:1`; `zinc-500` banned).

### Named Rules
**The AA Ring Split Rule.** Never place white text on raw `#FA114F`; use `#C80A3C` for filled CTAs and `#FF5C85` for text on dark surfaces.

**The Single-Meaning Accent Rule.** Reserve vivid accents for active data, state signals, and selection—never flood neutral chrome with competing hues.

## Typography

Native system sans (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", system-ui, sans-serif`) + monospace (`tabular-nums`) for zero-CDN speed and zero numeric jitter.

### Hierarchy
- **Headline** (`800`, `20px`, `1.25` lh, `-0.02em`): Section and modal headings.
- **Title** (`700`, `14px`, `1.35` lh): Brand, card titles, exercise names, Set headers.
- **Body** (`500`, `12px`, `1.4` lh): Operational notes and modal copy.
- **KPI Mono** (`800`, `24px`, `1.15` lh, `tabular-nums`): Primary metric readouts.
- **Label Mono** (`700`, `11px`, `1.25` lh, `0.05em`): Micro-labels, pills, axes, tabs. Hard floor `11px`.

## Layout

Centered `max-w-3xl` (`768px`) single-column shell, compact mobile gutters (`8px`–`12px`), `10px` vertical card rhythm, breakpoints `sm 640px / md 768px / lg 1024px / xl 1280px`. Static top `<header>` (`env(safe-area-inset-top)`), fixed 5-column bottom glass tab bar (`env(safe-area-inset-bottom)`), `overflow-x: clip`, `overscroll-behavior-y: none` on `html`.

## Elevation & Depth

Tonal layering (`#000000` → `#1C1C1E` → `#242426` → `#2C2C2E`) + `1px` hairline borders (`rgba(255,255,255,0.10)`). Frosted glass (`blur(24px)`) reserved for bottom bar, toast, and `<dialog>::backdrop`.

**Shadow Vocabulary:**
- **Floating Toast:** `0 12px 34px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(255, 255, 255, 0.1)`
- **PR Glow:** `0 0 12px rgba(0, 245, 234, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.08)`

**The Glass Restraint Rule.** Limit `backdrop-filter` to floating chrome; fall back to solid `#1C1C1E`/`#18181B` under `prefers-reduced-transparency: reduce`.

## Shapes

`16px` (`rounded-2xl`) outer cards, `12px` (`rounded-xl`) inner controls/inputs, `8px` (`rounded-lg`) steppers/badges, `9999px` (`rounded-full`) emblems/counters. Non-color cues: rotated diamond warning dots (`.status-dot-warn`) and hatched heatmap/chart levels.

## Components

- **Buttons & Steppers:** `>= 44x44px`, `active:scale-[0.97]`, `2px solid #00F5EA` `:focus-visible`, hover gated to `(hover: hover) and (pointer: fine)`.
- **Segmented Controls:** `#000000` track (`role="tablist"`) + `#2C2C2E` active tab (`aria-selected="true"`), single-line labels.
- **Cards & Rows:** `#1C1C1E` flat tonal containers; avoid cards nested inside cards.
- **Inputs:** `#2C2C2E` wells, `16px` on coarse pointers, clear value vs placeholder contrast.
- **Bottom Nav & `<dialog>`:** Fixed 5-tab `.ios-glass` bar (`aria-current="page"`); native `<dialog>` modals/bottom sheets (`showModal()`, `closedby="any"`).
- **Signature — Telemetry SVGs & Bento:** Inline SVGs (`role="img"`, `aria-label`), 1:1 touch scrubbing (`touch-action: pan-y`), Activity Rings, 12-week heatmap, 8-axis radar.

## Do's and Don'ts

### Do:
- **Do** enforce `>= 44x44px` touch targets, `>= 11px` text floor, and WCAG AA `>= 4.5:1` contrast.
- **Do** use semantic OLED tokens and `tabular-nums` on all numeric telemetry.
- **Do** preserve `prefers-reduced-motion` (`120ms` opacity/color feedback) and non-color state cues.

### Don't:
- **Don't** use `text-zinc-500`, `bg-ringMove text-white`, `<11px` text, or legacy sheet names like `(Página1)`.
- **Don't** make `<header>` sticky/fixed, add rest timers/audio, or nest cards inside cards unnecessarily.
- **Don't** mix raw Tailwind hues (`purple-600`, `pink-500`, `blue-400`) where canonical semantic tokens apply, or trap full-page lists in nested scroll boxes.
