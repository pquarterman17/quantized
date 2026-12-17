"""A data-attached note: placed off the frame (F-1463) and hung from its box centre (F-1464).

``sm_prediction_transition_changed`` ``Figure``: 17 notes attached to the data (attach 2, anchor 1:
the field is the box's top-left corner, F-441). The cell numbers stand over their cells in Origin's
picture because the script that wrote them centred each BOX on its cell; the app draws the text
smaller than Origin, so hanging it from the corner left it left of the cell. The title
"Reference changed; n = 240" stands above the frame, where the corner test refused it.

Origin's own read-back (``page_size_oracle``, local only) proves both: over every attach-2 note of
the corpus, ``frame + fraction * frame size`` equals the object's ``left`` / ``top`` (392 inside the
frame, 62 outside it standing on the page, all anchor 1); the box is the text's own, so its centre
is the ink's centre.
"""

from __future__ import annotations

from typing import Any

import pytest

from opju_text_builder import text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_text_frames import with_framed_text

AXES = (0.0, 10.0, 100.0, 200.0)
FRAME = (1000, 500, 5400, 4000)  # 4400 x 3500 page units
GEOM = (AXES, False, False, FRAME)
PAGE = (6432, 4923)


def _marks(
    text: str, a: float, b: float, *, page: Any = PAGE, geometry: Any = GEOM, **kw: Any
) -> list[dict[str, Any]]:
    kw.setdefault("attach", 2)
    kw.setdefault("size", (400, 100))
    obj = text_object("Text", text, a, b, **kw)
    got = with_framed_text(None, obj, 0, len(obj), geometry=geometry, page=page)
    return got.annotation_marks if got else []


def test_a_single_line_data_note_hangs_from_its_box_centre() -> None:
    (m,) = _marks("135", 4.0, 150.0)
    assert m["anchor"] == "tc"
    assert m["x"] == pytest.approx(4.0 + 0.5 * 400 / 4400 * 10)
    assert m["y"] == pytest.approx(150.0)


def test_a_multi_line_data_note_keeps_its_corner() -> None:
    (m,) = _marks("a\r\nb", 4.0, 150.0)
    assert "anchor" not in m and m["x"] == pytest.approx(4.0)


def test_a_page_or_frame_attached_note_keeps_its_corner() -> None:
    (m,) = _marks("135", 0.4, 0.5, attach=0)
    assert "anchor" not in m


def test_a_title_above_the_frame_is_drawn_and_flagged() -> None:
    # b = 210: above the frame's top (200), 500 - 0.1 * 3500 = 150 on the page
    (m,) = _marks("Reference changed", 2.0, 210.0, size=(900, 89))
    assert m["off_frame"] is True and m["anchor"] == "tc"
    assert m["y"] == pytest.approx(210.0)


@pytest.mark.parametrize("anchor", [0, 4, 7])
def test_off_the_frame_only_the_top_left_anchor_is_proven(anchor: int) -> None:
    assert _marks("Reference changed", 2.0, 210.0, size=(900, 89), anchor=anchor) == []


def test_a_data_note_off_the_page_or_without_a_page_is_not_drawn() -> None:
    assert _marks("Title", 2.0, 400.0, size=(900, 89)) == []  # 500 - 2 * 3500: off the page
    assert _marks("Title", 2.0, 210.0, size=(900, 89), page=None) == []


_TRANS = (
    "public/Linfeng12321_evidence-sufficiency-storage-decision-support/figures/sm/"
    "sm_prediction_transition_changed.opju"
)


@pytest.mark.realdata
def test_realdata_trans_figure_has_its_title_and_centred_cell_numbers() -> None:
    path = origin_corpus_dir() / _TRANS
    if not path.is_file():
        pytest.skip("trans project absent")
    (fig,) = figures_opju.extract_figures_opju(path.read_bytes())
    marks = {m["text"]: m for m in fig["annotation_marks"]}
    assert "Reference changed; n = 240" in marks
    assert marks["Reference changed; n = 240"].get("off_frame") is True
    cells = [m for m in fig["annotation_marks"] if m["text"].isdigit()]
    assert len(cells) == 16 and all(m["anchor"] == "tc" for m in cells)
