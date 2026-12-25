# quantized

<p align="center">
  <!-- Absolute URL, not a repo-relative path: this README is also the PyPI
       long_description (pyproject `readme`), and PyPI cannot resolve
       repo-relative images. -->
  <img src="https://raw.githubusercontent.com/pquarterman17/quantized/main/assets/branding/quantized-app-icon.png" alt="Quantized logo" width="180">
</p>

**Plot, analyze, and publish lab data — magnetometry, X-ray/neutron
diffraction & reflectometry, transport — in one fast, reproducible app.**

A clean-architecture Python (FastAPI) + React application, born as a port
of the `quantized_matlab` scientific toolbox and grown into a full
OriginPro-class daily driver. Backend math is **golden-verified** against
the MATLAB original; the GUI is a ground-up revamp.

> **Install:** `pip install quantized-lab` → run `qz`
> (the PyPI name is `quantized-lab`; the package you import and the
> commands you run are plain `quantized` / `qz`)

## What it does

**Import instrument data** — Quantum Design VSM/PPMS/MPMS, Lake Shore VSM,
PANalytical XRDML (1-D scans *and* 2-D reciprocal-space maps with Q-space),
Rigaku, NCNR reflectometry/PNR, refl1d, SIMS, generic CSV, Excel
(`.xlsx` and legacy `.xls`) — with
content sniffing for ambiguous extensions, drag-drop, paste, guided import
wizard, and one-click re-import when the source file changes.

**Read and write OriginPro files** — native, clean-room `.opj`/`.opju`
readers recover workbooks, figures (with styles, legends, annotations),
and notes; the `.opj` writer produces projects real Origin loads; plus
Origin-ASCII + `.ogs` scripts, `.otp` template import, and an optional
Windows COM "Send to Origin" bridge. `qz convert FILES... --to
{csv,xlsx,dwk} --out DIR` batch-converts `.opj`/`.opju` projects without
Origin, and reports (rather than writes) any book it could not read in full.

**Explore interactively** — an Origin-style pointer tool (drag, resize,
and pin plot text; draggable legends), multi-window MDI with linked
zoom/cursor groups, a ctrl-click panel builder (side-by-side / grid /
overlay with automatic dual-Y by unit family), linked row selection and
masking across every view, worksheet with formulas and filters, and
app-wide **undo/redo**.

