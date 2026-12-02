"""``opju_layer_record``: Origin's per-axis reverse switch (ledger F-340).

Origin draws an axis right to left when ``layer.x.reverse`` is set XOR a ``from > to`` pair is
stored. The switch is bit ``0x08`` of record byte 45 (X) and 88 (Y), ten bytes before each scale
field. The decode expresses a drawn-reversed axis as ``from > to`` with a negative step (R-38), so
the switch swaps the pair and negates the step. The corpus proof is ``tools/plot_corpus/
axis_reverse_compare.py`` against Origin's read-back; ``test_realdata_*`` replays it."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opju_layer_record import layer_record
from test_io_origin_opju_layer_record import _encode, _layer

X_OFF, Y_OFF = 45, 88


def _record(x_flags: int = 0, y_flags: int = 0, **kw: object) -> bytes:
    buf = bytearray(_layer(**kw))  # type: ignore[arg-type]
    buf[X_OFF], buf[Y_OFF] = x_flags, y_flags
    return _encode(bytes(buf))


def test_the_bytes_sit_ten_before_the_scale_fields() -> None:
    assert (X_OFF, Y_OFF) == (55 - 10, 98 - 10)


def test_no_switch_keeps_the_stored_direction() -> None:
    got = layer_record(_record(), 0, drawn=True)
    assert got == (0.0, 10.0, -1.0, 1.0, False, False, 2.0, 0.5)


def test_the_stored_pair_is_the_default_the_switch_does_not_touch() -> None:
    assert layer_record(_record(x_flags=0x08, y_flags=0x08), 0) == (
        0.0,
        10.0,
        -1.0,
        1.0,
        False,
        False,
        2.0,
        0.5,
    )


def test_x_switch_draws_x_right_to_left() -> None:
    got = layer_record(_record(x_flags=0x08), 0, drawn=True)
    assert got == (10.0, 0.0, -1.0, 1.0, False, False, -2.0, 0.5)


def test_y_switch_draws_y_top_to_bottom() -> None:
    got = layer_record(_record(y_flags=0x08), 0, drawn=True)
    assert got == (0.0, 10.0, 1.0, -1.0, False, False, 2.0, -0.5)


def test_both_switches() -> None:
    got = layer_record(_record(x_flags=0x08, y_flags=0x08), 0, drawn=True)
    assert got is not None and got[:4] == (10.0, 0.0, 1.0, -1.0) and got[6:] == (-2.0, -0.5)


def test_a_switch_on_a_stored_descending_pair_cancels_it() -> None:
    """Specimen ``xrev_swap_*``: reverse = 1 with from > to is drawn left to right."""
    got = layer_record(_record(x_flags=0x08, x=(1800.0, 1000.0, -100.0)), 0, drawn=True)
    assert got is not None and got[:2] == (1000.0, 1800.0) and got[6] == 100.0


def test_a_stored_descending_pair_without_the_switch_stays_reversed() -> None:
    got = layer_record(_record(x=(1800.0, 1000.0, -100.0)), 0, drawn=True)
    assert got is not None and got[:2] == (1800.0, 1000.0) and got[6] == -100.0


@pytest.mark.parametrize("flags", [0x01, 0x10, 0x20, 0x80, 0xF7])
def test_other_bits_of_the_byte_are_not_the_switch(flags: int) -> None:
    got = layer_record(_record(x_flags=flags, y_flags=flags), 0, drawn=True)
    assert got == (0.0, 10.0, -1.0, 1.0, False, False, 2.0, 0.5)


def test_the_switch_is_independent_of_the_axis_scale() -> None:
    rec = _record(x_flags=0x08, x=(1.0, 100.0, 1.0), xs=b"\x08\x01", ys=b"\x08\x01")
    got = layer_record(rec, 0, drawn=True)
    assert got is not None and got[:2] == (100.0, 1.0) and got[4] is True and got[5] is True


def _oracle() -> dict[str, object] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "axis_reverse_oracle" / "axis_reverse.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


@pytest.mark.realdata
def test_realdata_every_layer_is_drawn_in_origins_direction() -> None:
    """Against Origin's read-back of every corpus ``.opju`` layer: no layer is reversed by us that
    Origin draws forward, and none Origin reverses is drawn forward."""
    oracle = _oracle()
    if not oracle:
        pytest.skip("axis-reverse oracle absent")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools" / "plot_corpus"))
    from axis_reverse_compare import compare_project

    corpus = origin_corpus_dir()
    judged = reversed_right = 0
    for rel, entry in oracle.items():
        path = corpus / rel
        if rel == "_meta" or entry.get("status") != "ok" or not path.is_file():  # type: ignore[attr-defined]
            continue
        counts, _ = compare_project(path.read_bytes(), entry)  # type: ignore[arg-type]
        judged += 1
        reversed_right += counts["x_right"] + counts["y_right"]
        assert not counts["x_wrong"] and not counts["y_wrong"], rel
        assert not counts["x_missed"] and not counts["y_missed"], rel
        assert not counts["x_undecoded_reversed"] and not counts["y_undecoded_reversed"], rel
    if not judged:
        pytest.skip("no corpus project covered by the oracle")
    assert reversed_right > 0
