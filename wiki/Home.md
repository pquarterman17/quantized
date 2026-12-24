# quantized

**Plot, analyze, and publish lab data — magnetometry, X-ray/neutron
diffraction & reflectometry, transport, and any tabular dataset — in one
fast, reproducible app.**

Python (FastAPI) backend with golden-verified analysis math + a React
front end. Reads and writes OriginPro files. Apache-2.0. Current release:
**v0.49.0** (see [Releases](https://github.com/pquarterman17/quantized/releases)).

```bash
pipx install quantized-lab
qz               # the full app
diraculator      # just the materials calculators
```

## Start here

| If you want to… | Read |
|---|---|
| Install it | [[Installation]] |
| Get a first plot in five minutes | [[Getting Started|Getting-Started]] |
| See everything it can do | [[Features]] |
| Fix a problem | [[Troubleshooting]] |

## User guide

| Page | Covers |
|---|---|
| [[Importing Data|Importing-Data]] | Instrument formats, sniffing, import wizard, paste, re-import |
| [[Worksheets]] | Column types, label rows, formulas, filters, masking, cell formatting |
| [[Plotting]] | Plot windows, pointer tool, panels, plot kinds, axes, curves, legends, notes |
| [[Statistics Plots|Statistics-Plots]] | Box, violin, histogram, CDF, Q-Q, Pareto, ridgeline and more |
| [[Curve Fitting|Curve-Fitting]] | 70+ models, custom equations, global/batch/ODR, ranges, statistics, bumps/DREAM |
| [[Analysis Tools|Analysis-Tools]] | Peaks, baselines, XRD/RSM, reflectivity, magnetometry, signal processing, statistics |
| [[Figures & Publication|Figures-and-Publication]] | Figure documents, Publication Preview, Figure Page, vector export, rich-text labels |
| [[Origin Interop|Origin-Interop]] | Reading/writing `.opj`/`.opju`, `qz convert`, `.ogs`, templates, COM bridge |
| [[Workspaces & Reproducibility|Workspaces-and-Reproducibility]] | `.dwk` files, pipelines, recalculation, macros, templates, batch |
| [[DiraCulator]] | The materials calculators, in-app and standalone |
| [[Keyboard Shortcuts|Keyboard-Shortcuts]] | Every key, by area |
| [[Tutorials]] | Worked end-to-end workflows |

## For scripters and developers

| Page | Covers |
|---|---|
| [[Scripting & API|Scripting-and-API]] | `import quantized.api`, the `qz` CLI, the HTTP API, headless recipes |
| [[Plugins]] | Adding your own parsers and pipeline steps |
| [CONTRIBUTING.md](https://github.com/pquarterman17/quantized/blob/main/CONTRIBUTING.md) | Dev setup, the gate, review rules |

## Links

- [Releases](https://github.com/pquarterman17/quantized/releases) — installers + release notes
- [CHANGELOG](https://github.com/pquarterman17/quantized/blob/main/CHANGELOG.md) — every change, per release
- [PyPI: quantized-lab](https://pypi.org/project/quantized-lab/)
- [Issue tracker](https://github.com/pquarterman17/quantized/issues)

## Scope

Magnetometry / XRD / reflectometry / transport / generic lab data.
Electron-microscopy tooling (EELS/EDS, imaging) is out of scope — it lives
in the sibling `fermiviewer` project.
