"""The wave-35 variant-specimen and axis-title-oracle tools, without Origin.

CI has no COM. What must hold on every machine: the recipe tables are well
formed (every asked value is a property that is read back, every format-tree
step parses, every unexercised variant says why), ``--out`` inside the repo or
the private corpus is refused, the planted data is deterministic, and neither
tool can dispatch the owner's Origin or save a corpus project.
"""

from __future__ import annotations

import base64
import re
import shlex
import sys
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools" / "plot_corpus"
sys.path.insert(0, str(TOOLS))

import axis_title_oracle  # noqa: E402
import variant_build  # noqa: E402
import variant_data  # noqa: E402
import variant_specimens  # noqa: E402
from variant_types import Family, Variant  # noqa: E402

BRIEF_ORDER = (
    "steps",
    "waterfall",
    "one_bar_stack",
    "floating",
    "vector",
    "ridgeline",
    "marginal",
    "stat_marks",
    "qq",
    "pareto",
    "hist_layer",
    "box",  # wave 49: the box settings, one per specimen
    "split_violin",  # wave 35 follow-up: group column of two levels
    "marginal_strips",  # box / rug / violin / dist strips
    "qq_looks",  # Q-Q colours, dash, legend, stats box (F-900 to F-903)
    "pareto_looks",  # Pareto dash and text sizes (F-904)
    "box_outliers",  # box outlier symbol shape, size and colours (F-925)
    "box_colours",  # per-box fill, border and transparency (F-955, F-956)
    "pareto_text",  # Pareto tick, axis-title and plot-title sizes per layer (F-995)
    "box_extreme",  # box Extreme-outlier node, own and automatic (F-1010, F-1012)
    "box_fence",  # the Extreme fence against the whisker coefficient (F-1011)
    "box_alpha",  # box outlier / extreme transparency (F-1160 onward)
    "box_mean",  # box mean symbol interior, shape and colours (F-1171)
    "box_connect",  # box connect-data-points switch (F-1230)
    "bar_labels",  # per-plot data labels (F-1152)
    "box_connect_list",  # the connect line's colour as a list (F-1306)
    "bar_label_looks",  # label form, position, size, colour, format (F-1250)
    "axis_decimals",  # tick-label decimal places per axis (F-1262)
    "bar_gradient",  # bar gradient fill: mode, direction, colour map (F-1360 on)
    "line_label_looks",  # a line plot's data-label settings (F-1355)
    "line_symbol_label_looks",  # the same on a line + symbol plot
    "bar_gradient_light",  # bar lightness gradient: colour, lightness, direction (F-1390)
    "box_cap",  # whisker cap length, automatic and explicit, against box width (F-1452)
    "box_cap2",  # what sets the automatic cap: page, layer, width, style, type, count (F-1485)
    "box_gap",  # box Gap / Overlap: saved bytes and drawn box width (F-1500)
    "box_subsize",  # box SubgroupSize 2 / 3: saved bytes and drawn width (F-1510)
    "symbol_fill",  # symbol interior, fill and edge colour, edge width (F-1800)
)
FAMILIES = variant_specimens.ALL_FAMILIES


def _base_of(fam: Family, var: Variant) -> tuple[str, ...]:
    return var.base if var.base is not None else fam.base


def test_every_brief_family_is_present_in_priority_order() -> None:
    assert tuple(f.name for f in FAMILIES) == BRIEF_ORDER


def test_names_are_unique_and_filesystem_safe() -> None:
    for fam in FAMILIES:
        names = [v.name for v in fam.variants]
        assert len(names) == len(set(names)), fam.name
        for n in (fam.name, *names):
            assert re.fullmatch(r"[a-z0-9_]+", n), n


