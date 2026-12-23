# GOTO Plan — make quantized the go-to plotting & analysis tool

> **Archived 2026-12-23.** Items #1-#11 shipped. Of the owner gates: Q4 is moot (an
> interactive 3-D view shipped in v0.36.0); Q8 is overtaken by the Signal
> Processing workbench; Q9, the switch-trigger project and its protocol (kept in
> Context below), is tracked as `plans/PRIMARY_SOFTWARE_AUDIT_PLAN.md` P0.1.

The owner-decided capability gaps that would still send a normal research
day back to OriginPro, plus the acceptance protocol that decides when
"go-to" is achieved. Distilled from the 2026-07-10 Origin 2026b install
survey and two owner decision rounds. This is the single authoritative
doc for the initiative (the survey draft was absorbed and deleted per the
plan-consolidation rule; full text in git history @ `4e97e6d`).

**Status:** Active
**Parent:** MAIN_PLAN.md
**Created:** 2026-07-10
**Updated:** 2026-07-24 (header sync — Q6 worksheet reshape and Q7 date-time
axes were DECIDED YES and shipped on 2026-07-19 in the plan body, but this
date and BACKLOG.md still listed them as open gates. Remaining gates: Q4, Q8,
Q9.)

---

## Context

### Survey summary (evidence)
Static inspection of OriginPro 2026b (305 `.fdf` fit functions, 799
X-Functions, templates, user files — no GUI/COM), cross-checked against
PORT_CHECKLIST, BACKLOG, and the frontend command registry. Key
calibration: **the owner runs Origin stock** (zero custom fit functions /
templates / Apps), and the real projects in its history
(`Magnetometry_YIG-Co-Py.opj`, `PNR.opj`, `XRD.opj`, `XAS.opju`) are
squarely in quantized's domain — so the bar is core workflows done
extremely well, not Origin's long tail. quantized already leads on
reproducible pipelines, linked row-state exploration, domain analysis
depth, instrument import, reading/writing Origin's own formats, and
modern statistics.

### How the pieces fit together
Four decided themes: (a) **custom fit models** ride the existing no-eval
equation parser (`calc/fit_equation.py`) + fit workshop; (b) **baselines**
extend `calc/baseline.py` + the corrections step executor with
interactive anchors, Shirley, and domain backgrounds; (c) **figure
pages** compose N existing plots into one exported page via
`routes/export` / `calc/figure.py` (matplotlib, vector-first); (d) **rich
text** renders one label AST through two renderers — uPlot on-screen,
matplotlib mathtext at export. Long fits ride a poll-model job runner
(`quantized/jobs.py`, package root — threading is barred from calc/io).

### Data / control flow
equation text → parse_equation → named model (persisted) → fit engine →
same fit-stats path as registry models. Anchor clicks → (x, y) list →
interp baseline → step-executor subtract (recalc DAG). Page spec (grid +
panel refs + labels) → server-side matplotlib page → one PDF/SVG.
DREAM fit → job submit → GET-poll progress → posterior + corner plot.

### Dependency map
- Items 1, 2, 3, 4 are independent (parallelizable)
- Item 5 (rich text) touches every label surface — schedule alone
- Item 6 requires item 1 (scan set includes saved custom models)
- Items 7, 8 extend item 2's baseline-picker surface
- Item 10 (bumps): fast engines are independent; the DREAM path
  requires item 9 (job runner). Item 6 can use either engine.
- Item 11 (help tab) documents item 5's shipped syntax — strictly
  after #5; it also opens the Help-menu revisit discussion.

