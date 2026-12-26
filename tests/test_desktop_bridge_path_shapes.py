"""P1.1's still-open sub-item: "Long Unicode/network paths and canceled
dialogs work." Cancel semantics already have dedicated coverage in
``test_desktop_bridge.py``; this file is the non-packaged half of the
Unicode/long-path/UNC-classification/write-consent-bypass sub-item — every
piece of it that is real Python/TypeScript logic testable with
``FakeWindow``/``tmp_path`` and needs no packaged app or a real OS dialog.

What stays OUT of scope here (see the plan box's own text): a real OS
native-dialog round trip on an actual long/Unicode/UNC path. That needs a
packaged desktop build and a live OS, which this repo's CI cannot provide —
every test below instead exercises the bridge's OWN Python logic once a path
string (of whatever shape) already exists, exactly the way a real dialog's
return value would reach it.
"""

from __future__ import annotations

import errno
import json
import os
import tempfile
import unicodedata
from pathlib import Path
from typing import Any

import pytest

from quantized.desktop_bridge import DesktopApi
from quantized.desktop_consent import (
    clear_consent,
    consented_path,
    grant_write_path,
    is_consented,
    is_declared_source,
)
from quantized.desktop_project_file import payload_declares_source
from quantized.desktop_source_probe import probe_source_path, volume_present
from unc_fakes import (
    ERROR_BAD_NETPATH,
    ERROR_CANT_RESOLVE_FILENAME,
    ERROR_INVALID_NAME,
    ERROR_INVALID_PARAMETER,
    ERROR_NETWORK_UNREACHABLE,
    NETWORK_EINVAL_WINERRORS,
    install_unc_fakes,
    unc_file,
    unc_share,
    windows_oserror,
)


class FakeWindow:
    """Local copy of test_desktop_bridge.py's fixture — see that file's
    module doc for why a fake window (not a full mock) is the right level:
    the logic worth testing is what the bridge does with whatever the
    dialog returns, and this file exercises that with deliberately unusual
    strings."""

    def __init__(self, result: Any) -> None:
        self.result = result

    def create_file_dialog(self, kind: Any, **kw: Any) -> Any:
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


@pytest.fixture(autouse=True)
def _clean() -> None:
    clear_consent()
    yield
    clear_consent()


def _workspace_json_declaring(*source_paths: str) -> str:
    return json.dumps(
        {
            "format": "quantized-workspace",
            "version": 4,
            "datasets": [
                {"id": f"d{i}", "source": {"kind": "path", "path": p}}
                for i, p in enumerate(source_paths)
            ],
        }
    )


def _grant_write(api: DesktopApi, dest: Path) -> str:
    api.attach(FakeWindow([str(dest)]))
    out = api.save_file_dialog(dest.name)
    assert out["path"] is not None, out
    return out["path"]


# === Unicode filenames ======================================================
#
# None of desktop_consent.py / desktop_source_probe.py / desktop_bridge.py
# decode, re-encode, or otherwise touch a path's bytes beyond
# `os.path.realpath` — so the only real question is whether that pipeline
# round-trips arbitrary Unicode content unchanged. It does, below, for
# CJK, combining-mark (NFD), and astral-plane (surrogate-pair-in-JS,
# single-codepoint-in-Python) filenames.

def _hardlinks_available() -> bool:
    """Can this filesystem actually make a hard link? Asked, not assumed.

    The three hardlink tests below used to disagree with each other: one was
    skipped on `os.name == "nt"` with "needs elevated privilege", and two called
    `os.link` unguarded. CI settled it -- the unguarded pair PASSED on
    windows-latest, so the platform guess was wrong and was needlessly skipping
    the BUG-002 reproduction on the very OS where `normcase` adds another
    respelling axis. Capability detection covers both: it runs wherever hard
    links work (NTFS included) and skips cleanly where they do not, without
    anyone predicting which is which.
    """
    with tempfile.TemporaryDirectory() as d:
        src = Path(d) / "src"
        src.write_text("x", encoding="utf-8")
        try:
            os.link(src, Path(d) / "dst")
        except (OSError, NotImplementedError, AttributeError):
            return False
        return True


