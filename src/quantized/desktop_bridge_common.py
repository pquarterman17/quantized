"""Tiny helpers shared by more than one desktop-bridge mixin.

Both :mod:`quantized.desktop_bridge_dialogs` (``DesktopDialogBridge``) and
:mod:`quantized.desktop_bridge_pack` (``DesktopPackBridge``) need to resolve
pywebview's dialog-kind constants the same best-effort way (``webview`` is
an OPTIONAL extra — see either module's own doc for why the fallback
matters). Before this module existed each one carried its own private copy
of ``_dialog_kind``/``_FOLDER_DIALOG_DEFAULT``; review finding #10
(P1.7 "Pack Project" PR 4) promotes the one implementation here instead so
neither reaches across the other's underscore-prefixed surface, and a
future dialog kind is added in exactly one place.
"""

from __future__ import annotations

import os

from quantized.desktop_source_probe import volume_present
from quantized.heavy_import import heavy_imports

__all__ = [
    "FOLDER_DIALOG_DEFAULT",
    "OPEN_DIALOG_DEFAULT",
    "SAVE_DIALOG_DEFAULT",
    "dialog_kind",
    "start_directory",
]

# pywebview's documented dialog-kind constants. Resolved from the module
# when it is importable, with these as the fallback, because `webview` is
# an OPTIONAL extra (`pip install quantized-lab[desktop]`): requiring it merely
# to name a constant would make an importing module untestable on a plain
# install, even though the only part that genuinely needs pywebview is the
# window object the launcher injects.
OPEN_DIALOG_DEFAULT = 10
FOLDER_DIALOG_DEFAULT = 20
SAVE_DIALOG_DEFAULT = 30


def dialog_kind(name: str, fallback: int) -> int:
    """Resolve ``webview.<name>`` when the optional ``webview`` package is
    installed and defines an int-valued attribute of that name; otherwise
    ``fallback``."""
    try:
        with heavy_imports("webview"):
            import webview

        value = getattr(webview, name, fallback)
        return int(value) if isinstance(value, int) else fallback
    except ImportError:
        return fallback


def start_directory(directory: str) -> str:
    """Where a native dialog opens: ``directory`` when it is there, else the
    nearest folder above it that is, else the working directory.

    The shells drop a start folder that does not exist, and the dialog then
    opens wherever the system last was. After a project's folder was deleted or
    renamed, the folder above it is where the person will look.

    On a drive or share that does not answer nothing above is tried: every try
    can take most of a minute.
    """
    if not directory:
        return os.getcwd()
    try:
        current = os.path.abspath(directory)
        # The drive first: on a share that does not answer every look can take
        # most of a minute, so it is looked at once.
        if volume_present(current):
            if os.path.isdir(directory):
                return directory
            while (parent := os.path.dirname(current)) != current:
                if os.path.isdir(parent):
                    return parent
                current = parent
    except (OSError, ValueError):  # a malformed name: the working directory
        pass
    return os.getcwd()
