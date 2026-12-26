"""Figure export through the desktop bridge
(:class:`~quantized.desktop_bridge.DesktopApi` mixin).

The page sends the rendered bytes, a format, a title, and which project and
data file the graph is about. It never sends a destination.

**Where an unasked write goes**, first that applies:

1. the folder of this graph's last export here, made in the same project;
2. else the folder of the project file, if this process holds the write grant
   for that project (the person saved or opened it);
3. else, for a project never saved, the folder of the data file, if this
   process holds the read grant for that file (the person picked it);
4. else nothing is written: the page is told a Save dialog is needed.

Such a write only ever creates a new file (``O_EXCL``), numbering the name
until it is free; it never replaces one, whoever wrote it. A file is replaced
only after the person's own Save dialog confirmed that very name. Only a
figure's own formats are written, and the bytes must look like one. A write
grants nothing: the new file can be neither read nor written through any
other method.

The "last export" memory lives in this process only.
"""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from collections import OrderedDict
from typing import Any

from quantized import desktop_project_open as project_open
from quantized.desktop_bridge_common import SAVE_DIALOG_DEFAULT, dialog_kind, start_directory
from quantized.desktop_consent import (
    consented_path,
    consented_write_path,
    is_declared_source,
    normalize_path,
)
from quantized.desktop_save_errors import failed_write

__all__ = ["FIGURE_FORMATS", "DesktopFigureBridge"]

# Format (= extension) -> how its bytes start.
FIGURE_FORMATS: dict[str, tuple[bytes, ...]] = {
    "pdf": (b"%PDF-",),
    "svg": (b"<?xml", b"<svg"),
    "eps": (b"%!PS",),
    "png": (b"\x89PNG\r\n\x1a\n",),
    "tiff": (b"II*\x00", b"MM\x00*"),
}
_UNSAFE = re.compile(r'[\\/:*?"<>|\x00-\x1f\x7f]')
_DEVICES = {"con", "prn", "aux", "nul"} | {f"{p}{n}" for p in ("com", "lpt") for n in range(10)}
_MAX_STEM_BYTES = 200
_MAX_REMEMBERED = 256
_MAX_NUMBER = 1000
_NOT_A_FIGURE = "refusing to write — that is not a figure file"


def _file_name(title: str, fmt: str) -> str:
    """``title`` as one file name in a folder, with the format's extension."""
    stem = _UNSAFE.sub("_", str(title)).strip().strip(".").strip()
    stem = stem.encode("utf-8", "replace")[:_MAX_STEM_BYTES].decode("utf-8", "ignore").rstrip(". ")
    if stem.split(".")[0].strip().lower() in _DEVICES:
        stem = f"_{stem}"
    return f"{stem or 'figure'}.{fmt}"


def _numbered(path: str, number: int) -> str:
    stem, extension = os.path.splitext(path)
    return path if number < 2 else f"{stem} ({number}){extension}"


def _first_free(path: str) -> str:
    number = 1
    while os.path.lexists(_numbered(path, number)) and number < _MAX_NUMBER:
        number += 1
    return _numbered(path, number)


def _create(path: str, content: bytes) -> str:
    """Write ``content`` to ``path``, or the first numbered name not taken.
    Never opens an existing file; a failed write leaves nothing behind."""
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0)
    for number in range(1, _MAX_NUMBER + 1):
        target = _numbered(path, number)
        try:
            handle = os.open(target, flags, 0o666)
        except FileExistsError:
            continue
        try:
            with os.fdopen(handle, "wb") as f:
                f.write(content)
                f.flush()
                os.fsync(f.fileno())
        except BaseException:
            os.unlink(target)  # ours: O_EXCL created it just above
            raise
        return target
    raise OSError("too many files of that name")