**Analyze with domain depth** — 70+ fit models (the MATLAB set plus
Origin's built-in functions — [list](docs/fit_models.md)) plus a no-eval custom
equation builder, AICc model scanning, global/batch/ODR fits, an optional
[bumps](https://github.com/bumps/bumps) engine with DREAM posterior
sampling; a Peak Analyzer wizard; baselines from ALS to Shirley to
interactive anchor points; Parratt reflectivity; RSM strain analysis;
Williamson-Hall, FFT film thickness, and reflectivity-FFT reductions;
hysteresis, relaxation, and a full statistics suite.

**Publish** — every graph window is a durable **figure document**: save,
reopen, rename, and duplicate figures without losing errors, secondary
axes, styles, or annotations. **Publication Preview** edits that same
document at output size — tweak fonts, ticks, margins, axis breaks, and
annotations in a live WYSIWYG preview (drag the legend, right-click any
element), then Apply as one undoable change or Cancel cleanly. Export is
vector PDF/SVG (server-rendered matplotlib) that matches the screen:
rich-text labels (µ₀H, Å⁻¹, χ″…), journal size presets
(APS/Nature/thesis…), per-series styles, fills, color-mapped scatter,
and a multi-panel figure composer for Fig. 1(a)–(d)-style pages.

**Stay reproducible** — every correction is a replayable pipeline step
with a recalculation DAG, the recorded pipeline exports as a runnable Python
script, projects save to a single `.dwk` file, and everything is
scriptable through the public Python API (`import quantized.api as qz`:
load, fit, convert Origin projects, save tables), the HTTP API and a plugin
system.

**DiraCulator** — the built-in materials calculators (units, X-ray/neutron,
crystallography, SLD, semiconductors, superconductors, magnetism, optics,
vacuum, and more) also launch standalone: `diraculator` (or
`qz --calc`), with its own Start Menu entry in the Windows installer.

## Scope

Magnetometry / XRD / reflectometry / lab-data analysis. Electron-microscopy
tooling (EELS/EDS, imaging) is **out of scope** and lives in the separate
`fermiviewer` project.

## Run it

| Method | Command | Notes |
|--------|---------|-------|
| pipx (recommended) | `pipx install quantized-lab && qz` | isolated env, `qz` on PATH, no dev tools needed |
| uv tool | `uv tool install quantized-lab && qz` | same idea, via `uv` |
| pip | `pip install quantized-lab && qz` | into whatever env is active |
| Native installer | download from [Releases](https://github.com/pquarterman17/quantized/releases) | Windows `.exe` (NSIS, auto-updates), macOS `.dmg` (Apple silicon only — no Intel/x86-64 build), Linux `.deb` — no Python required |
| From source | see below | for development |

Requires **Python 3.11+** (`requires-python` in `pyproject.toml`; CI tests 3.11 and 3.13) and **Node.js 22+** (`engines` in `frontend/package.json`, pinned by `.nvmrc`; only needed to build the UI from source).

Once installed, `qz` serves the app at `http://127.0.0.1:8000` and opens a
browser tab. An empty library shows a **"Try an example"** list — pick one to
load a first-run example, or use **File ▸ Import ▸ Sample data…** (or **Add
demo dataset** in the **⌘K** palette) for an instant synthetic dataset, so a fresh
install has something to plot within seconds.

**From source — double-click a launcher** (builds the UI + installs deps on
first run, then opens the app in your browser):

- **Windows:** double-click `run.cmd`
- **macOS:** double-click `run.command` (first time: right-click → Open)

**Or one command** (after `uv` + Node.js are installed):

```bash
# first time only: build the UI bundle the app serves
cd frontend && npm install && npm run build && cd ..

uv run qz                 # serve on :8000 and open a browser tab
uv run qz --port 9000     # different port
uv run qz --no-browser    # headless (don't open a tab; never auto-exits)
uv run qz --desktop       # native window (needs: pip install quantized-lab[desktop]; see docs/desktop.md)
uv run qz --dev           # contributor mode: Vite HMR + reloading backend
uv run diraculator        # the materials calculators, standalone
```

The default mode behaves like an app: closing the last browser tab shuts
the server down (a page refresh doesn't). A tab that goes away without
closing (put to sleep or discarded by the browser, a crash, a suspended
computer) keeps the server for 24 hours of awake time; change that with
`QZ_AUTO_SHUTDOWN_IDLE_HOURS`. A running job is never cut off. Set
`QZ_AUTO_SHUTDOWN=0` to never shut down, use `--no-browser` for a persistent/headless server, or stop any mode
with **Ctrl+C** in its window. A busy port falls back to a free one
automatically, so the app and a standalone DiraCulator coexist.

Building your own wheel/sdist? Build the frontend **first** —
`cd frontend && npm ci && npm run build` — before `uv build`, or the wheel
ships without a UI.

## Documentation

- **[Wiki](https://github.com/pquarterman17/quantized/wiki)** — installation,
  getting started, feature guides, Origin interop
- **[Releases](https://github.com/pquarterman17/quantized/releases)** —
  installers + changelogs
- [`CHANGELOG.md`](https://github.com/pquarterman17/quantized/blob/main/CHANGELOG.md)
  — plain-language changes per release, Keep a Changelog format
- [`RELEASE.md`](https://github.com/pquarterman17/quantized/blob/main/RELEASE.md)
  — how releases are built and published
- In-app: **⌘K** command palette, **Help ▸ Keyboard shortcuts**, and
  **Help ▸ Text formatting** for the rich-text label syntax

## Architecture (for contributors)

Pure `io/` + `calc/` libraries (data in → results out, no web imports),
thin FastAPI `routes/`, a 500-line per-module ceiling, ~400-line React
component ceiling, and **golden tests** that freeze MATLAB outputs as the
parity oracle — enforced by tests, not convention. See
[`CLAUDE.md`](https://github.com/pquarterman17/quantized/blob/main/CLAUDE.md)
for the rules and
[`CONTRIBUTING.md`](https://github.com/pquarterman17/quantized/blob/main/CONTRIBUTING.md)
for the gate and the flake-fix evidence standard.

```bash
uv sync --group dev                    # backend deps
uv run python tools/gate.py            # the whole gate, one command (~8 min)

# what it runs, if you want to run a step by hand:
uv run pytest -n auto        # backend tests (+ `-m golden` for MATLAB parity)
uv run ruff check src tests tools && uv run mypy src
cd frontend && npm test && npm run build
```

License: Apache-2.0.
