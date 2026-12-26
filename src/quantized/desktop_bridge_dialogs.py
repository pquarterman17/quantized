"""Native-dialog + project-file-READ half of :mod:`quantized.desktop_bridge`'s
``DesktopApi``.

Split out once ``desktop_bridge.py`` was about to cross the repo's 500-line
god-module ceiling (``tests/test_repo_integrity.py``) — the I2 audit fix
(P0-3/P1-1, ``plans/archive/ORIGIN_REPLACEMENT_ONE_WEEK_SPRINT.md``) adds five new
``project_lock_*`` bridge methods to that module, which would have pushed it
over.

**The seam:** everything here either invokes a native OS dialog
(``self._window.create_file_dialog``) or is the READ-side project-file path
those dialogs feed into (``open_project_file`` / ``read_project_file`` /
their shared ``_read_granted`` helper). What stays in ``desktop_bridge.py``
itself is the WRITE side — ``write_project_file`` (now also verifying a lock
token) — and the new lock bridge methods, which is the part this slice
actually needed room to grow.

This is a MIXIN, not a standalone class: ``DesktopApi`` in
``desktop_bridge.py`` inherits from :class:`DesktopDialogBridge` so the
routes see ONE object with every method on it directly. ``self._window`` and
``self.attach()`` are provided by ``DesktopApi.__init__``/``attach`` — this
module only declares the attribute's type, exactly the same "every method
is written as if the caller were hostile; the protection is a real OS
dialog, not this class" contract ``desktop_bridge.py``'s own module doc
states, unchanged by the split.
"""

from __future__ import annotations

import io
import os
from typing import Any

from quantized import desktop_file_identity
from quantized import desktop_project_open as project_open
from quantized.desktop_bridge_common import (
    FOLDER_DIALOG_DEFAULT,
    OPEN_DIALOG_DEFAULT,
    SAVE_DIALOG_DEFAULT,
    dialog_kind,
    start_directory,
)
from quantized.desktop_consent import (
    clear_dir_grants,
    consented_path,
    consented_write_path,
    grant_paths,
    grant_read_dir,
    grant_write_path,
    is_consented,
    is_declared_source,
    is_dir_consented,
    normalize_path,
)
from quantized.desktop_consent_sources import (
    declare_sources_from_read,
    is_eligible_declared_source,
    record_inspected_source,
)
from quantized.desktop_project_file import extract_declared_source_paths
from quantized.desktop_source_probe import folder_missing, probe_source_path

__all__ = ["DesktopDialogBridge", "IMPORT_FILE_TYPES", "PROJECT_FILE_TYPES"]

# Shown in the native dialog's format dropdown. Mirrors the frontend's
# IMPORT_ACCEPT list; "All files" stays LAST but present, because an instrument
# writing an unregistered extension is common and a dialog that cannot open it
# would be worse than a permissive filter. tests/test_desktop_import_filter.py
# asserts "Data files" lists every extension io/registry.py reads, and
# tests/test_io_registry_text_fallback.py that it lists nothing else.
IMPORT_FILE_TYPES: tuple[str, ...] = (
    (
        "Data files (*.dat;*.csv;*.txt;*.tsv;*.xy;*.xye;*.raw;*.brml;*.xrdml;"
        "*.opj;*.opju;*.spc;*.dx;*.jdx;*.cif;*.refl;"
        "*.ort;*.pnr;*.datA;*.datB;*.datC;*.datD;*.nc;*.cdf;*.xlsx;*.xlsm;*.xls;*.opus;"
        "*.h5;*.hdf5;*.nxs;*.mat;*.ibw;*.curves;*.nid;*.spm;"
        "*.3ds;*.gsi;*.axz;*.msa;*.png;*.tif;*.tiff;*.jpg;*.jpeg;"
        # Bruker OPUS numbered files (sample.0, sample.1, ...), sniffed by magic.
        "*.0;*.1;*.2;*.3;*.4;*.5;*.6;*.7;*.8;*.9)"
    ),
    "Origin projects (*.opj;*.opju)",
    "All files (*.*)",
)

