"""A bar filled with a colour map: the record's direction and the ramp object (ledger F-1360).

Origin's specimens (``tools/plot_corpus/variant_recipes_o4.py``, family ``bar_gradient``) saved the
direction in byte 200 and the shading mode in byte 217 and bits 5 and 6 of byte 200; the ramp is the
packed object after the record. Synthetic shapes run in CI; the ``realdata`` anchor reads
``Fig2.a&b_20250604`` ``Graph1`` in place (a viridis ramp, entry 0 ``#FDE724`` at the top).
"""

from __future__ import annotations

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.curve_style_bar import bar_fields
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_bar_gradient import apply_bar_gradient, colour_map

HEADER = bytes.fromhex("0100010000010000")
PALETTE = ["#000000"] * 24


def _ramp(f=lambda i: (255 - i, 0, i)) -> bytes:
    return b"".join(bytes((*f(i), 1)) for i in range(256))


def _pack(data: bytes, *, runs: bool = False) -> bytes:
    """A token stream Origin's packing reads back: literals of at most 127 bytes and, with ``runs``,
    the 0x80 zero-run and 0xC0 repeat tokens (a zero of the header joins the entry after it)."""
    out, i, lit = bytearray(), 0, bytearray()

    def flush() -> None:
        while lit:
            chunk, lit[:] = lit[:127], lit[127:]
            out.append(len(chunk))
            out.extend(chunk)

    while i < len(data):
        n = 1
        while runs and i + n < len(data) and data[i + n] == data[i] and n < 66:
            n += 1
        if runs and n >= 3:
            flush()
            out.extend((0x80 | (n - 3),) if data[i] == 0 else (0xC0 | (n - 3), data[i]))
            i += n
        else:
            lit.append(data[i])
            i += 1
    flush()
    return bytes(out)


def _object(ramp: bytes, *, runs: bool = False, header: bytes = HEADER) -> bytes:
    return bytes(30) + b"\xc0\x11" + _pack(header + ramp, runs=runs) + bytes(30)


def test_the_ramp_reads_back_entry_by_entry() -> None:
    b = _object(_ramp())
    got = colour_map(b, 0, len(b))
    assert got is not None and len(got) == 1536
    assert got[:6] == "ff0000" and got[-6:] == "0000ff" and got[6:12] == "fe0001"


def test_a_zero_run_that_joins_the_header_to_the_first_entry() -> None:
    ramp = _ramp(lambda i: (i, 255 - i, 128))  # entry 0 starts with a zero, as the saved bytes did
    b = _object(ramp, runs=True)
    assert (
        b"\x80" in b[30:60]
    )  # the header's zeros and the entry's first byte are ONE zero-run token
    got = colour_map(b, 0, len(b))
    assert got is not None and got[:6] == "00ff80" and got[-6:] == "ff0080"


@pytest.mark.parametrize(
    "b",
    [
        _object(_ramp(), header=bytes(8)),  # not the header
        _object(_ramp()[:-4]),  # one entry short: the stream runs past the object
        bytes(40),  # no object at all
        _object(bytes([9]) * 1024),  # the fourth byte of an entry is 1
    ],
)
def test_an_object_that_does_not_fit_reads_nothing(b: bytes) -> None:
    assert colour_map(b, 0, len(b)) is None


def test_two_different_maps_in_one_span_read_nothing() -> None:
    b = _object(_ramp()) + _object(_ramp(lambda i: (i, i, i)))
    assert colour_map(b, 0, len(b)) is None
    assert colour_map(b, 0, 30 + 2 + 1040) is not None  # the first alone


def _record(b200: int = 0, b217: int = 2) -> bytes:
    rec = bytearray(519)
    rec[76], rec[200], rec[217] = 203, b200, b217
    return bytes(rec)


def test_the_colour_map_mode_gives_its_direction() -> None:
    assert bar_fields(_record(3), PALETTE)["barGradientDir"] == 3
    assert bar_fields(_record(0), PALETTE)["barFill"] == "gradient"
    assert "color" not in bar_fields(
        _record(0), PALETTE
    )  # the stored colour is not what Origin draws


@pytest.mark.parametrize(
    "rec", [_record(0x20), _record(0x40, 0), _record(1, 1), _record(0, 0)]
)  # lightness / two-colour modes, an unread mode in byte 217, the solid fill
def test_no_other_mode_claims_a_ramp(rec: bytes) -> None:
    assert "barGradientDir" not in bar_fields(rec, PALETTE)


def test_the_direction_and_ramp_join_into_the_curve() -> None:
    b = _object(_ramp())
    curve: dict[str, object] = {"barGradientDir": 5}
    apply_bar_gradient(curve, b, 0, len(b))
    assert curve["barGradient"] == {"dir": 5, "stops": colour_map(b, 0, len(b))}
    assert "barGradientDir" not in curve


@pytest.mark.parametrize("d", [8, 9, 31])
def test_a_direction_no_picture_proves_is_not_drawn(d: int) -> None:
    b = _object(_ramp())
    curve: dict[str, object] = {"barGradientDir": d}
    apply_bar_gradient(curve, b, 0, len(b))
    assert curve == {}


def test_without_the_ramp_the_claim_is_dropped() -> None:
    curve: dict[str, object] = {"barGradientDir": 0}
    apply_bar_gradient(curve, bytes(40), 0, 40)
    assert curve == {}


_STUN = "stunnerx_CTDHNN-data-code/code/fig2/plot/Fig2.a&b_20250604.opju"


@pytest.mark.realdata
def test_realdata_stun_graph1_bars_carry_the_viridis_map() -> None:
    path = origin_corpus_dir() / "public" / _STUN
    if not has_project(path):
        pytest.skip("corpus absent")
    raw = path.read_bytes()
    prim, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    graphs = {f["name"]: f for f in figs if f["name"] in ("Graph1", "Graph2")}
    assert set(graphs) == {"Graph1", "Graph2"}
    for fig in graphs.values():
        grads = [c["barGradient"] for c in fig["curves"] if "barGradient" in c]
        assert len(grads) == 1 and grads[0]["dir"] == 0
        stops = grads[0]["stops"]
        assert len(stops) == 1536 and stops[:6] == "fde724" and stops[-6:] == "440154"
        assert all(c["barFill"] == "gradient" for c in fig["curves"] if "barGradient" in c)
