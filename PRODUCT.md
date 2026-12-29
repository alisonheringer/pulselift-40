# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary user: individual athlete tracking strength, endurance, and body composition over time on a personal mobile-first PWA.

Core usage situations:
- **Mid-workout in the gym (one-handed, fatigued, sweaty hands, variable lighting):** logging Full Body circuit sets in 5 kg plate increments, checking off completed sets, adjusting reps and optional RIR, and finishing sessions with 1-tap sRPE and duration.
- **On a 1% incline treadmill or road run:** logging Norwegian 4x4 intervals and Zone 2 aerobic sessions, optionally connected to a BLE heart-rate strap (`0x180D` / `0x2A37`), capturing passive HRR60 without countdown timers or audio.
- **Morning fasted weigh-in:** entering 7 tetrapolar bioimpedance metrics (and optional 1-minute morning RMSSD readiness check) quickly before starting the day.
- **Periodic review (mobile and desktop):** inspecting multi-window trends (`30d`, `6m`, `12m`), weekly activity rings, muscle volume, sRPE load/monotony, machine drill-downs, and editing or exporting cloud history.

## Product Purpose

PulseLift 40 is an offline-first personal physical evolution tracker that unifies three pillars—Hypertrophy (Full Body circuit), Cardio (Norwegian 4x4 & Zone 2), and Fasted Tetrapolar Bioimpedance—through a single physiological engine (**Synapse Engine / Motor Evolutivo**) backed by the user's own Google Sheets spreadsheet (`SCHEMA_PL40 v3.0.0`).

Success means:
- Zero-friction, error-resistant data entry during real physical effort (instant local persistence, offline sync queue, safe 6-second Undo on destructive actions).
- Honest, evidence-based physiological guidance (e1RM progression in 5 kg plates, stagnation detection, vagal deload suggestion when `HRR60 <= 12`, FRIEND 2022 VO2max percentiles, Zone 2 cardiac drift, time-aware EWMA & Theil-Sen body composition slopes, and confidence-weighted readiness scoring without fabricating missing data).
- Complete data sovereignty in Google Sheets + Google Drive backups with zero third-party SaaS lock-in.

## Positioning

Unlike generic fitness apps that trap data in proprietary clouds, clutter workouts with rest timers/social feeds, or run heuristic guesswork, PulseLift 40 is a zero-CDN, single-bundle offline PWA with strict physiological contracts (`estimate1RM`, Cole HRR60, Bell volume deload, Foster sRPE monotony, FRIEND 2022) synchronized bidirectionally to the user's private Google Sheets workbook via fail-closed Apps Script API.

## Operating Context

- **Primary surface:** mobile PWA installed on smartphone (portrait, one-handed, offline-capable, Screen Wake Lock active during sessions); secondary review on desktop (`1280x800+`).
- **Five core workflows (tabs):** `Hipertrofia`, `4x4 & Z2`, `Impedância`, `Dashboard`, and `Exercícios` (biomechanical catalog), plus six native `<dialog>` workflows (`SheetsModal`, `ProtectModal`, `FinishModal`, `ReadinessSheet`, `MorningModal`, `HistoryModal`).
- **Backend & storage:** `localStorage` + `IndexedDB` v2 (`snapshots` + 90-day raw BLE `hr_sessions`) synced via POST to Google Apps Script (`apps-script/Code.gs`) and Google Sheets (`Impedancia`, 6 normalized v3 tables).
- **Distribution:** static GitHub Pages deploy built via `npm run build` with strict SHA-256 CSP and zero runtime dependencies.

## Capabilities and Constraints

Confirmed non-negotiable product rules (from `docs/SPEC.md`):
1. **No rest timers or lunch-window timers.**
2. **No audio / Web Audio API or sound toggle.**
3. **No 2.5 kg hypertrophy increments** — only `-5/+5 kg` plate steps and `-1/+1 rep` steps.
4. **No tutorial banners or explanatory clutter** at the top of tabs.
5. **No `"Bi-set • 2/3"` badge** in Set headers (only `Set X` on the left and `+ Exercício` on the right).
6. **No `"Série 1 - Sup."`, `"Volume Par:"`, `"Vol:"`, or `"1RM:"` labels** visible inside exercise cards.
7. **No 60-second background polling sync loop** (event-driven sync + exponential backoff only).

Technical constraints:
- Zero-CDN self-contained bundle (`dist/index.html` compiled by `scripts/build.mjs` and `scripts/css-compiler.mjs`), zero npm runtime dependencies.
- Strict SHA-256 Content-Security-Policy (`script-src 'sha256-...'`, no inline event handlers, no external requests except configured Apps Script webhook).
- Every `src/` module capped at `<= 1,300` lines; `SCHEMA_PL40` strictly synchronized between `src/data/schema.js` and `apps-script/Code.gs`; 100% pass on `npm run verify:quiet -- --e2e`.
- Language: Brazilian Portuguese (`pt-BR`) throughout UI copy and labels; terminology follows exercise science and user's gym machine names.

## Brand Commitments

- **Product name:** `PulseLift 40` (subtitle: `Motor Evolutivo`).
- **Identity constraint (confirmed):** Preserve the incumbent OLED fitness aesthetic defined in `docs/SPEC.md` (evolution is refinement of craft, hierarchy, clarity, and consistency—not a visual rebrand).
- **Voice:** Direct, precise, physiological, low-noise Portuguese (`pt-BR`). Telemetry is strictly descriptive (e.g., sRPE monotony/strain never claims to predict injury).
- **Assets:** Inline Lucide SVG icons (`src/data/icons.js`) and PWA icons (`src/pwa/icon.svg`, `icon-180.png`, `icon-192.png`, `icon-512.png`).

## Evidence on Hand

- Product & physiological specification: `docs/SPEC.md`
- Architecture & governance: `docs/GOVERNANCE.md`, `docs/MAPA.md`
- Automated verification suite: `tests/unit/*.mjs` (74 unit tests) and `tests/e2e-browser.mjs` (offline Chrome Headless E2E on `390x844` and `1280x800` with CWV/A11y/INP gates)
- Absence not to fabricate: no third-party testimonials, marketing claims, pricing, or external user telemetry; all historical charts start empty until real Google Sheets sync or local logging.

## Product Principles

1. **Operate under load first:** Every control must be unmistakable, fast, and forgiving when used one-handed mid-workout or right after waking up.
2. **Honesty over decoration:** Never fabricate data, never hide missing inputs behind fake scores, and let real numbers and states lead.
3. **Calm, zero-nag feedback:** Instant local saves, reversible 6-second Undo on deletes, and clear status signals without timers, audio, or tutorial walls.
4. **Data sovereignty and resilience:** Offline-first by default, strict security/CSP, and lossless round-trip sync with Google Sheets.

## Accessibility & Inclusion

- **Standard:** WCAG 2.1 AA minimum (`>= 4.5:1` text contrast across all OLED surfaces, `>= 44x44 px` minimum touch targets, `>= 11 px` typography floor, `16 px` inputs on coarse pointers to prevent iOS zoom).
- **Semantics & assistive support:** Native `<dialog>` (`showModal`, focus trap, `Esc`), `role="tablist"`/`role="tab"`, `aria-current="page"`, `aria-live="polite"` readouts, `role="img"` with descriptive `aria-label` on all SVG charts, and non-color indicators (patterns/shapes) on heatmaps and warning states.
- **User preferences:** Full respect for `prefers-reduced-motion`, `prefers-reduced-transparency`, `forced-colors`, and mobile safe-area insets (`env(safe-area-inset-*)`).