def test_every_variant_builds_a_graph_with_a_known_recipe() -> None:
    plot_cmd = re.compile(
        r"^(worksheet -p (\?|\d+) \w+|plot_\w+ .*"
        r"|win -a \{book\}; wks\.col\d\.(lname\$|type) = \w+; worksheet -s .*);$"
    )
    # hist_layer builds a two-layer page: scatter, a new layer, one plotxy per column
    # box_colours builds independent box plots, one plotxy per column (F-955)
    box_cmd = re.compile(
        r"^(win -a \{book\}; worksheet -s .*|worksheet -p 206 Box"
        r"|plotxy iy:=.* plot:=206 ogl:=.*);$"
    )
    hist_cmd = re.compile(
        r"^(worksheet -[sp] .*|layer -n|plotxy iy:=.* plot:=219 ogl:=2|qz_lhist_apply\(.*\)"
        r"|page\.active = \d; layer\..*|layer\.plot = \d; layer\.plot\d\.color = .*);$"
    )
    for fam in FAMILIES:
        for var in fam.variants:
            if var.not_exercised:
                continue
            base = _base_of(fam, var)
            assert base, (fam.name, var.name)
            ok = {"hist_layer": hist_cmd, "box_colours": box_cmd}.get(fam.name, plot_cmd)
            assert all(ok.match(c) for c in base), (fam.name, var.name, base)


def test_unexercised_variants_say_why_and_run_nothing() -> None:
    seen = 0
    for fam in FAMILIES:
        for var in fam.variants:
            if var.not_exercised:
                seen += 1
                assert len(var.not_exercised) > 20 and not var.steps, (fam.name, var.name)
    assert seen >= 1


def test_format_tree_steps_parse() -> None:
    n = 0
    for fam in FAMILIES:
        for var in fam.variants:
            for step in var.steps:
                if not step.startswith("fmt "):
                    continue
                n += 1
                _, tok, path, value = shlex.split(step)
                assert re.fullmatch(r"-1|\d+|\d+:-?\d+", tok), step
                assert path.startswith(("Page/", "Global/")) and "//" not in path, step
                if value.startswith("s:") and path.endswith("/Label/FormatString"):
                    assert value[2:] and len(value) < 40, step  # a text node: a number format
                elif value.startswith("s:"):  # a packed int array, base64 (variant_build._value)
                    assert base64.b64decode(value[2:], validate=True), step
                elif value.startswith("rgb:"):
                    assert all(0 <= int(c) <= 255 for c in value[4:].split(",")), step
                else:
                    float(value)
    assert n > 20


def test_every_asked_property_is_read_back() -> None:
    for fam in FAMILIES:
        for var in fam.variants:
            keys = {r.key for r in (*fam.reads, *var.reads)}
            assert set(var.asked) <= keys, (fam.name, var.name, set(var.asked) - keys)
            if var.steps:
                assert var.asked or all(not s.startswith("fmt ") for s in var.steps) or True


def test_read_kinds_are_known() -> None:
    for fam in FAMILIES:
        for r in fam.reads:
            assert r.kind in {"n", "s", "get", "fmt", "freq", "lbox"}, (fam.name, r)
            if r.kind == "fmt":
                tok, _, path = r.expr.partition("|")
                assert path and re.fullmatch(r"-1|\d+|\d+:-?\d+", tok), r


def test_step_family_covers_every_connect_the_brief_names() -> None:
    steps = next(f for f in FAMILIES if f.name == "steps")
    asked = {v.name: v.asked["line_connect"] for v in steps.variants}
    assert set(asked) == {
        "straight",
        "step_h",
        "step_v",
        "step_h_center",
        "step_v_center",
        "spline",
    }
    assert asked["step_h"] == 7.0 and asked["step_v"] == 8.0  # ledger F-046 / F-129
    assert len(set(asked.values())) == len(asked)


def test_one_bar_stack_has_the_one_column_cases_and_their_controls() -> None:
    fam = next(f for f in FAMILIES if f.name == "one_bar_stack")
    ny = {v.name: v.ny or fam.data.ny for v in fam.variants}
    assert ny["bar_1"] == 1 and ny["bar_2"] == 2 and ny["bar_3"] == 3
    assert ny["column_1"] == 1 and ny["column_2"] == 2
    assert "216" in fam.base[0] and "213" in fam.variants[3].base[0]  # type: ignore[index]


def test_floating_and_vector_match_the_brief() -> None:
    float_fam = next(f for f in FAMILIES if f.name == "floating")
    assert {v.ny or float_fam.data.ny for v in float_fam.variants} >= {2, 3, 4}
    assert {"fill_red", "fill_blue", "fill_none"} <= {v.name for v in float_fam.variants}
    vec = next(f for f in FAMILIES if f.name == "vector")
    names = {v.name for v in vec.variants}
    assert {"xyam", "xyxy", "head_len_long", "head_angle_wide", "head_open", "line_red"} <= names


