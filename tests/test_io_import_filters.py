"""Saved import filters (io.import_filters): config-dir persistence, glob
matching + tie-break, and the registry-consult hook (gap #40 backend).

Every test isolates ``QZ_CONFIG_DIR`` to a ``tmp_path`` (an autouse fixture)
so this suite never reads or writes the real user config directory.
"""

from __future__ import annotations

import json
import threading
from dataclasses import replace
from pathlib import Path

import pytest

from quantized.io import import_filters
from quantized.io.import_filters import (
    ImportFilter,
    config_dir,
    delete_filter,
    load_filters,
    match_filter,
    save_filter,
)
from quantized.io.import_preview import ErrorBinding, ImportSettings
from quantized.io.registry import _EXT_MAP, import_auto, resolve_parser

_MESSY_WEIRD = "\n".join([
    "# header comment",
    "Temp,Moment",
    "(K),(emu)",
    "300,0.0012",
    "250,0.0015",
])


@pytest.fixture(autouse=True)
def isolated_config_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    d = tmp_path / "qzconfig"
    monkeypatch.setenv("QZ_CONFIG_DIR", str(d))
    return d


def _settings(**overrides: object) -> ImportSettings:
    base: dict[str, object] = {
        "delimiter": ",", "header_line": 0, "data_start_line": 1,
        "column_names": ["Temp", "Moment"], "roles": ["x", "y"],
    }
    base.update(overrides)
    return ImportSettings(**base)  # type: ignore[arg-type]


# ── config dir ────────────────────────────────────────────────────────────


def test_config_dir_honors_env_override_and_creates_it(isolated_config_dir: Path) -> None:
    d = config_dir()
    assert d == isolated_config_dir
    assert d.is_dir()


# ── load / save / delete ─────────────────────────────────────────────────


def test_load_filters_missing_file_is_empty() -> None:
    assert load_filters() == []


def test_save_and_load_roundtrip() -> None:
    filt = ImportFilter(name="Messy XYZ", glob="*.weird", settings=_settings())
    saved = save_filter(filt)
    assert saved.updated  # stamped with a timestamp
    loaded = load_filters()
    assert len(loaded) == 1
    assert loaded[0].name == "Messy XYZ"
    assert loaded[0].glob == "*.weird"
    assert loaded[0].settings == _settings()


def test_save_upserts_by_name() -> None:
    save_filter(ImportFilter(name="A", glob="*.dat", settings=_settings()))
    save_filter(ImportFilter(name="A", glob="*.txt", settings=_settings(delimiter="tab")))
    loaded = load_filters()
    assert len(loaded) == 1
    assert loaded[0].glob == "*.txt"
    assert loaded[0].settings.delimiter == "tab"


def test_save_empty_name_raises() -> None:
    with pytest.raises(ValueError, match="name"):
        save_filter(ImportFilter(name="   ", glob="*.dat", settings=_settings()))


def test_error_bindings_roundtrip_through_a_saved_filter_on_disk() -> None:
    """P1.6 item 5: `ImportSettings.error_bindings` must survive a real
    save_filter -> load_filters round trip through the on-disk JSON file,
    not just `to_dict`/`from_dict` in memory."""
    settings = _settings(
        roles=["x", "y", "error"],
        column_names=["Temp", "Moment", "dMoment"],
        error_bindings=[ErrorBinding(column=2, target=1, axis="y", side="both")],
    )
    save_filter(ImportFilter(name="WithErr", glob="*.err", settings=settings))
    loaded = load_filters()
    assert len(loaded) == 1
    assert loaded[0].settings.error_bindings == [
        ErrorBinding(column=2, target=1, axis="y", side="both")
    ]
    assert loaded[0].settings == settings


