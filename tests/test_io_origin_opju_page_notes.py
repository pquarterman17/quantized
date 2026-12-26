"""Centred notes and page labels of a ``.opju`` page (ledger F-365 to F-367).

Synthetic shapes lock the decode and every fail-closed gate; the ``realdata`` test replays the whole
import against Origin's own read-back (``page_size_oracle/page_size.json``, local only).
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_page_notes import assign_page_notes, pin_to_panel
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.origin_richtext import clean_richtext
from test_io_origin_opju_text_position import GEOM, _obj

PAGE = (6432, 4923)
TC = bytes([0x86, 0x01, 0x06])
BC = bytes([0x86, 0x01, 0x0E])


def _note(a: float, b: float, flag: int, **kw: Any) -> Any:
    raw = _obj("Text", "***", a, b, flag=flag, **kw)
    got = with_framed_text(None, raw, 0, len(raw), geometry=GEOM, page=PAGE)
    assert got is not None
    return got


def test_a_top_centre_note_is_drawn_centred_on_its_data_point() -> None:
    (m,) = _note(5.0, 150.0, 0x22, style_code=TC).annotation_marks
    assert (m["x"], m["y"], m["anchor"]) == (pytest.approx(5.0), pytest.approx(150.0), "tc")


def test_a_bottom_centre_note_is_drawn_centred_on_its_data_point() -> None:
    (m,) = _note(5.0, 150.0, 0x22, style_code=BC).annotation_marks
    assert m["anchor"] == "bc"


def test_a_corner_note_carries_no_anchor_key() -> None:
    (m,) = _note(0.25, 0.5, 0x20).annotation_marks  # attach 0: fractions of the frame
    assert "anchor" not in m  # an old reader and every existing fixture read it unchanged
    (d,) = _note(5.0, 150.0, 0x22).annotation_marks  # attach 2, one line: its box centre (F-1464)
    assert d["anchor"] == "tc"


@pytest.mark.parametrize(
    ("xy", "code"),
    [
        ((0.1, 150.0), TC),
        ((9.9, 150.0), TC),
        ((5.0, 102.0), TC),
        ((5.0, 198.0), BC),
        ((5.0, 200.0), BC),
    ],
)
def test_a_centred_note_whose_box_leaves_the_frame_is_not_drawn(
    xy: tuple[float, float], code: bytes
) -> None:
    # 900 x 300 page units in a 4400 x 3500 frame: half the box is 0.10 of the x axis
    assert _note(*xy, 0x22, style_code=code).annotation_marks == []


def test_a_centred_note_attached_to_the_page_is_not_drawn() -> None:
    assert _note(0.25, 0.5, 0x21, style_code=TC).annotation_marks == []


def test_anchor_3_is_the_bottom_left_and_anchor_0_is_a_corner() -> None:
    (b,) = _note(5.0, 150.0, 0x22, style_code=bytes([0x86, 0x01, 0x08])).annotation_marks
    assert b["anchor"] == "bl"  # F-1001
    (m,) = _note(5.0, 150.0, 0x22, style_code=bytes([0x86, 0x01, 0x80])).annotation_marks
    assert "anchor" not in m


# ---------------------------------------------------------------- page labels


def test_a_page_note_outside_the_frame_is_a_candidate_with_its_page_corner() -> None:
    got = _note(0.05, 0.5, 0x21)
    assert got.annotation_marks == []
    (c,) = got.page_notes
    assert (c["x"], c["y"], c["w"], c["h"]) == (0.05, 0.5, 900.0, 300.0)


@pytest.mark.parametrize(
    "kw",
    [
        {"flag": 0x22},  # data-attached
        {"flag": 0x20},  # axis-attached
        {"flag": 0x21, "rot": bytes([0x05, 0, 0, 0x84, 0x03, 0x1A])},  # rotated
        {"flag": 0x21, "size": None},  # no box
        {"flag": 0x21, "style_code": TC},  # not a corner
    ],
)
def test_only_a_proven_page_corner_is_a_candidate(kw: dict[str, Any]) -> None:
    flag = kw.pop("flag")
    assert _note(0.05, 0.5, flag, **kw).page_notes == ()


def test_a_page_note_off_the_page_is_not_a_candidate() -> None:
    assert _note(0.99, 0.5, 0x21).page_notes == ()


PG = {"width": 1000, "height": 1000}
FRAMES = [
    {"left": 100, "top": 100, "right": 400, "bottom": 400},
    {"left": 600, "top": 100, "right": 900, "bottom": 400},
]


def _cand(x: float, y: float) -> dict[str, Any]:
    return {"text": "(b)", "x": x, "y": y, "w": 50.0, "h": 40.0}


def test_a_label_keeps_its_offset_from_the_nearest_frame() -> None:
    # 0.55, 0.06 = page units 550, 60: left of and above the second frame
    i, u, v = pin_to_panel(_cand(0.55, 0.06), FRAMES, PG) or (-1, 0, 0)
    assert i == 1
    assert (u, v) == (pytest.approx((550 - 600) / 300), pytest.approx((60 - 100) / 300))


def test_a_label_far_from_every_frame_stays_listed() -> None:
    assert (
        pin_to_panel(
            {"text": "t", "x": 0.0, "y": 0.99, "w": 10.0, "h": 10.0},
            FRAMES[:1],
            {"width": 5000, "height": 5000},
        )
        is None
    )


def _page(*cands: dict[str, Any], layers: int = 2) -> list[dict[str, Any]]:
    figs = [
        {
            "name": "G",
            "layer": i + 1,
            "frame": FRAMES[i % 2],
            "page": PG,
            "annotation_marks": [],
            "_page_cands": (),
        }
        for i in range(layers)
    ]
    figs[0]["_page_cands"] = cands
    return figs


def test_the_page_pass_sets_the_note_on_its_owner_and_pops_the_candidates() -> None:
    figs = _page(_cand(0.55, 0.06))
    assign_page_notes(figs)
    assert "page_notes" not in figs[0]
    assert figs[1]["page_notes"] == [
        {"text": "(b)", "u": pytest.approx(-0.166667), "v": pytest.approx(-0.133333)}
    ]
    assert all("_page_cands" not in f for f in figs)


def test_a_one_layer_page_keeps_its_notes_listed() -> None:
    figs = _page(_cand(0.05, 0.06), layers=1)
    assign_page_notes(figs)
    assert "page_notes" not in figs[0] and "_page_cands" not in figs[0]


def test_a_note_its_own_layer_already_drew_is_not_repeated() -> None:
    figs = _page(_cand(0.55, 0.06))
    host = next(f for f in figs if f.get("_page_cands"))
    host["annotation_marks"] = [{"text": "(b)", "x": 1, "y": 1}]
    assign_page_notes(figs)
    assert all("page_notes" not in f for f in figs)


def test_the_same_words_drawn_by_another_layer_do_not_hide_a_label() -> None:
    figs = _page(_cand(0.55, 0.06))
    other = next(f for f in figs if not f.get("_page_cands"))
    other["annotation_marks"] = [{"text": "(b)", "x": 1, "y": 1}]
    assign_page_notes(figs)
    assert sum(len(f.get("page_notes", ())) for f in figs) == 1


def test_a_layer_off_the_page_owns_no_label_and_its_own_label_goes_to_a_panel() -> None:
    figs = _page(_cand(0.55, 0.06))
    parked = {
        **figs[0],
        "layer": 9,
        "off_page": True,
        "frame": {"left": -900, "top": 60, "right": -100, "bottom": 400},
        "_page_cands": (_cand(0.002, 0.06),),  # at the page's left edge, beside the parked frame
    }
    assign_page_notes([*figs, parked])
    assert "page_notes" not in parked
    assert sum(len(f.get("page_notes", ())) for f in figs) == 2


def test_a_label_beside_a_hidden_layer_goes_to_a_shown_panel() -> None:
    """The hidden layer is dropped after this pass, and a label pinned to it went with it."""
    figs = _page(_cand(0.44, 0.06), layers=3)  # nearest to layers 1 and 3, both on the left frame
    for hidden in ({0}, {2}, {0, 1}):
        page = [dict(f) for f in figs]
        page[1]["_page_cands"], page[0]["_page_cands"] = page[0]["_page_cands"], ()
        page[2]["_page_cands"] = page[1]["_page_cands"] if 1 in hidden else ()
        assign_page_notes(page, hidden)
        owners = [i for i, f in enumerate(page) if f.get("page_notes")]
        assert owners == [min({0, 2} - hidden)]
    pair = _page(_cand(0.55, 0.06))  # layer 1's label, over layer 2
    assign_page_notes(pair, {1})
    assert [len(f.get("page_notes", ())) for f in pair] == [1, 0]


def test_a_label_a_hidden_layer_hosts_is_not_drawn() -> None:
    figs = _page(_cand(0.55, 0.06))
    host = next(i for i, f in enumerate(figs) if f.get("_page_cands"))
    assign_page_notes(figs, {host})
    assert all("page_notes" not in f and "_page_cands" not in f for f in figs)


# ---------------------------------------------------------------- the real corpus


def _oracle(name: str, folder: str) -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / folder / name
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


def _key(text: str) -> str:
    return re.sub(r"\s+", "", clean_richtext(text or ""))


@pytest.mark.realdata
def test_realdata_every_page_label_and_centred_note_sits_where_origin_puts_it() -> None:
    """A page label (frame + u, v back in page units) lies on the box ``left`` / ``top`` Origin
    reports for a page-attached object of its text; a centred note lies on its box's top-centre
    (``tc``) or bottom-centre (``bc``). Both kinds are drawn at all."""
    oracle = _oracle("page_size.json", "page_size_oracle")
    legends = _oracle("legends.json", "legend_oracle")
    if not oracle or not legends:
        pytest.skip("oracle absent")
    corpus = origin_corpus_dir()
    drawn = {"page": 0, "tc": 0, "bc": 0}
    for rel, row in oracle.items():
        path = corpus / rel
        if (
            rel == "_meta"
            or row.get("status") != "ok"
            or not rel.endswith(".opju")
            or not path.is_file()
        ):
            continue
        texts = {
            (pg["name"], ly["index"], o["name"]): o.get("text") or ""
            for pg in legends.get(rel, {}).get("pages", [])
            for ly in pg.get("layers", [])
            for o in ly["objects"]
        }
        pages = {p["name"]: p for p in row["pages"] if p.get("width") is not None}
        for f in figures_opju.extract_figures_opju(path.read_bytes()):
            pg = pages.get(f["name"])
            if pg is None or not f.get("frame") or f["layer"] - 1 >= len(pg["layers"]):
                continue
            fr = f["frame"]
            objs = [
                (o, _key(texts.get((f["name"], i, o["name"]), "")))
                for i, ly in enumerate(pg["layers"])
                for o in ly["objects"]
            ]
            for n in f.get("page_notes", []):
                x = fr["left"] + n["u"] * (fr["right"] - fr["left"])
                y = fr["top"] + n["v"] * (fr["bottom"] - fr["top"])
                # F-1610: a panel's title is pinned too; it is attached to the layer, above it
                kinds = (0, 1) if n["v"] < 0 else (1,)
                same = [o for o, k in objs if k == _key(n["text"]) and o["attach"] in kinds]
                assert any(
                    abs(x - o["left"]) / pg["width"] < 0.003
                    and abs(y - o["top"]) / pg["height"] < 0.004
                    for o in same
                ), (rel, f["name"], n)
                drawn["page"] += 1
            for m in f["annotation_marks"]:
                kind = m.get("anchor")
                if kind not in ("tc", "bc") or f["x_log"] or f["y_log"]:
                    continue
                fx = (m["x"] - f["x_from"]) / (f["x_to"] - f["x_from"])
                fy = (m["y"] - f["y_to"]) / (f["y_from"] - f["y_to"])
                x = fr["left"] + fx * (fr["right"] - fr["left"])
                y = fr["top"] + fy * (fr["bottom"] - fr["top"])
                same = [o for o, k in objs if k == _key(m["text"])]
                assert any(
                    abs(x - (o["left"] + o["width"] / 2)) / pg["width"] < 0.003
                    and abs(y - (o["top"] + (o["height"] if kind == "bc" else 0))) / pg["height"]
                    < 0.004
                    for o in same
                ), (rel, f["name"], m)
                drawn[kind] += 1
    assert drawn["page"] >= 100  # 177 at the time of writing
    assert drawn["tc"] >= 50 and drawn["bc"] >= 150  # 80 and 206
