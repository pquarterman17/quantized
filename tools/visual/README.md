# Visual verification harness

Screenshots the **real uPlot canvas** of the Boson Plotter plot. The frontend
unit tests run in jsdom, which has no canvas — so the on-screen plot is the one
crown-jewel surface with no automated check. This harness closes that gap: it
serves the built SPA, drives it in the installed Chrome via `puppeteer-core`,
injects a dataset + plot state through the `?harness` store seam (see
`frontend/src/main.tsx`), waits for uPlot to draw, and writes a PNG per shot.

It found a real production bug on its first run — every imported Origin dataset
plotted truncated because uPlot reads the last x value as the axis max and
Origin worksheets carry trailing `null` x (allocated-but-unfilled rows). Fix:
`dropTrailingNullX` in `frontend/src/lib/plotdata.ts`; regression repro is the
`trailing_null_x_repro` shot in `spec.example.json`.

## Run

```bash
cd frontend && npm run build        # produce the SPA the harness serves
cd ../tools/visual && npm install   # one-time; puppeteer-core, no browser download
npm run shoot                       # -> out/*.png  (uses spec.json if present, else spec.example.json)
```

Needs Google Chrome installed (auto-detected; override with `QZ_CHROME=<path>`).
No backend required — the plot's offline column-packing fallback renders locally.

## Specs

A spec is `{ "shots": [ { name, dataset, stageTab?, state? } ] }`:
- `dataset` — `{ id, name, data: { time, values, labels, units, metadata } }`
  (non-finite → `null`; the app's `addDataset` action is used so per-dataset
  view state initializes exactly as in the real UI).
- `state` — plot-state overrides applied after load (`yKeys`, `y2Keys`,
  `xLim`, `plotTitle`, …).
- `stageTab` — `plot` (default) | `map` | `worksheet`.

### MDI (multi-window) shots

A shot may instead describe a whole window layout (MULTI_PLOT_PLAN item 16):

```json
{ "name": "mdi_tile_2x2",
  "datasets": [ { "id": "a", "name": "Sine", "data": { … } }, … ],
  "windows": [
    { "dataset": 0,
      "view": { "yKeys": [0], "plotTitle": "Sine" },
      "geometry": { "x": 8, "y": 8, "w": 483, "h": 317 },
      "winState": "normal",
      "title": "…" },
    …
  ],
  "focusedIndex": 0,
  "state": { "leftCollapsed": true, "rightCollapsed": true } }
```

- `datasets` — shot-level list, same shape as a single-window shot's
  `dataset`; each window binds one by index (two windows may share an index).
- `windows[]` — per window: `dataset` (index), optional partial `view` (the
  same vocabulary as `state` — merged over a fresh `defaultPlotView()`),
  optional `geometry` `{x,y,w,h}` in canvas px, optional `winState`
  (`normal` default | `minimized` — docks into the bottom window strip |
  `maximized`), optional `title` (defaults to the dataset name).
- `focusedIndex` — which window is focused (default: the last non-minimized
  one). The focused window renders the full interactive `PlotStage` with the
  `--accent` title highlight; the others render background viewports.
- `state` — optional overrides applied after the layout (e.g. collapse the
  Library/Inspector panels for more canvas room, as above).

The layout is built through the REAL store actions (`addDataset` →
`createWindow` → `moveWindow`/`resizeWindow` → `focusWindow` →
`minimizeWindow`/`toggleMaximizeWindow`) via the `main.tsx` seam helper —
never raw `setState` window records — and the harness waits for EVERY visible
window's uPlot canvas to draw before screenshotting. The default screenshot
target for MDI shots is `.qzk-wincanvas` (frames + window strip). Existing
single-window shots are unaffected (`mdi_tile_2x2`, `mdi_overlap_focus`, and
`mdi_minimized_strip` in `spec.example.json` are the committed examples).

`spec.example.json` is corpus-free and committed. To verify against real Origin
data, generate a local `spec.json` from `../../../test-data` (gitignored, never
committed — see `.gitignore`); `shoot.mjs` prefers it automatically.

## Reference comparison (optional)

For side-by-side fidelity vs Origin itself, export the same graph from Origin
via COM (`expGraph type:=png`) and diff against the harness PNG. COM is
Windows + installed-Origin only; keep it out of CI.

## Origin<->quantized figure comparison campaign (plan item #39)

Two more scripts turn "export every corpus graph as PNG via COM" into a
side-by-side gallery against quantized's own render:

