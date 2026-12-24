# Installation

The PyPI **distribution** name is `quantized-lab` (plain `quantized` was
taken by an unrelated abandoned package). Everything else — the importable
package and the commands — is plain `quantized` / `qz`.

## Pick one

| Method | Command | Notes |
|--------|---------|-------|
| pipx (recommended) | `pipx install quantized-lab` | isolated env, `qz` on PATH |
| uv tool | `uv tool install quantized-lab` | same idea, via uv |
| pip | `pip install quantized-lab` | into the active environment |
| Native installer | [Releases](https://github.com/pquarterman17/quantized/releases) | Windows `.exe` (NSIS, auto-updating), macOS `.dmg` (**Apple silicon only** — no Intel build), Linux `.deb`. No Python needed. |
| From source | see below | for development |

The pip routes need Python ≥ 3.11.

## Optional extras

The core install is lean; heavier features are opt-in. Install with e.g.
`pipx install "quantized-lab[stats,wavelets]"`.

| Extra | Enables |
|---|---|
| `desktop` | `qz --desktop` native window (pywebview) |
| `office` | Word `.docx` / PowerPoint `.pptx` report export |
| `stats` | GLM, survival analysis, Cox PH (statsmodels, lifelines) |
| `wavelets` | CWT / DWT / wavelet denoise in signal processing |
| `bumps` | bumps fit engine with DREAM posterior sampling |
| `client` | `quantized.client` — talk to an already-running `qz` server |
| `origin-com` | Windows-only live **Send to Origin (COM)** |

The **desktop installers already include** the `stats`, `wavelets`,
`bumps` and `office` extras. A feature whose extra is missing refuses with
a message naming the extra to install (or, in the installed app, asking you
to reinstall/update).

## Running

```bash
qz                      # serve on :8000 + open a browser tab
qz --port 9000          # different port
qz --no-browser         # headless server (never auto-exits)
qz --desktop            # native window (needs the [desktop] extra)
qz --dev                # contributor mode: Vite HMR + reloading backend
diraculator             # the materials calculators, standalone
diraculator --desktop   # ...as a small native window
```

More commands (e.g. `qz convert` for Origin projects) are on
[[Scripting & API|Scripting-and-API]].

Behaviour worth knowing:

- **Closing the last browser tab shuts the server down** (a refresh
  doesn't). Opt out with `QZ_AUTO_SHUTDOWN=0`, or use `--no-browser`.
  Ctrl+C in the terminal stops any mode.
- **A busy port falls back to a free one automatically** (with a printed
  note) unless you passed `--port` — so the full app and a standalone
  DiraCulator run side by side.
- The **Windows installer** adds two Start Menu entries, *Quantized* and
  *DiraCulator*. Installed apps pick up new releases on next launch.
- macOS: if the system blocks a downloaded app (or the `run.command`
  launcher) on first launch, right-click it → **Open**.

## From source

Double-click a launcher (builds the UI and installs deps on first run):
`run.cmd` on Windows, `run.command` on macOS.

Or, with `uv` and Node.js installed:

```bash
git clone https://github.com/pquarterman17/quantized.git
cd quantized
uv sync --group dev
cd frontend && npm ci && npm run build && cd ..
uv run qz
```

Building your own wheel? Build the frontend **first**, or the wheel ships
without a UI. Contributor workflow: see
[CONTRIBUTING.md](https://github.com/pquarterman17/quantized/blob/main/CONTRIBUTING.md).

## Updating

| Installed with | Update with |
|---|---|
| pipx | `pipx upgrade quantized-lab` |
| uv tool | `uv tool upgrade quantized-lab` |
| pip | `pip install -U quantized-lab` |
| Native installer | automatic on next launch |

Workspaces saved by a newer build may not open in an older one — see
[[Workspaces & Reproducibility|Workspaces-and-Reproducibility]].
