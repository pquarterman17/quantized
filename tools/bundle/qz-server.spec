# PyInstaller spec — self-contained quantized server sidecar.
# Build (from the repo root, frontend already built into src/quantized/web):
#   uv run pyinstaller tools/bundle/qz-server.spec --noconfirm
# Output: dist/qz-server/ (one-dir; numpy/scipy BLAS + matplotlib + the analysis extras).

import importlib.util
from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules  # noqa: F401

ROOT = Path(SPECPATH).resolve().parents[1]  # noqa: F821 — SPECPATH is injected

# cli.py launches uvicorn via the import STRING "quantized.app:app", which
# PyInstaller's static analysis can't follow — so app.py and every router /
# calc / io submodule must be force-collected, or the frozen sidecar boots
# straight into ModuleNotFoundError.
hidden = [
    # uvicorn's dynamically-imported workers / loops
    "uvicorn.logging",
    "uvicorn.loops.auto",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan.on",
    # the *.auto dispatchers above import these concrete impls in a try/except;
    # pin them so the frozen build always has an HTTP + WebSocket transport
    # (the /api/ws lifecycle socket would silently fail otherwise).
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.http.httptools_impl",
    "uvicorn.protocols.websockets.websockets_impl",
    "uvicorn.protocols.websockets.websockets_sansio_impl",
]
hidden += collect_submodules("quantized")

# The analysis extras (pyproject [project.optional-dependencies]: stats,
# wavelets, bumps, office) ride in the installer, because an installed-app user
# cannot `pip install` them (plan item 49). release.yml syncs them with
# `uv sync --extra ...`; every package below is imported lazily INSIDE a calc
# function (heavy_imports), which PyInstaller's static analysis cannot see, so
# each one is collected explicitly. A package that is not installed is skipped
# rather than failing the build, so a lean local build still works; the
# release smoke (tools/bundle/smoke_extras.py) is what fails if one is missing.
#   stats:    statsmodels (GLM, ARIMA, ADF, LOWESS) + lifelines (survival, Cox)
#   wavelets: pywt
#   bumps:    bumps (amoeba / lm / de / DREAM) and its dream sampler
#   office:   docx + pptx (their default .docx/.pptx templates are data files)
extra_datas = []
for pkg, whole_package in (
    ("statsmodels", False),
    ("lifelines", True),
    ("pywt", True),
    ("bumps", True),
    ("docx", True),
    ("pptx", True),
):
    if importlib.util.find_spec(pkg) is None:
        continue
    if whole_package:
        hidden += collect_submodules(pkg)
    # statsmodels is ~1,700 modules; take only the submodules the calc layer
    # imports (below) and let PyInstaller follow their imports.
    extra_datas += collect_data_files(pkg)
if importlib.util.find_spec("statsmodels") is not None:
    hidden += [
        "statsmodels.api",
        "statsmodels.tsa.arima.model",
        "statsmodels.tsa.stattools",
        "statsmodels.nonparametric.smoothers_lowess",
    ]

a = Analysis(  # noqa: F821
    [str(ROOT / "tools" / "bundle" / "qz_entry.py")],
    pathex=[str(ROOT / "src")],
    # collect_data_files sweeps EVERY non-.py file under the installed
    # "quantized" package tree (recursively, preserving the package-relative
    # directory layout) — the built SPA (quantized/web/**, served by the
    # sidecar at / — app.py looks for it at Path(__file__).parent / "web",
    # i.e. <bundle>/quantized/web), calc/element_data.json,
    # calc/refl_sld_presets.json, samples/demo_vsm.csv, and any future data
    # file added anywhere in the package. A single file listing here
    # (the previous approach) silently drops every OTHER package data file:
    # only src/quantized/web ever shipped, so the installed app 500'd on
    # /api/reference/elements, /api/reflectivity/presets, and
    # /api/samples/demo the moment those routes tried to read their JSON/CSV
    # from disk. Preserving the package-relative layout also matters for
    # Path(__file__).parent-based loaders (e.g. calc/element_data.py): the
    # frozen module's __file__ resolves under the same <bundle>/quantized/...
    # tree, so the sibling data file is still right next to it.
    # Nested CLAUDE.md files are agent instructions, not package data.
    datas=collect_data_files("quantized", excludes=["**/CLAUDE.md"]) + extra_datas,
    hiddenimports=hidden,
    excludes=[
        # dev/test-only heavyweights that must never ride along.
        # NOTE: matplotlib stays IN — quantized renders vector (PDF/SVG)
        # publication export server-side via the Agg backend (calc/figure.py).
        "pytest", "mypy", "ruff", "PyInstaller",
        "tkinter", "IPython",
    ],
    noarchive=False,
)

pyz = PYZ(a.pure)  # noqa: F821

exe = EXE(  # noqa: F821
    pyz,
    a.scripts,
    exclude_binaries=True,
    name="qz-server",
    console=True,   # logs visible when run standalone; the Tauri shell spawns
    icon=None,      # it CREATE_NO_WINDOW anyway
)

coll = COLLECT(  # noqa: F821
    exe,
    a.binaries,
    a.datas,
    name="qz-server",
)