```bash
cd frontend && npm run build       # build the SPA (served by qz itself below)
cd ../tools/visual && npm install  # one-time; puppeteer-core

# 1. Import the project through the REAL backend + UI action once, replay the Library's
#    "click a figure" flow (importFiles upload path + applyOriginFigure) for every
#    decoded graph window, screenshot each, and write a structural report.
node origin_figures.mjs --opj "<path>/PNR.opj" --project PNR

# 2. Pair those screenshots against the COM oracle's manifest.json + PNGs
#    (see ../../../test-data/origin/_exports/<project>/, produced separately
#    by a COM export script) into one static HTML gallery.
node gallery.mjs --project PNR

# 3. Mark each visual category in gallery.html, download review.json into
#    that project's _exports/<project>/ directory, then aggregate every
#    available project into one durable JSON/CSV row per graph.
node acceptance_matrix.mjs
# or select a controlled subset:
node acceptance_matrix.mjs --projects Moke,PNR,RockingCurve

# Or run every root-level .opj/.opju sequentially, enforce the strengthened
# renderer checks, and rebuild the matrix in one command:
node origin_corpus.mjs
# A focused repeat uses the same project names as the export directories:
node origin_corpus.mjs --projects Moke,PNR
```

The per-project scripts default to `<test-data>/origin/_exports/<project>/`, found by
walking up from this directory for a `test-data` sibling (works from a plain
checkout or a nested `.claude/worktrees/` agent) — override with
`--exports-root <dir>` or `QZ_TEST_DATA_ROOT=<path to test-data>`.
For `acceptance_matrix.mjs`, `--exports-root` names the shared `_exports`
directory instead; its default corpus discovery is otherwise identical.

`origin_figures.mjs` starts its own `uv run qz --no-browser` backend (default
port 8793, override with `--port`) — the SAME process also serves the
just-built SPA, so no separate static server is needed — and kills the whole
process tree on exit. The invocation is unchanged (`--opj`, `--project`,
`--exports-root`, `--port`). It imports through the REAL UI action: the
project file goes into an `<input type=file>` and `useApp.importFiles` (the
lazy default upload path) runs on it, then `applyOriginFigure` is applied per
figure, both through the `?harness` seam. All store contact lives in
`origin_store_api.mjs`; `frontend/src/test/originHarnessContract.test.ts`
(runs in CI, no private data) checks that module's `STORE_CONTRACT` against
the real store, so a store API change fails CI instead of silently breaking
the gallery run. Multi-layer
graph windows (double-Y pairs, spatial multi-panel figures) are applied ONCE
per graph-window family — clicking any one row applies the whole family, so
screenshotting every layer separately would just duplicate shots.

