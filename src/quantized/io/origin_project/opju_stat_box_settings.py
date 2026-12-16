"""A box / violin layer's own box settings on its figure (F-600 to F-609).

The settings are read from the layer's ``_BCO2`` block (``opju_box_options``: fixed places of an
unpacked LZ4 block) and the quantile rule from the plot records. The block of a layer is found
by its ORDER in the page: a graph page holds one ``_BCO2`` per layer, in layer order, and the
importer's layer number is the 1-based ordinal of the layer's length-prefixed anchor. A page
whose block count differs from its anchor count (a block hidden inside a larger packed block) is
NOT read: an index into a list with a hole would name the wrong layer.

``stat_box`` on a figure (box / violin curves, or a ``stat_layer``): ``whisker`` (Origin's
``WhiskerRange``), ``box_range``, ``whisker_coeff``, ``outliers``, ``box_type``, ``box_style``,
``mean`` (effective: a dots or bar layer reads every symbol off), ``symbols`` (the other enabled
percentile symbols), ``symbol_size`` (points), ``connect_data`` (where the layer joins its rows'
points, ``opju_box_connect``), ``quantile`` ("default": Origin's own rule, EDF with
averaging, on every plot of the page). The whisker and quantile rules ride with the figure into the
stage's box rule (F-620). ``box_whisker_rule_differs`` marks a page whose box is proven not to be
the app's (a box range other than 25 to 75 percent, or a box style the stage does not draw);
``box_quantile_not_read`` marks a page whose quantile rule was not read, so the stage keeps its
linear quartiles.

Pure library: bytes and figures in, figures out.
"""

from __future__ import annotations

import re
import struct
from typing import Any

from quantized.io.origin_project.figure_geometry import opju_anchor_has_length_prefix
from quantized.io.origin_project.opju_box_connect import layer_connect_flags
from quantized.io.origin_project.opju_box_options import MEAN_LOOK_KEYS, bco2_blocks, box_options
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_labels import _plot_chunks

__all__ = [
    "QUANTILE_NOT_READ",
    "WHISKER_DIFFERS",
    "WHISKER_NAMES",
    "apply_stat_box_settings",
    "page_box_blocks",
    "page_box_layers",
    "symbol_size",
]

#: Figure-level fidelity note: Origin's box is not the app's (box range or box style).
WHISKER_DIFFERS = "box_whisker_rule_differs"
#: Figure-level fidelity note: the quantile rule was not read, so the app's linear quartiles stand.
QUANTILE_NOT_READ = "box_quantile_not_read"
WHISKER_NAMES = {0: "none", 4: "sd", 5: "se", 6: "iqr", 7: "range"}
_ANCHOR = re.compile(rb"\x03\x00\x00[\x1f\x5f]")
_SYMBOLS = {0x01: "min", 0x02: "p1", 0x08: "p99", 0x10: "max", 0x40: "median"}
_INTERPOLATE_BYTE = 93
_SIZE_AT, _SIZE_PER_POINT = (
    108,
    500,
)  # Percentile/Size: u16 = size x 500 (spec: 5 -> 2500, 12 -> 6000)
_KINDS = frozenset({"box", "violin"})


def symbol_size(block: bytes) -> float | None:
    (raw,) = struct.unpack_from("<H", block, _SIZE_AT)
    return raw / _SIZE_PER_POINT if 0 < raw <= 60 * _SIZE_PER_POINT else None


def page_box_blocks(b: bytes, region: tuple[int, int]) -> list[bytes | None] | None:
    """The unpacked ``_BCO2`` block of every layer of the page spanning ``region``, in layer order,
    or ``None`` when the page's blocks cannot be tied to its layers (their count is not the
    length-prefixed anchor count: an index into a list with a hole would name the wrong layer)."""
    page = b[region[0] : region[1]]
    anchors = [
        m for m in _ANCHOR.finditer(page) if opju_anchor_has_length_prefix(b, region[0] + m.start())
    ]
    blocks = bco2_blocks(page)
    return blocks if anchors and len(blocks) == len(anchors) else None


def page_box_layers(b: bytes, region: tuple[int, int]) -> list[dict[str, Any] | None] | None:
    """The settings of every layer of the page spanning ``region``, in layer order (``None`` for a
    layer whose block does not read), or ``None`` when the page's blocks cannot be tied to its
    layers (``page_box_blocks``)."""
    page = b[region[0] : region[1]]
    blocks = page_box_blocks(b, region)
    if blocks is None:
        return None
    chunks = _plot_chunks(page)
    default_rule = bool(chunks) and all(
        len(c) > _INTERPOLATE_BYTE and c[_INTERPOLATE_BYTE] == 0 for c in chunks
    )
    flags = layer_connect_flags(page)
    flags = flags if len(flags) == len(blocks) else [None] * len(blocks)
    out: list[dict[str, Any] | None] = []
    for block, connect in zip(blocks, flags, strict=True):
        got = box_options(block)
        if got is None or block is None:
            out.append(None)
            continue
        enable = int(got.pop("enable"))
        for key in MEAN_LOOK_KEYS:  # the mean symbol's look is read by ``opju_box_look``
            got.pop(key, None)
        got.pop("pct_shape", None)  # the further percentile symbols' look: ``opju_box_look``
        got.pop("pct_interior", None)
        got["symbols"] = [name for bit, name in _SYMBOLS.items() if enable & bit]
        size = symbol_size(block)
        if size is not None:
            got["symbol_size"] = size
        if default_rule:
            got["quantile"] = "default"
        if connect:  # ShowDataLine (F-1230): a line through the points of every row
            got["connect_data"] = True
        out.append(got)
    return out


def _differs(opts: dict[str, Any]) -> bool:
    """A box the stage cannot draw as Origin does: another box range, a box style other than the
    plain box, or a whisker setting outside the ones ``boxRuleSeed`` maps."""
    return bool(opts["whisker"] not in range(8) or opts["box_range"] != 2 or opts["box_style"] != 1)


def apply_stat_box_settings(figs: list[dict[str, Any]], b: bytes) -> list[dict[str, Any]]:
    """``figs`` with ``stat_box`` on every box / violin figure and ``stat_layer`` figure whose layer
    reads, and the note ``WHISKER_DIFFERS`` where the layer's box is proven not to be the app's
    (whiskers, box range, or no box). Every other figure comes back as it was."""
    layers: dict[str, list[dict[str, Any] | None] | None] = {}
    out: list[dict[str, Any]] = []
    for fig in figs:
        curves = fig.get("curves") or []
        kinds = {c.get("plotType") for c in curves} | (
            {(fig.get("stat_layer") or {}).get("kind")} if fig.get("stat_layer") else set()
        )
        name = str(fig.get("name") or "")
        layer = fig.get("layer")
        if (
            not name
            or not isinstance(layer, int)
            or layer < 1
            or len(kinds) != 1
            or not kinds <= _KINDS
        ):
            out.append(fig)
            continue
        if name not in layers:
            span = page_span(b, name)
            layers[name] = page_box_layers(b, span) if span else None
        page = layers[name]
        opts = page[layer - 1] if page is not None and layer <= len(page) else None
        if opts is None:
            out.append(fig)
            continue
        patch: dict[str, Any] = {"stat_box": opts}
        if _differs(opts):
            patch[WHISKER_DIFFERS] = True
        if kinds == {"box"} and not opts.get("quantile"):
            patch[QUANTILE_NOT_READ] = True
        out.append({**fig, **patch})
    return out
