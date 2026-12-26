# Playwright interaction-journey harness

`GUI_INTERACTION_PLAN.md` #15 — "real-browser interaction coverage". jsdom
(what `npm test` runs under) cannot validate canvas hit targets, native
pointer capture, real HTML5 drag/drop, or high-DPI (`deviceScaleFactor`)
rendering. This suite drives the same journeys through a **real headless
Chromium** against a **real FastAPI backend** serving the **built SPA** —
exactly how a user runs `qz`.

## Running it

```bash
# 1. Build the SPA once (or after any src change) — this is what the
#    backend serves; the suite does NOT build for you.
npm run build

# 2. Run the suite (installs its own webServer — see below).
npm run e2e
```

First time only: install the Chromium binary Playwright drives —
`npx playwright install chromium` (already done if you ran the setup that
added `@playwright/test`).

## How the server comes up

`e2e/playwright.config.ts`'s `webServer` runs

```
uv run qz --no-browser --port 8934
```

with `cwd` set to the repo root (where `pyproject.toml` lives), and waits
for `http://127.0.0.1:8934/api/health` before starting tests. Port 8934 is
dedicated to this suite — distinct from `qz`'s default `:8000` and
`qz --dev`'s `:5173` Vite proxy target — so a developer's already-running
instance is never disturbed. `--no-browser` also means the server's
`QZ_AUTO_SHUTDOWN` app-lifecycle flag never arms (see
`src/quantized/cli.py`'s `_serve`), so it doesn't self-terminate as
Playwright's browser contexts open/close their `/api/ws` presence sockets
between tests.

Locally the config reuses an already-running server on that port
(`reuseExistingServer: true` outside CI) so repeat runs are fast; in CI it
always starts fresh.

The API needs a per-launch token (`docs/api_auth.md`). The config sets
`QZ_API_TOKEN` for the webServer and the workers, and `gotoApp` opens the
launch URL. If you reuse a server you started yourself, start it with the
same `QZ_API_TOKEN` you export for the run. Set `QZ_E2E_PORT` to use a port
other than 8934.

## Layout

```
e2e/
  playwright.config.ts   # webServer, projects (zoom matrix), reporters
  fixtures/               # synthetic CSVs ONLY — never ../test-data
  utils/
    harness.ts            # gotoApp() (?harness seam), waitForDatasetCount()
    dnd.ts                 # real OS-style file drag-and-drop helper
    fixtures.ts             # fixturePath() resolver
  specs/                  # one spec file per journey
```

### The `?harness` seam

`gotoApp()` always navigates to `/?harness` — the same query-param seam
`tools/visual`'s headless-Chrome harness uses (see `frontend/src/main.tsx`)
— which exposes `window.__qz.useApp` (the live Zustand store). Specs read
plain-data store fields through it for assertions a DOM query can't reach
cleanly ("did the series style actually change", not just "did some pixel
change"). It is gated on the query param, so it's inert in normal use.

### Fixtures are synthetic, always

`e2e/fixtures/*.csv` are small hand-written files the generic delimited-
table parser accepts. This suite never references the `../test-data`
instrument corpus — it exists precisely so the suite needs no private data
and runs the same everywhere.

### The installed app, with a fake shell

`specs/desktop-shell.spec.ts` does not use the shared `webServer`:
`utils/fakeShell.ts` starts its own `qz --shell-channel stdio` server, as the
Tauri shell does, and answers each native dialog with a path in a temp dir.
It covers opening by path, re-import, Save As then save in place, reopening
from Recent and a cancelled dialog. Run it alone with
`npm run build && npm run e2e -- desktop-shell`.

## Zoom matrix (Windows-scaling parity)

Three Playwright projects at `deviceScaleFactor` 1.0 / 1.25 / 2.0
(`chromium-100` / `chromium-125` / `chromium-200`), the plan's "100/125/
200% Windows-scaling matrix". Running every spec at every scale would
triple an already browser-heavy suite for marginal extra coverage, so:

- **`chromium-100`** runs every spec (the full suite).
- **`chromium-125`** / **`chromium-200`** run only specs/tests tagged
  `@core` — the ones that directly exercise canvas hit-testing, pointer
  capture, or native drag-and-drop (import-drop, folder-organize,
  curve-restyle, region-tool-escape, channel-axis-drag,
  annotation-shape-lifecycle): the exact gaps jsdom leaves uncovered and
  the ones most likely to regress under a DPI change. Axis editing, the
  Graph Builder, the keyboard-only journey, the export round trip, and
  window arrange/tile/cascade are plain DOM form/keyboard/pointer-on-chrome
  interactions — not DPI-sensitive (no canvas hit-testing involved) — so
  they run at the 100% baseline only.

Run one project directly: `npx playwright test --project=chromium-125`.

## Cross-browser projects (Firefox + WebKit)

The desktop app is a pywebview window: WebView2 (Chromium) on Windows, but
WKWebView (WebKit) on macOS. So the engine-sensitive journeys also run on
Firefox and WebKit, as two opt-in projects, `firefox` and `webkit`, both at
100% scale. They exist only when `QZ_E2E_XBROWSER=1` is set. Without it the
project list is the three Chromium projects and nothing else, so a plain
`npm run e2e` never asks for an engine that is not installed.

By default they run `XBROWSER_SPECS` in `playwright.config.ts`, the
dialog / modality / Escape / focus / keyboard journeys: `modal-inert`,
`workshop-escape-ladder`, `region-tool-escape`, `quick-figure-builder`,
`library-tiles`, `details-keyboard`, `keyboard-only` and `shortcuts-help`. Setting
`QZ_E2E_XBROWSER_FULL=1` as well runs every spec on both engines.

```bash
npx playwright install firefox webkit          # once
QZ_E2E_XBROWSER=1 npx playwright test --config=e2e/playwright.config.ts --project=firefox --project=webkit
```

`modal-inert.spec.ts` reads the accessibility tree over CDP, which only
Chromium has. On the other engines those assertions are skipped and the test
gets an `ax-tree-unmeasured` annotation. Every other assertion in the spec
runs on all three engines.

In CI this is the `e2e-xbrowser` job in `.github/workflows/e2e.yml`, one
matrix leg per engine. A manual run (`workflow_dispatch`) with
`xbrowser_full` ticked runs the full suite there. Linux WebKit is not the
macOS WKWebView the desktop app ships, so a green `webkit` leg is strong
evidence for WKWebView, not proof.

That job runs inside Microsoft's Playwright container image
(`mcr.microsoft.com/playwright`), which already has every browser and its
system libraries, so it never installs from the Ubuntu apt mirror. The
image tag is read from the `@playwright/test` version in `package-lock.json`,
so a Playwright upgrade needs no workflow edit.

## Journeys shipped

| # | Spec | Tag |
|---|------|-----|
| a | `import-drop.spec.ts` — drop a synthetic CSV, dataset appears + auto-plots | `@core` |
| b | `folder-organize.spec.ts` — create/nest/reorder folders via grip-handle drag, 3-zone drop; drag a dataset into a folder | `@core` |
| c | `mini-bars.spec.ts`, `mini-bars-windows.spec.ts` — the bar beside a selected curve or axis: its settings, that it never covers the object, wheel and drags pass through it, floating / classic / separate windows | `@core` |
| c | `new-text-inplace.spec.ts` — new text typed at the click | `@core` |
| c | `curve-restyle.spec.ts` — right-click the plotted curve, change colour + marker via the context menu | `@core` |
| d | `axis-title-limits.spec.ts` — edit an axis label, set explicit numeric limits | 100% only |
| e | `graph-builder.spec.ts` — build a graph, Save As a named PlotSpec, reopen it | 100% only |
| f | `region-tool-escape.spec.ts` — arm Integrate, drag, Esc cancels the gesture (tool stays armed); Esc with no drag reverts to Pointer | `@core` |
| g | `keyboard-only.spec.ts` — import via the Command Palette, Shift+F10 opens a row's context menu, Enter activates an action — no mouse | 100% only |
| a11y | `a11y-axe.spec.ts` — axe-core (WCAG 2.1 AA + 2.2 target size) over the shell, Library views, tool windows, dialogs, palette, toasts and calculator view; fails on serious/critical. `a11y-axe-targets.spec.ts`: enlarged hit areas and focus outlines, read from the rendered page. `QZ_A11Y_REPORT=<file>` appends every violation as JSON lines | 100% only |
| h | `export-roundtrip.spec.ts` — Graph Builder → Figure Builder preview → real matplotlib PDF/SVG/PNG download → saved FigureDoc reopen → identical request | 100% only |
| i | `channel-axis-drag.spec.ts` — drag a channel chip from the Channels card onto the plot's X/Y/Y2 axis bands, re-plotting it through the same store actions the card's own checkboxes use | `@core` |
| j | `annotation-shape-lifecycle.spec.ts` — annotation create/edit-text/move/delete (right-click menu AND the selection mini-toolbar); shape draw/Dashed-toggle/delete — no undo coverage (gated on #1) | `@core` |
| k | `window-arrange.spec.ts` — New Graph Window ×2, Tile Windows (non-overlapping grid), Cascade Windows (staggered offsets), maximize/restore via title-bar double-click, close via the title bar's own right-click menu | 100% only |
| l | `peak-model-fit.spec.ts` — Peak analyzer on `two-peaks.csv`: find peaks, per-peak shapes (Gaussian + Lorentzian), a real `/api/peaks/model-fit` fit (centres, ± errors, SSR label, model curve on the plot), report via the `peak_model_fit` emitter (audit P2.4) | 100% only |
| m | `peak-fit-range-and-add.spec.ts` — plot right-click "Peak Fitting ▸ Fit this range" (disabled with a reason, then on a Select Rows brush: the analyzer opens on step 2 with the range applied and its peak found); delete a peak from the model table, click the plot to add it back (data-seeded centre/FWHM), and fit both (audit P2.4 slice 3) | 100% only |
| n | `peak-batch.spec.ts` — Peak analyzer "Batch": a saved v2 recipe (range + a stored per-peak Lorentzian) over `two-peaks.csv`, `two-peaks-shifted.csv` and `two-peaks-counts.csv` (no "Intensity" column → an isolated error row); one real `/api/peaks/model-fit-batch` job polled to done; centres ± errors, shapes, SSR label; "Add as table" lands a library dataset naming the recipe and all three sources (audit P2.4 slice 4). The two new fixtures reuse `two-peaks.csv`'s own background + ripple with different peaks | 100% only |
| o | `regression-matrix-screen.spec.ts` — the nine P4.2 matrix fixtures reopened on the real canvas; drawn series, ticks, titles, decorations, panels and legend checked against the committed goldens via recorded draw calls (`utils/canvasRecorder.ts`) | 100% only |
| p | `fit-peak-defaults.spec.ts` — UX audit 8 #5 on the audit's synthetic `XRD_theta2theta.xy` / `Raman_Si_graphite.txt`: Peak analyzer defaults find 6 ± 1 peaks (pseudo-Voigt) and converge; Lorentzian over the full Raman range reads a warn "poor fit" status; at 1280×720 Curve Fit's CI column is fully visible | 100% only |
| q | `regression-matrix-pixels.spec.ts` — the same nine fixtures, read back as painted pixels (`utils/matrixPixels.ts`): series colour at every data point, whisker ends, y2 scale, waterfall offset, step runs, hidden colour absent, no unused palette colour; `group` pinned (S4: nothing painted) | 100% only |

## Residuals (booked, not shipped here)

See `plans/GUI_INTERACTION_PLAN.md` #15 for the dated progress note. Only
remaining open sub-item: undo/redo of a folder reorganize (gated on the
separate #1 owner decision — annotation/shape undo is the same gate).

## Notes for CI / non-interactive runs

- `forbidOnly`/`retries`/`workers` are `CI`-env-gated in the config
  (matches the Playwright default template).
- `trace`/`screenshot`/`video` are all `retain-on-failure` /
  `only-on-failure` — a green run produces no artifacts.
- The suite is READ-ONLY against the backend beyond ordinary app usage
  (file imports through the real `/api/parsers/...` upload path); nothing
  here needs cleanup between runs — the app's persistence
  (`localStorage`-based autosave) is scoped to each test's own fresh
  browser context, never shared across tests or workers.