Output (gitignored, in `_exports/<project>/`, never committed):
- `quantized/<ShortName>.png` — one screenshot per graph window, keyed by the
  SAME short name the COM oracle manifest uses (`figure.name`, the Origin
  window's own object name), so pairing is a plain key match.
- `quantized_manifest.json` — pairing metadata (folder path, resolved
  book/dataset, single/doubleY/multiPanel mode).
- `structural_report.json` — per-figure pass/fail comparing the decoded
  figure record (axis range, log flag, tick step) against the store state
  `applyOriginFigure` actually produced, plus live canvas paint variation and
  decoded-frame-vs-DOM geometry for trusted spatial layouts. It validates
  apply routing and key rendered invariants, but does not replace the Origin
  screenshot review for colour/marker/text fidelity. Log checks derive from the current typed
  `xScale`/`yScale`/`y2Scale` fields; legacy `xLog` store fields do not exist.
  Spatial multi-panel geometry is read via the harness-exposed
  `spatialPanelsOf(composition)` accessor (`lib/composition.ts`), not a raw
  `spatialPanels` store field — that field was collapsed into the
  `composition` discriminated union and no longer exists either.
  Browser exceptions are attributed to the graph being applied, deduplicated,
  recorded in both manifests, and make that graph structurally fail even when
  its axis/panel checks happen to pass.
- `gallery.html` — Origin PNG | quantized PNG side by side per figure, a
  structural-pass badge, and 7 clickable eyeball-checklist chips (scales /
  ticks / legend / colours / markers / annotations / panels) that cycle
  neutral -> ok -> mismatch and persist to `localStorage` (per project, so
  re-running the generator doesn't lose marks). Unpaired figures (Origin PNG
  with no quantized match, quantized render with no Origin PNG, or an Origin
  export that never finished) get their own sections at the end.
- `review.json` — an explicit export of the gallery's visual-review marks.
  The gallery can import it again; keeping it beside the generated manifests
  makes review state durable without committing private graph information.
- `_exports/acceptance_matrix.json` and `.csv` — corpus-wide rows joining
  source books/curve bindings, layout, preview and fidelity omissions,
  structural failures, screenshot pairing, and exported review status. Missing
  artifacts remain explicit (`missing`, `unreported`, or `unreviewed`). JSON
  totals include deterministic ranked fidelity statuses/omissions, layout
  modes, failure checks, review states, and unresolved projects. Unresolved
  graphs are counted separately from resolved structural mismatches.
- `_exports/review_dashboard.html` — corpus entry point listing every project
  gallery and linking the paired, not-yet-reviewed queue directly to each
  graph's side-by-side section. `origin_corpus.mjs` regenerates available
  project galleries before rebuilding this dashboard.
- `_exports/corpus_render_summary.json` â€” strict per-project renderer-run
  summary. Unresolved graphs are counted separately (they remain fallback
  work, not a renderer regression); child-process failures and any resolved
  graph failing geometry, canvas-paint, routing, or runtime checks make the
  command exit nonzero. Projects run sequentially so the largest Origin files
  never compete for backend/browser memory.

## Origin preview oracle (corpus-wide visual correctness check)

Structural checks cannot tell a RIGHT curve from a WRONG one (the Hc2 import
passed every structural check while drawing phantom and wrong data). `.opju`
graph pages embed a PNG that **Origin itself rendered** when the project was
saved; `io/origin_project/graph_preview.py` attaches one to a figure only when
exactly one valid PNG belongs to that named graph page (and to
`origin_fidelity.unrecovered_graphs` for pages we do not reproduce). Those
images are an independent rendered-Origin oracle for every `.opju`, with no COM
export needed. Three local steps, all writing ONLY to a scratch `--out`
directory (never the repo, never the corpus):

```bash
OUT=/path/to/scratch/visual
# 1. Origin's saved previews + per-page decode facts -> $OUT/origin/, $OUT/pages.json
uv run python tools/visual/origin_preview_extract.py --out $OUT [--files list.txt] [--jobs 8]
# 2. our render of each previewed page (one backend, real importFiles +
#    applyOriginFigure via origin_store_api.mjs, light theme) -> $OUT/ours/<pid>/
cd frontend && npm run build && cd ../tools/visual && npm ci
node origin_preview_shots.mjs --out $OUT --port 8931 --resume   # ~1 h for the public corpus
# 1b. the owner corpus: graphs Origin EXPORTED itself (`_exports/<stem>/manifest.json`
#     from the COM campaign above) are the better oracle -- full size, and .opj too.
#     Merged into the same pages.json under another pid tag; ranked first.
uv run python tools/visual/origin_preview_extract.py --out $OUT --tag o \
    --files owner_list.txt --root <test-data>/origin --exports <test-data>/origin/_exports
# 3. signals, suspicion ranking, side-by-side gallery -> $OUT/signals.json, $OUT/gallery.html
uv run python tools/visual/origin_preview_report.py --out $OUT
```

The corpus is found like the realdata tests (`QZ_ORIGIN_PUBLIC_CORPUS`, or a
`test-data/origin/public` ancestor sibling); the synthetic/generated specimens
(and `origin/generated/`) are excluded. Signals (`origin_preview_signals.py`, unit-tested in
`tests/test_origin_preview_signals.py`) are deliberately coarse because the
previews are ~200 px thumbnails: plot area (Origin: axis frame from long dark
runs; ours: the uPlot `.u-over` rects), ink fraction, number of distinctly
coloured series (black curves are not counted), the ink bbox normalised to the
plot area, and a dilated-overlap score between coarse ink occupancy grids. The
score is a review order, not a verdict: expect false positives from legends,
annotations, and Origin's black default curves against our palette colour.
Known blind spots: ambiguous pages (more than one PNG) and `.opj` projects
without a COM export are not covered; a saved preview can be stale (an empty
template graph Origin never refreshed), and a figure whose decoded axis ranges AND curves
are both wrong in the same way still looks consistent.

## Screen-versus-export fidelity audit (`fidelity_audit.mjs`)

For each case in `fidelity_cases.mjs` it sets the state in the running app
(Playwright, `?harness`), records what uPlot drew, presses Export and replays
that request to record what matplotlib drew.

```bash
cd frontend && npm run build && cd ..
QZ_AUTO_SHUTDOWN=0 uv run qz --no-browser --port 8765        # copy the printed URL
export QZ_URL='http://127.0.0.1:8765/?token=…'
node tools/visual/fidelity_audit.mjs OUT [name-part[,name-part...]]
uv run python tools/visual/fidelity_facts.py OUT
node tools/visual/fidelity_audit.mjs --report OUT
uv run python tools/visual/fidelity_sheet.py OUT plain logy  # OUT/sheet.png, side by side
```

`QZ_ROUNDTRIP=1` also saves each case as a workspace, reopens it and names
every export-request field that changed. `QZ_SCHEME=dark` runs the dark theme.

The report compares, for single-panel plots: axis ranges, tick label strings,
axis titles, legend entries and series line colours. Everything else (markers,
widths, fills, error bars, decorations, placement) is judged from the sheets.
Expected differences: widths and font sizes are points in the export and pixels
on screen (so marker room, tick density and automatic legend placement can
differ), and hidden series stay listed, greyed, in the screen legend only.
Series drawn as bars or colour-mapped points report "not found as an exported
line". The `excluded` case stops at the app's "excluded rows" question.