def _replace(path: str, content: bytes) -> str:
    """The person confirmed this name: swap the new file in whole, with the old
    one's permissions."""
    if not os.path.lexists(path):
        return _create(path, content)
    handle, temporary = tempfile.mkstemp(prefix=".qz-figure-", dir=os.path.dirname(path))
    try:
        with os.fdopen(handle, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        shutil.copymode(path, temporary)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
    return path


def _forbidden(path: str) -> str | None:
    if is_declared_source(path) or project_open._was_imported(path):
        name = os.path.basename(path)
        return f"refusing to write — {name} is a data file you imported. Choose another name."
    return None


class DesktopFigureBridge:
    """See the module doc. ``self._window`` is ``DesktopApi``'s."""

    _window: Any

    def __init__(self) -> None:
        # (project, graph) -> the folder its last export went to.
        self._figure_folders: OrderedDict[tuple[str, str], str] = OrderedDict()
        # The last Save dialog's answer (path, format, may replace), unspent.
        self._figure_pick: tuple[str, str, bool] | None = None

    def _figure_candidates(self, graph: str, project_path: str, source_path: str) -> list[str]:
        identity = (normalize_path(project_path) or "") if project_path else ""
        found: list[str] = []
        last = self._figure_folders.get((identity, graph))
        if last is not None:
            found.append(last)
        if project_path:
            granted = consented_write_path(identity)
            if granted is not None:
                found.append(os.path.dirname(granted))
        elif source_path:
            source = consented_path(normalize_path(source_path) or "")
            if source is not None:
                found.append(os.path.dirname(source))
        return [folder for folder in found if os.path.isdir(folder)]

    def _remember_figure(self, graph: str, project_path: str, written: str) -> None:
        key = ((normalize_path(project_path) or "") if project_path else "", graph)
        self._figure_folders.pop(key, None)
        self._figure_folders[key] = os.path.dirname(written)
        while len(self._figure_folders) > _MAX_REMEMBERED:
            self._figure_folders.popitem(last=False)

    def pick_figure_file(
        self, fmt: str, name: str, graph: str, project_path: str, source_path: str
    ) -> dict[str, Any]:
        """Native SAVE dialog for one figure. The answer is kept here for the
        next ``write_figure(picked=True)`` of the same format, and only that.
        It is not a project write grant. Cancel is ``{"path": None}``."""
        self._figure_pick = None
        if self._window is None:
            return {"path": None, "error": "no window attached"}
        if fmt not in FIGURE_FORMATS:
            return {"path": None, "error": _NOT_A_FIGURE}
        folders = self._figure_candidates(graph, project_path, source_path)
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("SAVE_DIALOG", SAVE_DIALOG_DEFAULT),
                directory=start_directory(folders[0] if folders else ""),
                save_filename=_file_name(name, fmt),
                file_types=(f"{fmt.upper()} figures (*.{fmt})", "All files (*.*)"),
            )
        except Exception as exc:  # noqa: BLE001 - reported to JS, never raised into it
            return {"path": None, "error": str(exc)}
        if not chosen:
            return {"path": None}
        first = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        resolved = normalize_path(str(first))
        if resolved is None:
            return {"path": None, "error": "that file name cannot be used"}
        confirmed = resolved.lower().endswith(f".{fmt}")
        if not confirmed:  # the dialog asked about another name than we will write
            resolved = _first_free(f"{resolved}.{fmt}")
        if (why := _forbidden(resolved)) is not None:
            return {"path": None, "error": why}
        self._figure_pick = (resolved, fmt, confirmed)
        return {"path": resolved}

    def write_figure(
        self,
        content: bytes,
        fmt: str,
        name: str,
        graph: str,
        project_path: str,
        source_path: str,
        picked: bool,
    ) -> dict[str, Any]:
        """Write one rendered figure (the module doc's rule). ``picked`` spends
        the last dialog answer; otherwise the destination is derived, and
        ``{"ok": False, "needs_dialog": True}`` means there is none."""
        pick, self._figure_pick = self._figure_pick if picked else None, None
        if not content.startswith(FIGURE_FORMATS.get(fmt, ())):
            return {"ok": False, "error": _NOT_A_FIGURE}
        if picked:
            if pick is None or pick[1] != fmt:
                return {"ok": False, "error": "no file was chosen for this figure"}
            path, _fmt, confirmed = pick
            if (why := _forbidden(path)) is not None:
                return {"ok": False, "error": why}
            try:
                path = (_replace if confirmed else _create)(path, content)
            except OSError as exc:
                return failed_write(exc, path)
            self._remember_figure(graph, project_path, path)
            return {"ok": True, "path": path}
        for folder in self._figure_candidates(graph, project_path, source_path):
            target = os.path.join(folder, _file_name(name, fmt))
            try:
                written = _create(target, content)
            except PermissionError:
                continue  # this folder takes no files: the next, else a dialog
            except OSError as exc:
                return failed_write(exc, target)
            self._remember_figure(graph, project_path, written)
            return {"ok": True, "path": written}
        return {"ok": False, "needs_dialog": True}