requires_hardlinks = pytest.mark.skipif(
    not _hardlinks_available(),
    reason="this filesystem cannot create hard links (probed, not assumed)",
)


def _symlinks_available() -> bool:
    """Probe the current filesystem instead of guessing from the OS name."""
    with tempfile.TemporaryDirectory() as d:
        src = Path(d) / "src"
        src.write_text("x", encoding="utf-8")
        try:
            (Path(d) / "link").symlink_to(src)
        except (OSError, NotImplementedError, AttributeError):
            return False
        return True


requires_symlinks = pytest.mark.skipif(
    not _symlinks_available(),
    reason="this filesystem cannot create symbolic links (probed, not assumed)",
)


UNICODE_NAMES = [
    "運行データ.dwk",  # CJK
    "Ω-résumé.dwk",  # Greek + Latin-1 supplement
    unicodedata.normalize("NFD", "café-run.dwk"),  # decomposed combining accent
    "🔬-lab-run.dwk",  # astral-plane emoji (surrogate pair in UTF-16/JS)
]


@pytest.mark.parametrize("name", UNICODE_NAMES)
def test_pick_files_grants_and_reads_back_a_unicode_filename(tmp_path: Path, name: str) -> None:
    f = tmp_path / name
    f.write_text("T,M\n1,10\n", encoding="utf-8")
    api = DesktopApi()
    api.attach(FakeWindow([str(f)]))
    out = api.pick_files()
    assert out["paths"] == [str(f)]
    assert is_consented(str(f))
    assert consented_path(str(f)) == str(f)


@pytest.mark.parametrize("name", UNICODE_NAMES)
def test_write_project_file_round_trips_a_unicode_destination(tmp_path: Path, name: str) -> None:
    dest = tmp_path / name
    api = DesktopApi()
    path = _grant_write(api, dest)
    content = _workspace_json_declaring()
    out = api.write_project_file(path, content)
    assert out["ok"] is True, out
    assert dest.read_text(encoding="utf-8") == content


@pytest.mark.parametrize("name", UNICODE_NAMES)
def test_path_status_and_probe_source_handle_unicode_paths(tmp_path: Path, name: str) -> None:
    f = tmp_path / name
    f.write_text("data", encoding="utf-8")
    api = DesktopApi()
    assert api.path_status(str(f))["state"] == "ok"
    out = probe_source_path(os.path.realpath(str(f)), compute_checksum=True)
    assert out["state"] == "ok"
    assert out["checksum"].startswith("sha256:")


def test_declared_source_uses_filesystem_identity_for_unicode_spellings(tmp_path: Path) -> None:
    """NFC/NFD aliases match only when this filesystem says they are one file.

    APFS/HFS+ commonly resolve the two spellings to one file; ext4 commonly
    permits two distinct files.  The guard follows that observable identity,
    not an OS-name guess and not Unicode text equality by itself.
    """
    composed = unicodedata.normalize("NFC", "café.csv")
    decomposed = unicodedata.normalize("NFD", "café.csv")
    assert composed != decomposed  # they are different byte strings in Python, too
    f_nfc = tmp_path / composed
    f_nfc.write_text("nfc", encoding="utf-8")
    api = DesktopApi()
    project = tmp_path / "workspace.dwk"
    project.write_text(_workspace_json_declaring(str(f_nfc)), encoding="utf-8")
    api.attach(FakeWindow([str(project)]))
    api.open_project_file()
    assert is_declared_source(os.path.realpath(str(f_nfc)))

    resolved_nfd = os.path.realpath(str(tmp_path / decomposed))
    if os.path.exists(resolved_nfd) and os.path.samefile(f_nfc, resolved_nfd):
        assert is_declared_source(resolved_nfd)
        assert payload_declares_source(
            {"datasets": [{"source": {"kind": "path", "path": str(f_nfc)}}]},
            resolved_nfd,
        )
        return

    # On a normalization-sensitive filesystem this is a genuinely different
    # file and must not become a false positive merely because NFC keys match.
    f_nfd = tmp_path / decomposed
    f_nfd.write_text("nfd", encoding="utf-8")
    assert not is_declared_source(os.path.realpath(str(f_nfd)))