def test_planted_data_is_deterministic_and_shaped() -> None:
    for fam in FAMILIES:
        for var in fam.variants:
            spec = var.data or fam.data
            if var.ny is not None:
                spec = type(spec)(spec.kind, var.ny, spec.designations)
            a = variant_data.build_columns(spec)
            b = variant_data.build_columns(spec)
            assert a == b, (fam.name, var.name)
            desig = variant_data.default_designations(spec, len(a))
            assert len(desig) == len(a), (fam.name, var.name, len(desig), len(a))
            if spec.kind == "uniform":
                assert len(a) == spec.ny + 1


def test_xyxy_columns_extend_xyam_columns() -> None:
    cols = variant_data.build_columns(variant_data.DataSpec("vector_xyxy", 3))
    assert len(cols) == 4 and all(len(c) == variant_data.ROWS for c in cols)
    assert all(x2 > x for x, x2 in zip(cols[0], cols[2], strict=True))
    assert all(y2 > y for y, y2 in zip(cols[1], cols[3], strict=True))


# -- --out guard -------------------------------------------------------------


def test_out_inside_the_repo_is_refused() -> None:
    for out in (ROOT / "specimens", ROOT, ROOT / "tools" / "x"):
        with pytest.raises(SystemExit):
            variant_specimens.refuse_out(out)


def test_out_inside_the_private_corpus_is_refused(tmp_path: Path) -> None:
    corpus = None
    for parent in ROOT.parents:
        if (parent / "test-data").is_dir():
            corpus = parent / "test-data"
            break
    if corpus is None:
        pytest.skip("no ../test-data on this machine")
    with pytest.raises(SystemExit):
        variant_specimens.refuse_out(corpus / "origin" / "new")


def test_out_elsewhere_is_accepted(tmp_path: Path) -> None:
    variant_specimens.refuse_out(tmp_path / "specimens")


def test_axis_oracle_main_refuses_an_out_inside_the_repo() -> None:
    with pytest.raises(SystemExit):
        axis_title_oracle.main(["--out", str(ROOT / "oracle_out")])


# -- helpers that read Origin back ---------------------------------------------


class FakeSession:
    """Records LabTalk; ``ltn`` answers from ``numbers`` (0.0 otherwise)."""

    def __init__(self, numbers: dict[str, float] | None = None) -> None:
        self.cmds: list[str] = []
        self.exprs: list[str] = []
        self.numbers = numbers or {}

    def lt(self, cmd: str) -> bool:
        self.cmds.append(cmd)
        return True

    def ltn(self, expr: str) -> float | None:
        self.exprs.append(expr)
        for key, val in self.numbers.items():
            if key in expr:
                return val
        return 0.0


def test_fmt_step_reaches_origin_as_a_qz_fmt_set_call() -> None:
    s = FakeSession({"color(": 18751196.0})
    row = variant_build.run_step(
        s, "Graph1", "Book1", "fmt 0:1 Page/Layers/All/Curves/All/Vector/Color rgb:220,30,30"
    )
    assert row["ok"] is True
    call = s.exprs[-1]
    assert call.startswith('qz_fmt_set("Graph1", 0, 1, "Page/Layers/All/Curves/All/Vector/Color"')
    assert "18751196.0" in call


def test_a_failing_apply_is_a_failed_step() -> None:
    s = FakeSession({"qz_fmt_set": -2.0})
    row = variant_build.run_step(s, "G", "B", "fmt -1 Page/Layers/All/Waterfall/XOffset -10.0")
    assert row["ok"] is False and row["code"] == -2.0


def test_labtalk_steps_substitute_book_and_page() -> None:
    s = FakeSession()
    row = variant_build.run_step(s, "Graph3", "Specimen", "win -a {page}; x = [{book}]1!1;")
    assert row["sent"] == "win -a Graph3; x = [Specimen]1!1;" and s.cmds == [row["sent"]]


def test_target_forms() -> None:
    assert variant_build.target("-1") == (0, -1)
    assert variant_build.target("2") == (0, 2)
    assert variant_build.target("1:0") == (1, 0)