### Resolved decisions
- **Custom fit models (2026-07-10):** build the in-app equation builder
  AND the AICc quick-scan (#1, #6).
- **Baselines (2026-07-10):** anchor-point AND Shirley, plus explicit
  analytic backgrounds and domain-specific ones — XRD low-angle, XRR/NR
  footprint (#2, #3, #7, #8).
- **Paper figures (2026-07-10):** quantized owns multi-panel page
  composition end-to-end (#4).
- **Typography (2026-07-10):** true rich text, identical on-screen and
  in export (#5).
- **bumps engine (2026-07-10):** GO as an optional extra (BSD-3, pin a
  floor version) — an ADDITIONAL engine behind a guarded import, never
  replacing the MATLAB-parity fitters the goldens lock. Long DREAM runs
  must NOT lock the window → they submit through the poll-model job
  runner (#9), whose shape follows the PORT_PLAN #7 reference
  correction (polled ThreadPool store, GET-poll, cancel flag — no
  WebSocket). Fast engines (amoeba/LM/DE) stay synchronous.

### Owner gates (open questions — answer to populate Tier 3)
- **Q4 3-D:** rotatable 3-D used for real work in the past year, or is
  2-D map + line cuts + static 3-D export enough? (Decides the WebGL
  deferral gate, ORIGIN_GAP #22.)
- ~~**Q6 Worksheet reshape:**~~ **DECIDED YES** (2026-07-19) — shipped as the
  worksheet reshape family (transpose / stack / unstack-pivot / join), Codex
  PR #67, owner-approved during the stack review. See GUI_INTERACTION_PLAN
  Completed #18.
- ~~**Q7 Date-time axes:**~~ **DECIDED YES** (2026-07-19) — shipped as date/time
  import + Date/Time/Date+time X-axis modes, Codex PR #68, owner-approved.
  See GUI_INTERACTION_PLAN Completed #19.
- **Q8 Signal processing:** any real use of wavelets / Hilbert / STFT /
  deconvolution? If no → declared non-goal.
- **Q9 Switch-trigger project:** pick the project + start date (protocol
  below; YIG-Co-Py recommended).

### Switch-trigger acceptance protocol (Q9, elaborated 2026-07-10)
Feature lists measure coverage; a committed project measures
sufficiency. One real deliverable is produced 100% in quantized:
1. Enumerate the paper's exact figure set up front — that's the finish
   line.
2. **Origin stays closed.** On a wall: log it, work around natively.
   Only a hard blocker (deliverable impossible) permits a one-artifact
   fallback — the loudest line in the log.
3. Keep a running `FRICTION_LOG.md`: what, where, workaround, minutes
   lost, S/M/L fix guess. Paper-cuts too.
4. Triage after: blockers + worst detours → the next tier here
   (re-ranking predictions with evidence); paper-cuts → one polish item.
5. **Exit = go-to:** full figure set from raw instrument files, zero
   Origin opens, zero post-processing outside quantized; repeat per
   project until the log is boring.
Timing: run the magnetometry + XRD halves now (most complete pipelines);
hold the PNR multi-panel half until #4 + #5 land, then finish the set as
their acceptance test.

### Out of scope (declared non-goals)
Origin Apps ecosystem; the life-science fit library (the builder covers
rare needs); Vision/Image (→ fermiviewer by charter);
electrophysiology/GIS/sound/legacy-import categories; LabTalk/Origin-C
emulation (pipelines + plugins + headless API are the replacement); COM
automation-*server* parity; ~~stats platforms beyond the shipped W5
suite~~ (**superseded 2026-07-28** — the owner directed a full JMP
replacement; which platforms actually ship is now governed by
`plans/JMP_GAP_PLAN.md` and its census gate).
Interactive WebGL 3-D stays a deferred gate pending Q4.

---

## Tier 1 — High Impact

~~1. **Custom fit equation builder**~~ ✅ completed 2026-07-11 (see
   Completed).

~~2. **Anchor-point baseline**~~ ✅ completed 2026-07-11 (see Completed).

~~3. **Shirley background**~~ ✅ completed 2026-07-11 (see Completed).

~~4. **Multi-panel figure page composer**~~ ✅ completed 2026-07-11 (see
   Completed).

~~5. **Rich-text labels**~~ ✅ completed 2026-07-11 (see Completed).

## Tier 2 — Medium Impact

~~6. **AICc model quick-scan**~~ ✅ completed 2026-07-11 (see Completed).

~~7. **Domain backgrounds/corrections**~~ ✅ completed 2026-07-11 (see Completed).

~~8. **Analytic baseline completion**~~ ✅ completed 2026-07-11 (see Completed).

~~11. **Text-formatting help tab**~~ ✅ completed 2026-07-11 (see
    Completed — `TextFormatHelp` overlay verified in-tree; this line was
    stale drift caught by the 2026-07-11 reconciliation. The **Help
    dropdown-menu revisit** owner note lives in the Completed entry).

~~9. **Background job runner for long fits**~~ ✅ completed 2026-07-11
   (see Completed).

~~10. **bumps optional fit engine**~~ ✅ completed 2026-07-11 (see
    Completed).

## Tier 3 — Nice-to-Have

*(intentionally empty until the Q4/Q6/Q7/Q8 owner gates are answered —
worksheet reshape, 3-D, and date-time axes land here if confirmed)*

## Completed

- ~~**#2/#3/#7/#8 Baseline & background suite**~~ (2026-07-11) — new pure
  `calc/backgrounds.py` (+37 tests, literature refs in docstrings):
  anchor baseline (linear/pchip/spline, clamped extrapolation; click/
  drag/remove gesture via `lib/uplotAnchors` plugin, live preview, apply
  through the SAME `applyCorrections` chokepoint/recalc DAG); Shirley
  (PRB 5, 4709; non-convergence → 422); XRD low-angle 1/x (TOPAS
  One_on_X + Lieber clipping); XRR/NR footprint factor as corrections
  step 2b (Gibaud & Vignaud); linear/quadratic/poly-n picker methods
  dispatching onto the existing region-fit calc. Only the parametric
  anchor method is corrections-replayable — data-derived baselines keep
  the subtract-to-new-dataset path (documented).

- ~~**#4 Multi-panel figure page composer**~~ (2026-07-11) — the Fig
  1(a)-(d) workflow: `calc/figure_page.py` (gridspec + spans, auto
  panel labels incl. style variants + rollover, journal-width presets
  from figure_styles, panels render pixel-identical to single-figure
  export via the extracted `draw_series_axes`), thin
  `POST /api/export/figure-page` (vector PDF default, 422 on bad
  specs), `workshops/figurepage/` (sources = live plot windows + Library
  figures, drag/assign SlotGrid, debounced PNG preview, export). All
  text through the #5 rich-text guard. +29 backend / +18 frontend
  tests. v1 UI caps grid at 4x4 and hides spans (backend supports 8x8 +
  spans — booked follow-up note in-source).

- ~~**#6 AICc model quick-scan**~~ (2026-07-11) — `calc/fit_scan.py`
  (AICc + delta + Akaike weights, registry + saved-equation candidates
  through the EXISTING fit engines, per-candidate failures as error
  entries), `POST /api/fitting/scan`, `ModelScanSection` in the fit
  workshop (row click applies the model; results survive the
  registry<->custom flip). +22 backend / +18 frontend tests.
- ~~**#11 Text-formatting help tab**~~ (2026-07-11) — `TextFormatHelp`
  overlay (ShortcutsDialog conventions), examples rendered LIVE through
  `RichText` so the sheet cannot drift from the parser; Help-group
  command entry. Feed for the Help-menu revisit captured in the plan
  gate note below: About/palette items are hardcoded in MenuBar.tsx
  (bypass the command registry), no in-app about/version dialog, and
  accumulating modal sheets want a single tabbed Help window.

- ~~**#5 Rich-text labels**~~ (2026-07-11) — mathtext-subset micro-syntax
  (`$...$`: sub/sup w/ nesting, Greek both cases incl. var-forms, `\AA`,
  `\circ 	imes \cdot \pm \prime`, `\mathrm/\mathit`; invalid markup →
  whole-string literal fallback on BOTH sides, never a 500). Shared AST
  (`lib/richtext.ts`) → canvas renderer (uPlot axis labels via one
  `buildOpts` chokepoint + plugin) + React renderer (DOM legend, editors).
  `SymbolPalette` + `RichLabelInput` in TitlesCard/FigureBuilder. Export:
  passthrough + `figure_labels._safe_label` guard applied across ALL 8
  figure_* modules. Owner requirements (italics/sub/sup/Greek/special
  chars) all shipped. Known WYSIWYG approximations documented in-source
  (fixed 0.7x script metrics vs font metrics; sequential not stacked
  `x^2_3`; screen-vs-DejaVu fonts). +12 backend / +~50 frontend tests;
  a `` form-feed escape trap in one spec caught at the parent gate.

- ~~**#1 Custom fit equation builder**~~ (2026-07-11) — validate + fit
  endpoints over the no-eval parser (`/api/fitting/equation/*`, same
  result shape as registry fits + `paramNames`; parse-time arity +
  unknown-function errors added to `parse_equation`; injection rejected
  at 422, never executed). Fit-workshop `EquationModelPanel` +
  `useEquationFit` + saved named models (`lib/fitmodels.ts`,
  `qz.customFitModels`, listed in the picker as `ƒ name`). E2E-verified
  live: exact recovery of a·exp(−x/t)+c. Known tail: equation fits
  record a script-only macro step (no typed `fitSpec` for the recalc
  DAG — candidate follow-up).
- ~~**#9 Background job runner**~~ (2026-07-11) — `quantized/jobs.py`
  (Job/JobStore, ThreadPool, pending/running/done/error/cancelled,
  cooperative cancel via `JobCancelled` + `abort_check`, registry
  bounded ~100) + thin `/api/jobs/*` (GET-poll; result 409-until-done,
  422-on-failed; no WebSocket, no generic submit) + `lib/jobs.ts` poll
  client. E2E-verified: DREAM progress 0→0.85→1.0 polled live, cancel
  lands mid-run, unknown id 404.
- ~~**#10 bumps optional fit engine**~~ (2026-07-11) — `quantized[bumps]`
  extra (bumps 1.0.5 verified live, BSD-3), `calc/fit_bumps.py` adapter
  (registry model → `Curve`/`FitProblem` via synthesized signature),
  `/api/fitting/bumps`: amoeba/lm/de synchronous, dream → job queue.
  Uncertainties labeled hessian-vs-posterior; `BumpsSection` in the fit
  workshop; parity engine stays default. E2E-verified: amoeba exact
  recovery [2.5, 1.8, 0.7]; dream posterior through the job runner.