# The native dialog's format filter for a Quantized project (a ".dwk" is JSON
# under the hood — see lib/workspace.ts's serialization — so ".json" stays
# openable too, mirroring the frontend's ".dwk,.json" browser-input accept).
PROJECT_FILE_TYPES: tuple[str, ...] = (
    "Quantized projects (*.dwk;*.json)",
    "All files (*.*)",
)
# Open…: the same data list with project files added, so one dialog takes both.
OPEN_FILE_TYPES: tuple[str, ...] = (
    IMPORT_FILE_TYPES[0].replace("Data files (", "Projects and data files (*.dwk;*.json;"),
    PROJECT_FILE_TYPES[0],
    "All files (*.*)",
)


def _is_data_file(path: str) -> bool:
    """A known data extension. Anything else is read as a project, as before."""
    patterns = IMPORT_FILE_TYPES[0].split("(")[1].rstrip(")").lower().split(";")
    return os.path.splitext(path)[1].lower() in {p.lstrip("*") for p in patterns}


class DesktopDialogBridge:
    """Mixin providing every native-dialog and project-READ method.
    See this module's doc for why it is a mixin rather than its own object."""

    _window: Any  # set by DesktopApi.__init__ / .attach()
    _picked: str | None = None  # the project Open… answered with, not read yet

    # -- dialogs ------------------------------------------------------------

    def pick_files(self, directory: str = "", multiple: bool = True) -> dict[str, Any]:
        """Open a native open-file dialog; return the chosen paths.

        The returned paths are CONSENTED as a side effect, which is what lets
        the ordinary import route read them even from a network share outside
        the allowed roots. They are returned already ``realpath``-normalized so
        the frontend sends back exactly the string the guard will match.

        Cancelling is not an error: it returns an empty list, because a user
        backing out of a dialog is a normal outcome and should not surface as a
        failure toast.
        """
        if self._window is None:
            return {"paths": [], "error": "no window attached"}
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("OPEN_DIALOG", OPEN_DIALOG_DEFAULT),
                directory=start_directory(directory),
                allow_multiple=multiple,
                file_types=IMPORT_FILE_TYPES,
            )
        except Exception as exc:  # noqa: BLE001 - reported to JS, never raised into it
            return {"paths": [], "error": str(exc)}
        if not chosen:
            return {"paths": []}  # cancelled
        granted = grant_paths(list(chosen))
        project_open.note_imported(granted)
        return {"paths": granted}

    def pick_directory(self, directory: str = "") -> dict[str, Any]:
        """Open a native folder dialog — the working-directory selector.

        A directory grants NO read consent by itself (consent is per file, see
        desktop_consent), so this only supplies a starting point for later file
        dialogs and a label for the working-path list. See
        `pick_relink_directory` below for the ONE folder dialog that DOES
        grant something — a deliberately separate method, not a flag on this
        one, so this docstring's "grants NO read consent" claim stays true
        for every existing caller unchanged.
        """
        if self._window is None:
            return {"path": None, "error": "no window attached"}
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("FOLDER_DIALOG", FOLDER_DIALOG_DEFAULT),
                directory=start_directory(directory),
            )
        except Exception as exc:  # noqa: BLE001
            return {"path": None, "error": str(exc)}
        if not chosen:
            return {"path": None}  # cancelled
        first = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        try:
            return {"path": os.path.realpath(str(first))}
        except (OSError, ValueError) as exc:
            return {"path": None, "error": str(exc)}

    def pick_relink_directory(self, directory: str = "") -> dict[str, Any]:
        """Native folder dialog for the relink panel's "Browse..." control
        (C1). Unlike `pick_directory` above, the folder returned here IS
        immediately granted READ-ONLY consent to inspect itself and its
        descendants for the rest of this process, until revoked
        (`revoke_relink_dir` below; also project-change and app-exit — see
        `desktop_consent`'s module doc) — this dialog return IS the
        deliberate consent gesture, the same "the dialog itself is the
        proof" precedent `pick_files` already relies on for its own
        (per-file) grant. Never satisfies a write-consent check, never
        widens `/import`'s existing root confinement (an unrelated guard),
        and is reachable only from this native dialog's own return — a
        typed/pasted path can never produce a grant through this or any
        other method.
        """
        if self._window is None:
            return {"path": None, "error": "no window attached"}
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("FOLDER_DIALOG", FOLDER_DIALOG_DEFAULT),
                directory=start_directory(directory),
            )
        except Exception as exc:  # noqa: BLE001
            return {"path": None, "error": str(exc)}
        if not chosen:
            return {"path": None}  # cancelled
        first = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        granted = grant_read_dir(str(first))
        if granted is None:
            return {"path": None, "error": "selected path is not a readable directory"}
        return {"path": granted}

    def revoke_relink_dir(self) -> dict[str, Any]:
        """Revoke every directory grant minted by `pick_relink_directory`
        this session. Called by the frontend when the relink panel closes
        (Cancel, the window's own close, or a completed commit) so the
        read-only grant never outlives the session that asked for it.
        Idempotent — safe to call with nothing granted."""
        clear_dir_grants()
        return {"ok": True}

    # -- path status --------------------------------------------------------

    def path_status(self, path: str) -> dict[str, Any]:
        """Distinguish "missing" from "temporarily offline" (#31).

        A vanished network share and a deleted file look identical to a naive
        ``exists()`` check, and treating the first as the second is how an app
        talks a user into re-picking or discarding a source that is fine and
        will be back. So a file is only ``missing`` when the volume it lives on
        is demonstrably present; when the volume itself is gone, that is
        ``offline`` and nothing downstream should offer to clean it up.
        """
        try:
            resolved = os.path.realpath(path)
        except (OSError, ValueError):
            return {"state": "invalid"}
        # P1.1 (project reopen): delegate to the SAME reachability decision
        # relink's `probe_source` uses, so an ACL-blocked file reports
        # ``permission_denied`` (it is present — "not found" would tell the
        # user their project is gone) and a directory reports ``invalid``.
        # No checksum: this is the consent-free reachability check only.
        probed = probe_source_path(resolved, compute_checksum=False)
        out: dict[str, Any] = {"state": probed["state"], "path": resolved}
        # A save can write a deleted file anew, but not into a deleted folder.
        if out["state"] == "missing" and folder_missing(resolved):
            out["folder_missing"] = True
        return out

    # -- source probing / relink (P1.7) --------------------------------------

    def probe_source(self, path: str) -> dict[str, Any]:
        """Reachability + fingerprint of a dataset's recorded SOURCE path, for
        relink's missing/offline/changed/permission-denied distinction
        (P1.7 box 4). See ``desktop_bridge.py``'s module doc for the full
        consent ruling; the short version is that a checksum is computed
        only when `path` is read-consented, never for the reachability
        check itself. Two independent grants can satisfy that, checked with
        equal weight: an exact per-file grant (`is_consented` — e.g. a
        relink OLD path, already declared by the open project) or a C1
        directory grant covering it (`is_dir_consented` — e.g. a relink
        CANDIDATE path under a `pick_relink_directory`-granted new root).
        Neither is a write grant; this method only ever reads."""
        try:
            resolved = os.path.realpath(path)
        except (OSError, ValueError):
            return {"state": "invalid"}
        under_folder = is_dir_consented(resolved)
        consented = is_consented(resolved) or under_folder
        probed = probe_source_path(resolved, compute_checksum=consented)
        if under_folder and probed["state"] == "ok":
            record_inspected_source(resolved, path)  # survives the panel closing
        return probed

    def grant_source_paths(self, paths: list[str]) -> dict[str, Any]:
        """Extend READ consent to paths the CALLER ASSERTS are a dataset's
        source in the project open in this app — NOT taken on faith (P1-A
        fix; see ``desktop_bridge.py``'s doc). Intersected against the
        server-tracked declared-source set before ever reaching
        `grant_paths`; anything not declared is silently dropped. A project
        file the page wrote cannot put a never-eligible path there (see
        ``desktop_consent_sources``)."""
        eligible: list[str] = []
        for p in paths:
            try:
                resolved = os.path.realpath(p)
            except (OSError, ValueError):
                continue
            if is_eligible_declared_source(resolved):
                eligible.append(resolved)
        granted = grant_paths(eligible)
        project_open.note_imported(granted)
        return {"paths": granted}

    # -- project save destination (write itself lives in DesktopApi) --------

    def save_file_dialog(self, suggested_name: str = "", directory: str = "") -> dict[str, Any]:
        """Open a native SAVE dialog and grant WRITE consent for the chosen
        destination — read consent is a separate, unaffected grant (see
        desktop_consent's module doc): picking where to save never authorizes
        reading anything.

        P1.2 box 4: if the chosen destination is a path the OPEN project's
        own payload declared as a dataset's ``source.path``
        (``is_declared_source``), NOTHING is granted — the user picked their
        own raw source file in the save dialog, which ``write_project_file``
        would refuse anyway, but refusing here means a stray write-consent
        grant for that path is never even minted, and the frontend gets a
        distinguishable error instead of a generic "could not grant" one.

        `directory` seeds where the dialog opens (P1.1 "working-directory
        selection affects the next chooser") — the frontend passes its
        current working path, exactly as it does for `pick_files` and
        `open_project_file`; empty falls back to the process cwd.

        Cancelling returns ``{"path": None}``, same non-error convention as
        every other dialog method here."""
        if self._window is None:
            return {"path": None, "error": "no window attached"}
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("SAVE_DIALOG", SAVE_DIALOG_DEFAULT),
                directory=start_directory(directory),
                save_filename=suggested_name or "project.dwk",
                file_types=PROJECT_FILE_TYPES,
            )
        except Exception as exc:  # noqa: BLE001 - reported to JS, never raised into it
            return {"path": None, "error": str(exc)}
        if not chosen:
            return {"path": None}  # cancelled
        first = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        try:
            resolved = os.path.realpath(str(first))
        except (OSError, ValueError) as exc:
            return {"path": None, "error": str(exc)}
        if is_declared_source(resolved):
            why: str | None = "refusing to save — that path is a data source of the open project"
        else:
            why = project_open.refusal(resolved)
        if why is not None:  # the page says it and opens the dialog again
            return {"path": None, "error": why, "choose_again": True}
        granted = grant_write_path(resolved)
        if granted is None:
            return {"path": None, "error": "could not grant write consent"}
        desktop_file_identity.dialog_answered(granted)  # the person confirmed a project save
        return {"path": granted}

    # -- project open (P1.1 C3's "minimal read path") ------------------------

    def _read_granted(self, path: str) -> dict[str, Any]:
        """Shared by `open_project_file` (after a fresh pick) and
        `read_project_file` (an already-consented path, no new dialog):
        read `path` IN-PROCESS if EITHER a read or a write grant covers it —
        a project saved earlier this session is reopenable without a second
        dialog even though `save_file_dialog` only ever granted WRITE.

        P1.7 (P1-A fix): a successful read here IS a project open/reopen, so
        it also replaces the declared-source set (what `grant_source_paths`
        enforces against) with what this payload names. Never runs on an
        error read, nor on a save.

        **Page-authored content never establishes eligibility.** If this process
        wrote the file for the page (by path, filesystem identity or exact
        content), or only a save dialog covers it, the new set is what the
        payload names AND was eligible before this read or when that content
        was written. A file
        the person opened that the page never wrote declares all it names.
        Write protection always covers everything named. Full rule:
        ``desktop_consent_sources``.

        P1.7 PR 3 ("Pack Project"): `base_dir=os.path.dirname(granted)` is
        passed through so a packed project's `kind: "bundle"` sources
        resolve to their RESOLVED, ABSOLUTE bundle copies and become
        declared sources too — under those absolute paths, not the
        (possibly long-gone) original machine's paths.

        This backend half does not itself accept a bundle-RELATIVE path
        anywhere `grant_source_paths` or relink can act on it:
        `grant_source_paths` (below) `os.path.realpath`s whatever the
        caller sends against the process's OWN cwd, which is not the
        bundle directory, so a raw `"sources/raw.csv"` string is never
        eligible here — only the absolute resolved copy this method
        declares is. The frontend half of PR 3 (a separate branch/agent)
        is what makes that work in practice: it resolves every `kind:
        "bundle"` source to an absolute path AT PARSE TIME (using the
        `.dwk`'s own directory as `projectDir`), so it never sends a
        relative bundle path to the bridge in the first place. Callers of
        `grant_source_paths` MUST pass absolute paths for this reason.

        C1: the SAME "project change" moment also revokes every relink
        directory grant (`clear_dir_grants`) — a folder grant minted for
        project A's relink session must not silently keep covering project
        B's candidate paths after A closes and B opens."""
        try:
            resolved = os.path.realpath(path)
        except (OSError, ValueError) as exc:
            return {"path": None, "error": str(exc)}
        granted = consented_path(resolved) or consented_write_path(resolved)
        if granted is None:
            return {"path": None, "error": "path not consented — use the dialog"}
        try:
            with open(granted, "rb") as f:
                data = f.read()
            # Same decoding (and newline translation) as a text-mode open.
            content = io.TextIOWrapper(io.BytesIO(data), encoding="utf-8").read()
        except (OSError, UnicodeDecodeError) as exc:
            return {"path": granted, "error": str(exc)}
        desktop_file_identity.note_read(granted, data)
        # Before `clear_dir_grants`: `already_readable` sees the live grants.
        declare_sources_from_read(
            granted,
            data,
            extract_declared_source_paths(content, base_dir=os.path.dirname(granted)),
            opened_by_person=consented_path(resolved) is not None,
            already_readable=lambda p: is_consented(p) or is_dir_consented(p),
        )
        clear_dir_grants()
        return {"path": granted, "content": content}

    def open_project_file(
        self, directory: str = "", append: bool = False, data: bool = False
    ) -> dict[str, Any]:
        """Native OPEN dialog filtered to project files, then an in-process
        read of the chosen file. The read stays off HTTP entirely (no new
        route needed to serve project bytes) — this IS "the bridge's open
        returning the file content" the frontend contract calls for.

        An opened project can be saved again without a dialog
        (``desktop_project_open``). ``append`` reads it as data instead: it is
        imported from, so it is never written.

        With ``data`` (Open…) the dialog also offers data files; picking one
        returns ``data_path`` (consented, unread) for the ordinary import, and
        like any imported file it is never saved over. A project comes back as
        ``project_path``, unread and with nothing granted: the page asks about
        unsaved work first and then calls ``open_picked_project`` or
        ``forget_picked_project``. ``append`` wins over ``data`` for a project."""
        self._picked = None
        if self._window is None:
            return {"path": None, "error": "no window attached"}
        try:
            chosen = self._window.create_file_dialog(
                dialog_kind("OPEN_DIALOG", OPEN_DIALOG_DEFAULT),
                directory=start_directory(directory),
                allow_multiple=False,
                file_types=OPEN_FILE_TYPES if data else PROJECT_FILE_TYPES,
            )
        except Exception as exc:  # noqa: BLE001
            return {"path": None, "error": str(exc)}
        if not chosen:
            return {"path": None}  # cancelled
        first = chosen[0] if isinstance(chosen, (list, tuple)) else chosen
        target = normalize_path(str(first))
        if data and not append and target and os.path.isfile(target) and not _is_data_file(target):
            self._picked = target
            return {"path": None, "project_path": target}
        granted = grant_paths([str(first)])
        if not granted:
            return {"path": None, "error": "selected path is not a readable file"}
        if data and _is_data_file(granted[0]):
            project_open.note_imported(granted)
            return {"path": None, "data_path": granted[0]}
        out = self._read_granted(granted[0])
        content = out.get("content")
        if append:
            project_open.note_imported(granted)
        elif content is not None:
            project_open.opened(out["path"], content)
        return out

    def open_picked_project(self, path: str) -> dict[str, Any]:
        """Read the project Open… returned unread, and count it as opened by the
        person. Only the path that dialog last answered with, and only once."""
        if path != self._picked:
            return {"path": None, "error": "not the picked project — use the dialog"}
        self._picked = None
        # Still the file that was picked, not a link put in its place since.
        if normalize_path(path) != path or not grant_paths([path]):
            return {"path": None, "error": "the picked file is no longer there"}
        out = self._read_granted(path)
        content = out.get("content")
        if content is not None:
            project_open.opened(out["path"], content)
        return out

    def forget_picked_project(self) -> dict[str, Any]:
        """Drop the pick the person declined, so it can no longer be read."""
        self._picked = None
        return {"ok": True}

    def read_project_file(self, path: str) -> dict[str, Any]:
        """Re-read an already-consented project path with NO new dialog —
        reopening a Recent Projects entry from earlier this session. Consent
        is per-process (desktop_consent's module doc), so a lapsed grant
        (e.g. after an app restart) reports an error here rather than
        silently reading; the frontend degrades to the ordinary dialog, the
        same way a missing/offline Recent entry does for datasets."""
        out = self._read_granted(path)
        if out.get("content") is not None:
            project_open.reopened(out["path"])
        return out