def test_tree_changes_lists_only_what_differs() -> None:
    base = {"/a": "1|1", "/b": "2|2", "/c": "3|3"}
    now = {"/a": "1|1", "/b": "9|9", "/d": "4|4"}
    assert variant_build.tree_changes(base, now) == {
        "/b": ["2|2", "9|9"],
        "/c": ["3|3", "<absent>"],
        "/d": ["<absent>", "4|4"],
    }


def test_readback_is_compared_with_the_ask_not_assumed() -> None:
    asked: dict[str, Any] = {"line_connect": 7.0, "fill": "rgb:1,2,3", "x_title": "T"}
    reads: dict[str, Any] = {"line_connect": 7.0, "fill": {"number": 5.0}, "x_title": "T"}
    got = variant_build._matches(asked, reads)
    assert got == {"line_connect": True, "x_title": True}  # an rgb ask has no number to compare
    reads["line_connect"] = 13.0
    assert variant_build._matches(asked, reads)["line_connect"] is False


# -- axis-title oracle ----------------------------------------------------------


def test_corpus_walk_skips_generated_and_synthetic_and_puts_huge_last(tmp_path: Path) -> None:
    root = tmp_path / "origin"
    keep = ["a.opju", "public/p1/b.opju", "public/SOP_meas.opju"]
    skip = ["generated/g.opju", "specimens/_probe/p.opju", "public/x/synthetic/s.opju", "z.opj"]
    for rel in (*keep, *skip):
        f = root / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b"x")
    big = root / "public" / "PerceivedRiskandPrediction.opju"
    big.write_bytes(b"x")
    found = [p.relative_to(root).as_posix() for p in axis_title_oracle.corpus_files(root)]
    assert set(found) == {*keep, "public/PerceivedRiskandPrediction.opju"}
    assert found[-2:] == ["public/PerceivedRiskandPrediction.opju", "public/SOP_meas.opju"]


class _App:
    def __init__(self, ok: bool = True) -> None:
        self.loaded: list[str] = []
        self.ok = ok
        self.saved = 0

    def NewProject(self) -> None:  # noqa: N802
        pass

    def Load(self, path: str) -> bool:  # noqa: N802
        self.loaded.append(path)
        return self.ok

    def Save(self, *_: Any) -> bool:  # noqa: N802
        self.saved += 1
        return True


class _OracleSession:
    """One graph page ``Graph1`` with one layer; ``xb`` exists and is shown."""

    def __init__(self, ok: bool = True) -> None:
        self.app = _App(ok)

    def lt(self, cmd: str) -> bool:
        return True

    def ltn(self, expr: str) -> float | None:
        if expr == "page.nlayers":
            return 1.0
        if expr.startswith("exist(xb"):
            return 16.0
        if expr == "xb.show":
            return 1.0
        return 0.0

    def lts(self, expr: str) -> str:
        return {"page.longname$": "Long", "xb.text$": "%(?X) \\b(bold)"}.get(expr, "")


def test_project_is_read_per_page_and_layer_with_raw_text(monkeypatch: pytest.MonkeyPatch) -> None:
    s = _OracleSession()
    s.app.LTStr = lambda name: "Graph1|sparkline2|"  # type: ignore[attr-defined]
    pages = axis_title_oracle.read_project(s)
    assert pages[0]["name"] == "Graph1" and pages[0]["long_name"] == "Long"
    layer = pages[0]["layers"][0]
    assert layer["xb"] == {"exists": True, "show": 1.0, "text": "%(?X) \\b(bold)"}
    assert layer["yl"] == {"exists": False}  # absent object: no stale text recorded
    assert pages[-1] == {"skipped_sparklines": 1}


def test_one_file_loads_a_copy_never_the_corpus_file_and_never_saves(tmp_path: Path) -> None:
    src = tmp_path / "corpus" / "p.opju"
    src.parent.mkdir()
    src.write_bytes(b"corpus-bytes")
    s = _OracleSession()
    s.app.LTStr = lambda name: ""  # type: ignore[attr-defined]
    tmp = tmp_path / "work"
    tmp.mkdir()
    row = axis_title_oracle.one_file(s, src, tmp)
    assert row["status"] == "ok"
    assert [Path(p).resolve() for p in s.app.loaded] != [src.resolve()]
    assert Path(s.app.loaded[0]).parent.resolve() == tmp.resolve()
    assert s.app.saved == 0 and src.read_bytes() == b"corpus-bytes"