def test_nfc_nfd_alias_is_guarded_on_a_normalization_insensitive_filesystem(
    tmp_path: Path,
) -> None:
    """Positive macOS sibling case, capability-skipped on sensitive volumes."""
    composed = unicodedata.normalize("NFC", "café-alias.csv")
    decomposed = unicodedata.normalize("NFD", "café-alias.csv")
    raw = tmp_path / composed
    raw.write_text("data", encoding="utf-8")
    alias = tmp_path / decomposed
    try:
        aliases_same_file = os.path.samefile(raw, alias)
    except FileNotFoundError:
        aliases_same_file = False
    if not aliases_same_file:
        pytest.skip("this filesystem treats NFC and NFD names as distinct")

    project = tmp_path / "workspace.dwk"
    project.write_text(_workspace_json_declaring(str(raw)), encoding="utf-8")
    api = DesktopApi()
    api.attach(FakeWindow([str(project)]))
    api.open_project_file()
    resolved_alias = os.path.realpath(str(alias))

    assert is_declared_source(resolved_alias)
    assert payload_declares_source(
        {"datasets": [{"source": {"kind": "path", "path": str(raw)}}]},
        resolved_alias,
    )


# === Long paths ==============================================================
#
# Windows' legacy ~260-char MAX_PATH is an OS-level limit this code cannot
# lift and does not attempt to (no packaged Windows build to exercise it
# against — that is the item's own still-open packaged-E2E half). What IS
# testable on every platform is that THIS code adds no truncation or
# re-parsing of its own on a long path: `write_project_file`'s temp file
# (tempfile.mkstemp with a short fixed prefix, see desktop_project_file.py's
# WRITE_TEMP_PREFIX) never incorporates the destination's own filename, so a
# long destination name cannot push the temp file over a filesystem's
# per-component limit.


def test_write_project_file_handles_a_path_deeper_than_windows_max_path(tmp_path: Path) -> None:
    """Total path length > 260 chars (Windows' legacy MAX_PATH) via nested
    directories, each component well under the 255-byte per-component limit
    -- exercises this repo's own code with no OS-level length ceiling in the
    way. Windows' actual 260-char enforcement is an OS boundary this test
    cannot reach without a packaged Windows build; see this module's header."""
    deep = tmp_path
    for i in range(12):
        deep = deep / f"segment-{i:02d}-with-some-length"
    try:
        deep.mkdir(parents=True)
    except OSError as exc:
        if os.name == "nt":
            pytest.skip(
                "this Windows host does not permit >260-character paths; "
                f"fixture creation failed before bridge code ran: {exc}"
            )
        raise
    dest = deep / "run.dwk"
    assert len(str(dest)) > 260
    api = DesktopApi()
    path = _grant_write(api, dest)
    content = _workspace_json_declaring()
    out = api.write_project_file(path, content)
    assert out["ok"] is True, out
    assert dest.read_text(encoding="utf-8") == content


@pytest.mark.skipif(
    os.name == "nt",
    reason="this POSIX NAME_MAX test can exceed Windows' legacy total-path limit "
    "before the bridge can create the destination",
)
def test_write_project_file_handles_a_near_max_length_filename_component(tmp_path: Path) -> None:
    """A single component near Linux's 255-byte NAME_MAX. The write's temp
    file must not fail or collide -- it lives in the SAME directory but
    under `WRITE_TEMP_PREFIX` plus `mkstemp`'s own short random suffix,
    never the destination's basename."""
    name = ("x" * 248) + ".dwk"  # 252 bytes, under 255
    dest = tmp_path / name
    api = DesktopApi()
    path = _grant_write(api, dest)
    content = _workspace_json_declaring()
    out = api.write_project_file(path, content)
    assert out["ok"] is True, out
    assert dest.read_text(encoding="utf-8") == content
    # Exactly one file in the directory afterward -- no stray temp survived,
    # proving the temp name (short prefix + short random suffix) never
    # collided with or truncated into the long destination name.
    assert [p.name for p in tmp_path.iterdir()] == [name]


# === Special characters legal in a filename ================================