def test_allow_large_categorical_is_stripped_when_a_filter_is_saved() -> None:
    """PR #315 review finding #2: `allow_large_categorical` is a ONE-TIME
    "yes, that column is right" decision about ONE file the user was looking
    at -- never a policy. Persisting it made
    `registry._import_via_saved_filter` parse EVERY future glob match with the
    level-cap refusal lifted: headless, no wizard, no warning, and no way to
    clear it short of hand-editing `import_filters.json`. A one-time override
    becoming a permanent silent policy is worse than the original absolute
    refusal, so it is dropped on the way to disk and each new file re-asks."""
    settings = _settings(
        roles=["x", "categorical"],
        column_names=["Idx", "Sample"],
        allow_large_categorical=[1],
    )
    saved = save_filter(ImportFilter(name="ManyLevels", glob="*.ids", settings=settings))
    assert saved.settings.allow_large_categorical == []

    loaded = load_filters()
    assert len(loaded) == 1
    assert loaded[0].settings.allow_large_categorical == []

    # ...and it is absent from the on-disk JSON's effect, not merely from the
    # in-memory object handed back.
    raw = json.loads((config_dir() / "import_filters.json").read_text())
    assert raw[0]["settings"]["allow_large_categorical"] == []


def test_stripping_the_override_leaves_every_other_setting_intact() -> None:
    """Only the one-time override is dropped -- everything else in `settings`
    describes the file's SHAPE, which is exactly what a filter is for."""
    settings = _settings(
        roles=["x", "categorical"],
        column_names=["Idx", "Sample"],
        allow_large_categorical=[1],
    )
    save_filter(ImportFilter(name="ManyLevels", glob="*.ids", settings=settings))
    got = load_filters()[0].settings
    assert got == replace(settings, allow_large_categorical=[])


def test_delete_filter() -> None:
    save_filter(ImportFilter(name="A", glob="*.dat", settings=_settings()))
    assert delete_filter("A") is True
    assert load_filters() == []
    assert delete_filter("A") is False  # already gone


# ── robustness to missing/corrupt files ──────────────────────────────────


def test_corrupt_json_loads_as_empty(isolated_config_dir: Path) -> None:
    config_dir()
    (isolated_config_dir / "import_filters.json").write_text("{not json!!", encoding="utf-8")
    assert load_filters() == []


def test_non_list_json_loads_as_empty(isolated_config_dir: Path) -> None:
    config_dir()
    (isolated_config_dir / "import_filters.json").write_text('{"oops": true}', encoding="utf-8")
    assert load_filters() == []


def test_malformed_entry_is_skipped_not_fatal(isolated_config_dir: Path) -> None:
    save_filter(ImportFilter(name="Good", glob="*.dat", settings=_settings()))
    path = isolated_config_dir / "import_filters.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    payload.append("not a dict")
    path.write_text(json.dumps(payload), encoding="utf-8")
    loaded = load_filters()
    assert len(loaded) == 1 and loaded[0].name == "Good"


# ── glob matching + tie-break ─────────────────────────────────────────────


def test_match_filter_by_glob() -> None:
    save_filter(ImportFilter(name="XYZ", glob="XYZ*.dat", settings=_settings()))
    assert match_filter("XYZ9000_run1.dat") is not None
    assert match_filter("other.dat") is None


def test_match_filter_case_insensitive() -> None:
    save_filter(ImportFilter(name="A", glob="*.WEIRD", settings=_settings()))
    assert match_filter("sample.weird") is not None


def test_match_filter_no_filters_returns_none() -> None:
    assert match_filter("anything.dat") is None


def test_match_filter_tie_break_specificity_wins_over_broad() -> None:
    """A narrowly-targeted glob outranks a catch-all when both match."""
    broad = ImportFilter(name="Broad", glob="*.dat", settings=_settings())
    narrow = ImportFilter(name="Narrow", glob="XYZ*.dat", settings=_settings())
    result = match_filter("XYZ9000.dat", filters=[broad, narrow])
    assert result is not None and result.name == "Narrow"
    # order in the candidate list must not matter
    result2 = match_filter("XYZ9000.dat", filters=[narrow, broad])
    assert result2 is not None and result2.name == "Narrow"


