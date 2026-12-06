"""The figure face the app ships: Arimo (metric-compatible with Arial).

One family draws every figure text on screen (the plot canvas loads the same
design as WOFF2) and in every matplotlib export, so a figure no longer depends
on which fonts the host happens to carry (Arial on Windows, Helvetica on macOS,
Liberation Sans or DejaVu on Linux). The four static TTFs live in
``quantized/fonts`` (instanced from the upstream variable fonts, see
``fonts/SOURCES.txt``) and are registered with matplotlib's font manager the
first time a render or a font list needs them.

Pure layer: matplotlib's ``font_manager`` only (no fastapi/pydantic).
"""

from __future__ import annotations

import threading
from pathlib import Path

from quantized.heavy_import import heavy_imports

__all__ = ["BUNDLED_FAMILY", "BUNDLED_FONT_FILES", "FONTS_DIR", "ensure_bundled_fonts"]

BUNDLED_FAMILY = "Arimo"
FONTS_DIR = Path(__file__).resolve().parent.parent / "fonts"
BUNDLED_FONT_FILES = (
    "Arimo-Regular.ttf",
    "Arimo-Bold.ttf",
    "Arimo-Italic.ttf",
    "Arimo-BoldItalic.ttf",
)

_LOCK = threading.Lock()
_DONE = False


def ensure_bundled_fonts() -> None:
    """Register the bundled TTFs with matplotlib's font manager (once per
    process; later calls return at once). A missing file is skipped, so a
    stripped install degrades to the old host-font resolution."""
    global _DONE
    if _DONE:
        return
    with _LOCK:
        if _DONE:
            return
        with heavy_imports("matplotlib.font_manager"):
            import matplotlib.font_manager as font_manager

            have = {Path(f.fname).name for f in font_manager.fontManager.ttflist}
            for name in BUNDLED_FONT_FILES:
                path = FONTS_DIR / name
                if path.is_file() and name not in have:
                    font_manager.fontManager.addfont(str(path))
        _DONE = True
