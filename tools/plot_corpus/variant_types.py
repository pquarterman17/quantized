"""Types shared by the variant-specimen recipe tables and the runner."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import NamedTuple

from variant_data import DataSpec

__all__ = ["Read", "Variant", "Family", "STATUSES"]

STATUSES = ("ok", "failed", "timeout", "not_exercised")


class Read(NamedTuple):
    """One read-back of Origin's own state.

    ``kind``: ``n`` numeric LabTalk expression, ``s`` string LabTalk expression,
    ``get`` the ``get %C -<opt>`` dataset option, ``fmt`` a format-tree node
    (``expr`` is ``<iplot>|<path>``; iplot -1 is the layer's tree), ``freq``
    Origin's own ``freqcounts`` of a hist_layer column (``expr`` is ``col,min,max,inc``).
    """

    key: str
    kind: str
    expr: str


@dataclass(frozen=True)
class Variant:
    """One specimen. ``steps`` run in order after the family's base commands.

    A step is LabTalk, or ``fmt <iplot> <tree path> <value>`` where value is a
    number, ``s:<text>`` or ``rgb:R,G,B`` (set through ``qz_tree.c``; iplot -1
    is the layer's tree). ``{book}`` and ``{page}`` are substituted.
    """

    name: str
    steps: tuple[str, ...] = ()
    ny: int | None = None  # overrides the family's Y-column count
    base: tuple[str, ...] | None = None  # overrides the family's base commands
    data: DataSpec | None = None  # overrides the family's data
    reads: tuple[Read, ...] = ()
    asked: dict[str, float | str] = field(default_factory=dict)  # read key -> asked value
    note: str = ""
    not_exercised: str = ""  # non-empty: recorded, not attempted (why)


@dataclass(frozen=True)
class Family:
    name: str
    data: DataSpec
    base: tuple[str, ...]  # LabTalk that makes the graph from the selected columns
    variants: tuple[Variant, ...]  # the first is the control (nothing changed)
    reads: tuple[Read, ...] = ()  # read back for EVERY variant of the family
    note: str = ""
    # extra trees dumped for every variant: "<layer>:<plot>" (plot -1 = the layer's tree)
    # or "hist:<layer>" (the layer's Histogram node, ``qz_hist.c``)
    extra_trees: tuple[str, ...] = ()