def test_match_filter_tie_break_recency_when_specificity_ties() -> None:
    """Equal-specificity globs: the most recently saved filter wins."""
    older = ImportFilter(
        name="First", glob="*.dat", settings=_settings(),
        updated="2026-01-01T00:00:00+00:00",
    )
    newer = ImportFilter(
        name="Second", glob="*.dat", settings=_settings(),
        updated="2026-01-02T00:00:00+00:00",
    )
    result = match_filter("anything.dat", filters=[older, newer])
    assert result is not None and result.name == "Second"
    result2 = match_filter("anything.dat", filters=[newer, older])
    assert result2 is not None and result2.name == "Second"


# ── registry-consult integration (the #40 acceptance case) ───────────────


def test_registry_consults_saved_filter_for_unrecognized_extension(tmp_path: Path) -> None:
    """A saved filter for '*.weird' makes import_auto parse a messy ASCII
    fixture that has no dedicated parser at all."""
    path = tmp_path / "run1.weird"
    path.write_text(_MESSY_WEIRD, encoding="utf-8")

    with pytest.raises(ValueError, match="no parser registered"):
        resolve_parser(path)

    settings = ImportSettings(
        delimiter=",", header_line=1, units_line=2, data_start_line=3,
        column_names=["Temp", "Moment"], roles=["x", "y"],
    )
    save_filter(ImportFilter(name="Weird Instrument", glob="*.weird", settings=settings))

    ds = import_auto(path)
    assert ds.labels == ("Moment",)
    assert ds.units == ("emu",)
    assert ds.time[0] == 300.0


def test_registry_saved_filter_does_not_override_unambiguous_extension(tmp_path: Path) -> None:
    """A saved filter can't hijack an extension with a dedicated, unambiguous
    parser (_EXT_MAP) — filters only fill the gap before content sniffers."""
    path = tmp_path / "scan.jdx"  # .jdx -> import_jcamp, unambiguous
    path.write_text("dummy", encoding="utf-8")
    save_filter(ImportFilter(name="Hijack", glob="*.jdx", settings=_settings()))
    assert resolve_parser(path) is _EXT_MAP[".jdx"]


@pytest.mark.parametrize(
    "content", [b'[{"name": "a", "gl', b"", b'{"not": "a list"}', b"\xff\xfe["]
)
def test_corrupt_file_is_kept_aside_not_overwritten(
    isolated_config_dir: Path, content: bytes, caplog: pytest.LogCaptureFixture
) -> None:
    path = config_dir() / "import_filters.json"
    path.write_bytes(content)
    save_filter(ImportFilter(name="new", glob="*.dat", settings=_settings()))
    assert path.with_name("import_filters.json.corrupt").read_bytes() == content
    assert [f.name for f in load_filters()] == ["new"]
    assert "corrupt" in caplog.text


def test_failed_write_leaves_the_previous_file_whole(monkeypatch: pytest.MonkeyPatch) -> None:
    save_filter(ImportFilter(name="keep", glob="*.dat", settings=_settings()))
    path = config_dir() / "import_filters.json"
    before = path.read_bytes()

    def boom(*_a: object) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(import_filters.os, "fsync", boom)
    with pytest.raises(OSError, match="disk full"):
        save_filter(ImportFilter(name="lost", glob="*.csv", settings=_settings()))
    assert path.read_bytes() == before
    assert sorted(p.name for p in path.parent.iterdir()) == [path.name]


def test_concurrent_saves_and_deletes_lose_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Forces the lost update: while the first writer sits between its read and
    its write, a second save and a delete start. They must wait their turn."""
    save_filter(ImportFilter(name="old", glob="*.old", settings=_settings()))
    real = import_filters._write_filters
    others: list[threading.Thread] = []

    def racing_write(filters: list[ImportFilter]) -> None:
        if not others:
            second = ImportFilter(name="second", glob="*.b", settings=_settings())
            others.append(threading.Thread(target=save_filter, args=(second,)))
            others.append(threading.Thread(target=delete_filter, args=("old",)))
            for t in others:
                t.start()
                t.join(timeout=0.5)
        real(filters)

    monkeypatch.setattr(import_filters, "_write_filters", racing_write)
    save_filter(ImportFilter(name="first", glob="*.a", settings=_settings()))
    for t in others:
        t.join(timeout=10)
        assert not t.is_alive()
    assert sorted(f.name for f in load_filters()) == ["first", "second"]