SPECIAL_NAMES = [  # project names: the save dialog refuses any other ending
    "run#1.dwk",
    "50%-anneal.dwk",
    "what?.dwk",
    " leading-space.dwk",
    "trailing-space .dwk",
    "embedded\nnewline.dwk",  # legal on POSIX (illegal on Windows -- see skip below)
]


@pytest.mark.skipif(
    os.name == "nt",
    reason="a literal newline/'?' in a filename is illegal on Windows' own "
    "filesystem API (CreateFile rejects it outright) -- this class only "
    "exists to exercise on POSIX, where it is a legal byte in a filename.",
)
@pytest.mark.parametrize("name", SPECIAL_NAMES)
def test_write_project_file_round_trips_specially_charactered_names(
    tmp_path: Path, name: str
) -> None:
    dest = tmp_path / name
    api = DesktopApi()
    path = _grant_write(api, dest)
    content = _workspace_json_declaring()
    out = api.write_project_file(path, content)
    assert out["ok"] is True, out
    assert dest.read_text(encoding="utf-8") == content


@pytest.mark.parametrize(
    "name",
    [
        "run#1.csv",
        "50%-anneal.csv",
        pytest.param(
            "what?.csv",
            marks=pytest.mark.skipif(
                os.name == "nt",
                reason="'?' is a RESERVED character in a Windows filename (with "
                '< > : " | * and \\), so the file cannot be created at all -- '
                "Windows fails the write with OSError EINVAL before any bridge "
                "code runs. Verified by CI: this case, and only this case, went "
                "red on windows-latest.",
            ),
        ),
    ],
)
def test_pick_files_consents_a_specially_charactered_name_on_every_platform(
    tmp_path: Path, name: str
) -> None:
    """`#` and `%` are legal filename characters on every platform this project
    supports, so those run unconditionally.

    `?` is NOT -- this docstring used to claim it was, and CI proved otherwise.
    It is kept as a POSIX-only case rather than deleted, because `?` reaching a
    consent check is a real scenario on macOS and Linux."""
    f = tmp_path / name
    f.write_text("data", encoding="utf-8")
    api = DesktopApi()
    api.attach(FakeWindow([str(f)]))
    out = api.pick_files()
    assert out["paths"] == [str(f)]
    assert is_consented(str(f))


# === UNC / network-path classification (faked; no real share) ==============
#
# On POSIX, where most of this gate runs, `os.path.splitdrive` never treats a
# leading double backslash as a drive, so the UNC branch of `volume_present`
# and `_classify_stat_oserror` would otherwise only run on a Windows runner.
# `unc_fakes.install_unc_fakes` fakes `os.stat`, `os.path.splitdrive`,
# `os.path.isdir` and `os.path.realpath` for every path under a synthetic
# share, the way ntpath and the SMB redirector would answer, so the
# classification (reachable share -> `missing` for an absent file;
# unreachable share, or a network error from a live one -> `offline`;
# malformed name -> `invalid`) is covered on every host with no network I/O.
#
# What this does NOT cover:
# - which Windows error a real host returns for an unreachable share. The
#   fakes inject the codes observed so far (ERROR_BAD_NETPATH on a dev box,
#   network codes such as ERROR_NETWORK_UNREACHABLE on a CI runner) through
#   CPython's own errno mapping, but a host may answer a code nobody has
#   seen yet;
# - an actual SMB/CIFS connection, or real `_getfinalpathname` behavior;
# - an extended-length `\\?\UNC\` prefix's own parsing.
# Those need a real Windows box with a real (or deliberately downed) share,
# which is the packaged-E2E gap this plan item's other half still names.


def test_volume_present_true_for_a_reachable_unc_share(monkeypatch: pytest.MonkeyPatch) -> None:
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True)
    assert volume_present(unc_file(share)) is True


def test_volume_present_false_for_an_unreachable_unc_share(monkeypatch: pytest.MonkeyPatch) -> None:
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=False)
    assert volume_present(unc_file(share)) is False