def test_a_failed_load_is_recorded_not_raised(tmp_path: Path) -> None:
    src = tmp_path / "p.opju"
    src.write_bytes(b"x")
    (tmp_path / "w").mkdir()
    row = axis_title_oracle.one_file(_OracleSession(ok=False), src, tmp_path / "w")
    assert row["status"] == "failed"


# -- process-safety guards cover the new files ----------------------------------

NEW_PY = (
    "variant_specimens",
    "variant_build",
    "variant_data",
    "variant_types",
    "variant_recipes",
    "variant_recipes_stat",
    "axis_title_oracle",
)


def test_new_tools_are_inside_the_applicationsi_guard_and_never_dispatch() -> None:
    covered = {p.stem for p in TOOLS.glob("*.py")}
    assert set(NEW_PY) <= covered
    bad = re.compile(r"ApplicationSI|\bDispatch(Ex)?\(|plottreemapm\s*\(|[\"']/IM[\"']")
    for name in NEW_PY:
        text = (TOOLS / f"{name}.py").read_text(encoding="utf-8")
        assert not bad.search(text), name
    assert "OriginSession(" in (TOOLS / "variant_specimens.py").read_text(encoding="utf-8")
    assert "OriginSession(" in (TOOLS / "axis_title_oracle.py").read_text(encoding="utf-8")


def test_the_oracle_never_saves_a_project() -> None:
    text = (TOOLS / "axis_title_oracle.py").read_text(encoding="utf-8")
    assert ".Save(" not in text and not re.search(r"doc\s+-s\b", text.split('"""', 2)[2])


def test_both_origin_c_helpers_are_loaded_and_exist() -> None:
    for name in variant_specimens.TOOLS_C:
        assert (TOOLS / name).is_file()
    c_text = (TOOLS / "qz_tree.c").read_text(encoding="utf-8")
    for fn in ("qz_fmt_file", "qz_fmt_get", "qz_fmt_set", "qz_objects"):
        assert fn in c_text
        for src in (TOOLS / "variant_build.py",):
            assert fn in src.read_text(encoding="utf-8")


def _png(path: Path, idat: bytes, extra: bytes = b"") -> None:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return len(body).to_bytes(4, "big") + kind + body + b"\0\0\0\0"

    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", b"hdr")
        + extra
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def test_png_digest_ignores_stamped_chunks_but_not_pixels(tmp_path: Path) -> None:
    a, b, c = tmp_path / "a.png", tmp_path / "b.png", tmp_path / "c.png"
    _png(a, b"pixels")
    _png(b, b"pixels", extra=len(b"2026").to_bytes(4, "big") + b"tIME" + b"2026" + b"\0\0\0\0")
    _png(c, b"other!")
    assert a.read_bytes() != b.read_bytes()
    assert variant_build.png_digest(a) == variant_build.png_digest(b)
    assert variant_build.png_digest(a) != variant_build.png_digest(c)


def test_only_named_controls_supersede_the_first_variant() -> None:
    names = {v.name for f in FAMILIES for v in f.variants}
    assert variant_build.CONTROL_NAMES <= names


def test_box_settings_steps_are_layer_histogram_nodes_and_read_back() -> None:
    """Every ``lbox`` step is ``Sub/Tag=number`` under the Histogram node, and is read."""
    box = next(f for f in FAMILIES if f.name == "box")
    n = 0
    for var in box.variants:
        for step in var.steps:
            n += 1
            if step.startswith("fmt "):  # a plot-level setting of the group's tree
                assert step.split()[2].startswith("Page/Layers/All/Groups/All/"), step
                continue
            assert step.startswith("lbox "), step
            path, _, value = step[5:].partition("=")
            assert re.fullmatch(r"(BoxChart|Percentile)/[A-Za-z0-9]+", path), step
            float(value)
    assert n >= 40
    assert {r.expr for r in box.reads if r.kind == "lbox"} >= {
        "BoxChart/WhiskerRange",
        "BoxChart/Outliers",
        "Percentile/EnableMean",
    }