def test_probe_source_missing_on_a_reachable_unc_share_for_an_absent_file(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A UNC file that does not exist, but whose SHARE root is mounted, is
    `missing` (the file is genuinely gone) -- not `offline` (the volume is
    fine)."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True)
    assert probe_source_path(unc_file(share), compute_checksum=False)["state"] == "missing"


@pytest.mark.parametrize("winerror", NETWORK_EINVAL_WINERRORS)
def test_probe_source_offline_when_a_live_unc_share_answers_a_network_error(
    monkeypatch: pytest.MonkeyPatch, winerror: int
) -> None:
    """The windows-latest/3.11 failure, driven through production: the share
    root still answers `isdir`, but the file's stat fails with a network code
    that CPython maps to a plain EINVAL OSError. That is a flaky share, so
    `offline`. Before the classifier read `winerror` this was `invalid`,
    which offers relink or cleanup for a file that will be back."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True, stat_winerror=winerror)
    file_path = unc_file(share)
    assert probe_source_path(file_path, compute_checksum=False)["state"] == "offline"
    assert DesktopApi().path_status(file_path)["state"] == "offline"


def test_probe_source_offline_for_an_unrecognised_oserror_on_a_unc_path(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A stat failure with no recognised code (a bare EINVAL, no winerror)
    on a UNC path is still `offline`: everything between this process and
    the file is network there. The same error on a local path is `invalid`
    (`test_probe_generic_oserror_on_a_live_volume_is_invalid`)."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True)
    real_stat = os.stat
    file_path = unc_file(share)

    def bare_einval_stat(p: Any, *a: Any, **kw: Any) -> os.stat_result:
        if p == file_path:
            raise OSError(errno.EINVAL, "EINVAL with no winerror", p)
        return real_stat(p, *a, **kw)

    monkeypatch.setattr(os, "stat", bare_einval_stat)
    assert probe_source_path(file_path, compute_checksum=False)["state"] == "offline"


def test_probe_source_offline_for_invalid_parameter_on_a_unc_path(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ERROR_INVALID_PARAMETER is generic: SMB redirectors and NAS firmware
    return it for server-side faults, so on a share it is not taken as proof
    of a malformed name."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True, stat_winerror=ERROR_INVALID_PARAMETER)
    assert probe_source_path(unc_file(share), compute_checksum=False)["state"] == "offline"


@pytest.mark.parametrize(
    "error",
    [
        pytest.param(ERROR_INVALID_NAME, id="ERROR_INVALID_NAME"),
        pytest.param(ERROR_CANT_RESOLVE_FILENAME, id="ERROR_CANT_RESOLVE_FILENAME"),
        pytest.param("ELOOP", id="ELOOP"),
        pytest.param("ENOTDIR", id="ENOTDIR"),
    ],
)
def test_probe_source_invalid_for_a_malformed_name_on_a_live_unc_share(
    monkeypatch: pytest.MonkeyPatch, error: int | str
) -> None:
    """The counterpart that keeps `invalid` meaningful: these codes say the
    name is bad, not the link, so the UNC rule must not turn them into an
    `offline` that no reconnect would ever fix."""
    share = unc_share()
    file_path = unc_file(share)
    if isinstance(error, int):
        install_unc_fakes(monkeypatch, share, mounted=True, stat_winerror=error)
    else:
        install_unc_fakes(monkeypatch, share, mounted=True)
        code = getattr(errno, error)
        real_stat = os.stat

        def errno_stat(p: Any, *a: Any, **kw: Any) -> os.stat_result:
            if p == file_path:
                raise OSError(code, error, p)
            return real_stat(p, *a, **kw)

        monkeypatch.setattr(os, "stat", errno_stat)
    assert probe_source_path(file_path, compute_checksum=False)["state"] == "invalid"


def test_unc_fakes_take_precedence_over_the_hosts_stat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Models the windows-latest/3.11 host underneath the fakes: its real
    stat for the share answers a network EINVAL. The fakes must answer for
    every path under the share themselves, so a mounted share with an absent
    file is still `missing`, whatever the host would have said."""
    share = unc_share()
    file_path = unc_file(share)
    real_stat = os.stat

    def host_stat(p: Any, *a: Any, **kw: Any) -> os.stat_result:
        if isinstance(p, str) and p.startswith(share):
            raise windows_oserror(ERROR_NETWORK_UNREACHABLE, p)
        return real_stat(p, *a, **kw)

    monkeypatch.setattr(os, "stat", host_stat)
    install_unc_fakes(monkeypatch, share, mounted=True)
    assert probe_source_path(file_path, compute_checksum=False)["state"] == "missing"


def test_unc_fakes_match_case_insensitively(monkeypatch: pytest.MonkeyPatch) -> None:
    """Windows compares UNC paths case-insensitively and accepts either
    slash, so a differently spelled path must not slip past the fakes."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=True, stat_winerror=ERROR_NETWORK_UNREACHABLE)
    spelled = unc_file(share).upper().replace(chr(92), "/")
    with pytest.raises(OSError) as info:
        os.stat(spelled)
    assert getattr(info.value, "winerror", None) == ERROR_NETWORK_UNREACHABLE
    assert os.path.splitdrive(spelled)[0] == share.upper().replace(chr(92), "/")


@pytest.mark.parametrize("as_type", ["pathlike", "bytes"])
def test_unc_fake_stat_intercepts_pathlike_and_bytes(
    monkeypatch: pytest.MonkeyPatch, as_type: str
) -> None:
    """`os.stat` accepts str, bytes and PathLike. A fake that matched only
    `str` would let the other two reach the real SMB redirector."""
    share = unc_share()
    file_path = unc_file(share)
    arg: Any = Path(file_path) if as_type == "pathlike" else os.fsencode(file_path)
    # Build (and stringify) the Path BEFORE the fakes go in: from Python 3.13
    # pathlib formats a path through ``os.path.splitdrive``, which the fakes
    # replace, so a Path first stringified afterwards comes out as
    # "./\\server\share..." on POSIX and misses the share entirely.
    os.fspath(arg)
    install_unc_fakes(monkeypatch, share, mounted=True, stat_winerror=ERROR_NETWORK_UNREACHABLE)
    with pytest.raises(OSError) as info:
        os.stat(arg)
    assert getattr(info.value, "winerror", None) == ERROR_NETWORK_UNREACHABLE


@pytest.mark.parametrize("winerror", [ERROR_BAD_NETPATH, ERROR_NETWORK_UNREACHABLE])
def test_probe_source_offline_on_an_unreachable_unc_share(
    monkeypatch: pytest.MonkeyPatch, winerror: int
) -> None:
    """The counterpart: the share root itself is not mounted -- `offline`,
    not `missing`, so nothing downstream offers to clean up a source that is
    fine and will be back. Both answers a real host gives for an unreachable
    server are covered: ERROR_BAD_NETPATH (FileNotFoundError) and a network
    code mapped to EINVAL."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=False, stat_winerror=winerror)
    assert probe_source_path(unc_file(share), compute_checksum=False)["state"] == "offline"


@pytest.mark.parametrize("winerror", [ERROR_BAD_NETPATH, ERROR_NETWORK_UNREACHABLE])
def test_path_status_offline_on_an_unreachable_unc_share(
    monkeypatch: pytest.MonkeyPatch, winerror: int
) -> None:
    """Same classification, through the js_api method a real dialog result
    would actually reach (`DesktopApi.path_status`), not just the pure
    helper."""
    share = unc_share()
    install_unc_fakes(monkeypatch, share, mounted=False, stat_winerror=winerror)
    api = DesktopApi()
    assert api.path_status(unc_file(share))["state"] == "offline"


# === Quick-save must never write through an absent mount point =============


def test_write_project_file_refuses_cleanly_when_the_directory_vanishes_after_consent(
    tmp_path: Path,
) -> None:
    """Models a network share going offline BETWEEN granting write consent
    (an earlier save, or a Save As while the share was up) and a later
    quick-save attempt: the destination's directory is removed before the
    write. `write_project_file` must fail cleanly (a caught `OSError`, `ok:
    False`) -- never silently create the directory, never write anywhere
    else, and never raise into the js_api boundary."""
    sub = tmp_path / "share_mount" / "project"
    sub.mkdir(parents=True)
    dest = sub / "workspace.dwk"
    api = DesktopApi()
    path = _grant_write(api, dest)
    # The "share" (share_mount) is removed entirely -- exactly what an
    # unmounted network volume looks like from this process's perspective:
    # every path under it now fails at the OS level, not just the file.
    (tmp_path / "share_mount" / "project").rmdir()
    (tmp_path / "share_mount").rmdir()
    out = api.write_project_file(path, _workspace_json_declaring())
    assert out["ok"] is False
    assert "error" in out
    # Nothing was recreated, and nothing landed in the parent directory either.
    assert not (tmp_path / "share_mount").exists()
    assert list(tmp_path.iterdir()) == []


# === Declared-source aliases: same path, symlink, and hard link =============
#
# Canonical path comparison covers the first two; filesystem identity is
# required for the third because a hard link has no preferred/canonical name.


def test_payload_source_guard_matches_same_path_but_not_an_independent_file(
    tmp_path: Path,
) -> None:
    raw = tmp_path / "raw.csv"
    raw.write_text("same bytes", encoding="utf-8")
    independent = tmp_path / "independent.csv"
    independent.write_text("same bytes", encoding="utf-8")
    payload = {"datasets": [{"source": {"kind": "path", "path": str(raw)}}]}

    assert payload_declares_source(payload, os.path.realpath(str(raw)))
    assert not payload_declares_source(payload, os.path.realpath(str(independent)))


@requires_symlinks
def test_payload_source_guard_matches_a_symlink_alias(tmp_path: Path) -> None:
    raw = tmp_path / "raw.csv"
    raw.write_text("data", encoding="utf-8")
    link = tmp_path / "raw-link.csv"
    link.symlink_to(raw)
    payload = {"datasets": [{"source": {"kind": "path", "path": str(raw)}}]}

    assert payload_declares_source(payload, os.path.realpath(str(link)))


@requires_hardlinks
def test_save_dialog_refuses_a_hardlinked_alias_of_the_open_projects_source(
    tmp_path: Path,
) -> None:
    raw = tmp_path / "raw.csv"
    raw.write_text("T,M\n1,10\n", encoding="utf-8")
    alias = tmp_path / "raw-alias.csv"
    os.link(raw, alias)  # SAME inode, a second directory entry
    assert os.stat(raw).st_ino == os.stat(alias).st_ino

    project = tmp_path / "workspace.dwk"
    project.write_text(_workspace_json_declaring(str(raw)), encoding="utf-8")
    api = DesktopApi()
    api.attach(FakeWindow([str(project)]))
    api.open_project_file()
    assert is_declared_source(os.path.realpath(str(raw)))
    assert is_declared_source(os.path.realpath(str(alias)))

    api.attach(FakeWindow([str(alias)]))
    out = api.save_file_dialog(alias.name)
    assert out["path"] is None
    assert "data source of the open project" in out["error"]


@requires_hardlinks
def test_write_refuses_a_hardlinked_alias_declared_only_by_the_payload(tmp_path: Path) -> None:
    """The authoritative payload guard works without a native project open."""
    raw = tmp_path / "raw.csv"
    raw.write_text("T,M\n1,10\n", encoding="utf-8")
    alias = tmp_path / "raw-alias.json"
    os.link(raw, alias)
    granted = grant_write_path(str(alias))
    assert granted is not None

    out = DesktopApi().write_project_file(granted, _workspace_json_declaring(str(raw)))
    assert out["ok"] is False
    assert "data source of this project" in out["error"]
    assert raw.read_text(encoding="utf-8") == "T,M\n1,10\n"


@requires_hardlinks
def test_hardlink_bypass_does_not_actually_corrupt_the_shared_inodes_bytes(
    tmp_path: Path,
) -> None:
    """The mitigating half of the finding above, LOCKED IN (not xfail): even
    though the consent check above is fooled, `atomic_replace_file`'s
    temp-file-plus-`os.replace` means the ALIAS's directory entry is
    reassigned to a brand-new inode -- the ORIGINAL file's bytes, reachable
    by its own name, are never touched. This is what keeps the bug from
    being a data-loss bug: the raw instrument file survives byte-for-byte
    even when the write-target check above is bypassed."""
    raw = tmp_path / "raw.csv"
    original = "T,M\n1,10\n"
    raw.write_text(original, encoding="utf-8")
    alias = tmp_path / "raw-alias.json"
    os.link(raw, alias)
    api = DesktopApi()
    path = _grant_write(api, alias)
    out = api.write_project_file(path, _workspace_json_declaring())
    assert out["ok"] is True, out  # nothing declared this time -- an ordinary write
    assert alias.read_text(encoding="utf-8") != original  # the alias now holds the new content
    assert raw.read_text(encoding="utf-8") == original  # but raw.csv is untouched
    assert os.stat(raw).st_ino != os.stat(alias).st_ino  # the hard link was severed, not mutated


# === payload_declares_source: the pure-function half of the same finding ===


@requires_hardlinks
def test_payload_declares_source_matches_a_hardlinked_alias(tmp_path: Path) -> None:
    """The pure-function half uses the same filesystem-identity rule."""
    raw = tmp_path / "raw.csv"
    raw.write_text("data", encoding="utf-8")
    alias = tmp_path / "raw-alias.csv"
    os.link(raw, alias)
    payload = {
        "datasets": [{"source": {"kind": "path", "path": str(raw)}}],
    }
    resolved_alias = os.path.realpath(str(alias))
    assert os.stat(str(raw)).st_ino == os.stat(resolved_alias).st_ino
    assert payload_declares_source(payload, resolved_alias) is True
    # Control: the identical spelling IS caught, same function.
    resolved_raw = os.path.realpath(str(raw))
    assert payload_declares_source(payload, resolved_raw) is True


@requires_hardlinks
def test_unrelated_hardlinked_destination_remains_a_valid_project_save(tmp_path: Path) -> None:
    """Link count alone is not a refusal; identity must match a source."""
    raw = tmp_path / "raw.csv"
    raw.write_text("source", encoding="utf-8")
    unrelated = tmp_path / "unrelated.bin"
    unrelated.write_text("unrelated", encoding="utf-8")
    dest = tmp_path / "workspace.dwk"
    os.link(unrelated, dest)
    assert os.stat(unrelated).st_ino == os.stat(dest).st_ino

    api = DesktopApi()
    path = _grant_write(api, dest)
    content = _workspace_json_declaring(str(raw))
    out = api.write_project_file(path, content)

    assert out["ok"] is True, out
    assert dest.read_text(encoding="utf-8") == content
    assert unrelated.read_text(encoding="utf-8") == "unrelated"


def test_unreachable_source_resolution_does_not_block_an_ordinary_destination(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Offline-source errors keep the normal save path's skip-on-error rule."""
    source = tmp_path / "offline.csv"
    dest = tmp_path / "workspace.dwk"
    dest.write_text("old project", encoding="utf-8")
    resolved_dest = os.path.realpath(str(dest))
    payload = {"datasets": [{"source": {"kind": "path", "path": str(source)}}]}
    real_realpath = os.path.realpath

    def unavailable_realpath(path: os.PathLike[str] | str, *args: Any, **kwargs: Any) -> str:
        if os.path.normcase(os.fspath(path)) == os.path.normcase(str(source)):
            raise OSError("source volume unavailable")
        return real_realpath(path, *args, **kwargs)

    monkeypatch.setattr("quantized.desktop_source_identity.os.path.realpath", unavailable_realpath)
    assert not payload_declares_source(payload, resolved_dest)


@requires_hardlinks
def test_missing_source_is_skipped_but_an_unexpected_identity_error_fails_closed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    unrelated = tmp_path / "unrelated.bin"
    unrelated.write_text("unrelated", encoding="utf-8")
    dest = tmp_path / "workspace.dwk"
    os.link(unrelated, dest)
    missing = tmp_path / "offline.csv"
    payload = {"datasets": [{"source": {"kind": "path", "path": str(missing)}}]}

    # A definitely absent source cannot share the destination's identity.
    assert not payload_declares_source(payload, os.path.realpath(str(dest)))

    real_stat = os.stat

    def unavailable_stat(path: os.PathLike[str] | str, *args: Any, **kwargs: Any) -> os.stat_result:
        if os.path.normcase(os.fspath(path)) == os.path.normcase(str(missing)):
            raise OSError("source volume unavailable")
        return real_stat(path, *args, **kwargs)

    monkeypatch.setattr("quantized.desktop_source_identity.os.stat", unavailable_stat)
    assert payload_declares_source(payload, os.path.realpath(str(dest)))
