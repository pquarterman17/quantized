"""A second Y axis INSIDE one graph layer: which curves are attached to it, and its scale.

Origin can draw some curves of ONE layer against the layer's second Y scale (Plot Details,
"attach to the second axis"; format tree ``Curves/All/Misc/AttachedAxis`` = 1). Drawn on the
first scale their values are read wrong (ledger F-1600).

**The flag** is read with each curve (``opju_attached_axis``, as ``curve["secondY"]``).

**The scale** is the layer's right-hand leaf of ``_cart_object`` (``opju_right_axis_range``, F-970):
From, To, step, then one ``00`` byte (the first of the values) and the scale type: ``00`` linear,
``01`` log10. A layer without ``IndividualRescale`` has no such leaf: its second scale IS the first,
so an attached curve is drawn right without one. That is read only from the two leaf forms the
specimens show for it; any other form is unread, and the curve is reported.

**The sides.** Origin's X "reverse" switch (layer record byte 45, F-340) also moves the first Y
axis to the RIGHT and the second to the left; a hand-typed ``from > to`` does not (specimens).

Pure library: bytes in, values out.
"""

from __future__ import annotations

from typing import Any

from quantized.io.origin_project.opju_layer_record import authenticated_record
from quantized.io.origin_project.opju_right_axis_range import (
    cart_objects,
    parse_cart,
    right_axis_range,
)
from quantized.io.origin_project.opju_second_axis_fields import halves, refusal, same_scale
from quantized.io.origin_project.opju_values import read_value

__all__ = ["second_axis_fields", "split_second_axis"]

# the right-axis leaf of a layer whose second scale is the first one (no IndividualRescale)
_LINKED = (bytes.fromhex("0d04078c"), bytes.fromhex("0d041d8001"))
_X_REVERSE_OFF, _REVERSE_BIT = 45, 0x08
_TYPES = {0: False, 1: True}  # Scale2/Type -> log10


def _scale(leaf: bytes) -> bool | None:
    """Whether the second scale of a right-axis leaf that holds its range is log10; ``None`` for a
    scale type that is neither linear nor log10."""
    at = 3 + leaf[2] + 1  # past the flags and one 00, as right_axis_range reads them
    for _ in range(3):
        got = read_value(leaf, at)
        if got is None:
            return None
        at = got[1]
    return _TYPES.get(leaf[at]) if at < len(leaf) else None


def second_axis_fields(
    b: bytes, anchor: int, end: int, curves: list[dict[str, Any]]
) -> dict[str, Any]:
    """The figure fields of a layer (``b[anchor:end]``) with a curve attached to its second Y axis:

    - ``second_y``: ``{"from", "to", "step", "log"}`` of the second scale, plus
      ``"left": True`` when Origin draws it on the LEFT;
    - nothing when the second scale is the first one (the curves are right on it);
    - ``second_y_unread``: ``True`` when the scale cannot be read, so the attached curves are
      drawn on the first scale and the figure must say so.

    ``{}`` when no curve is attached."""
    if not any(c.get("secondY") for c in curves):
        return {}
    unread = {"second_y_unread": True}
    objs = cart_objects(b, anchor, end)
    cart = parse_cart(objs[0]) if len(objs) == 1 else None
    if cart is None:
        return unread
    leaf = cart[1][1][1][1]
    span = right_axis_range(objs[0])
    if span is None:
        return {} if leaf.startswith(_LINKED) else unread
    log = _scale(leaf)
    record = authenticated_record(b, anchor)
    if log is None or record is None or span["from"] == span["to"]:
        return unread
    left = bool(record[_X_REVERSE_OFF] & _REVERSE_BIT)
    return {"second_y": {**span, "log": log, **({"left": True} if left else {})}}


def split_second_axis(figures: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``figures`` with every layer that holds a ``second_y`` scale turned into what the app already
    draws: the layer and a second layer on the same frame, one per scale, so the double-Y paths
    (screen, export, page panels) draw each curve against its own scale with its own title.

    The layer that keeps the number is the one Origin draws on the LEFT. A layer whose curves are
    ALL attached just takes the second scale. Where the app would not draw every curve of the layer
    so (``opju_second_axis_fields.refusal``, and :func:`_page_drawn`), the layer stays one, on the
    first scale, and says so (``second_y_unread``)."""
    top: dict[str, int] = {}
    for fig in figures:
        top[fig["name"]] = max(top.get(fig["name"], 0), int(fig.get("layer") or 1))
    plan: list[tuple[dict[str, Any], list[dict[str, Any]] | None]] = []
    for fig in figures:
        scale = fig.pop("second_y", None)
        if scale is None or not any(c.get("secondY") for c in fig.get("curves") or []):
            plan.append((fig, None))  # no second scale, or its curves were left out since
        elif "stat_right_y" in fig:
            plan.append((fig, None))  # a box or violin layer reads its own right axis (F-965)
        elif same_scale(
            (fig["y_from"], fig["y_to"], fig["y_log"]), (scale["from"], scale["to"], scale["log"])
        ):
            plan.append((fig, None))  # the same scale twice: every curve is right where it is
        elif refusal(fig, scale):
            plan.append(({**fig, "second_y_unread": True}, None))
        else:
            plan.append((fig, halves(fig, scale)))
    out: list[dict[str, Any]] = []
    for fig, parts in plan:
        name = fig["name"]
        if parts is None:
            out.append(fig)
        elif len(parts) > 1 and not _page_drawn(name, plan):
            out.append({**fig, "second_y_unread": True})
        else:
            for i, half in enumerate(parts[1:], 1):
                half["layer"] = top[name] + i
            top[name] += len(parts) - 1
            out.extend(parts)
    return out


def _coincide(a: dict[str, Any], b: dict[str, Any]) -> bool:  # lib/originPanels.ts framesCoincide
    w = min(a["right"], b["right"]) - max(a["left"], b["left"])
    h = min(a["bottom"], b["bottom"]) - max(a["top"], b["top"])
    areas = [(f["right"] - f["left"]) * (f["bottom"] - f["top"]) for f in (a, b)]
    return w > 0 and h > 0 and all(area > 0 and w * h / area > 0.9 for area in areas)


def _page_drawn(name: str, plan: list[tuple[dict[str, Any], list[dict[str, Any]] | None]]) -> bool:
    """Whether the app draws every curve of page ``name`` once its layers are split. Two layers on a
    frame are a doubled Y axis. More than two are drawn only as the multi-axis page
    (``lib/originMultiYLayers.ts``): all layers on that frame, plain, linear, with numbers."""
    family = [
        layer
        for fig, parts in plan
        if fig["name"] == name
        for layer in (parts or [fig])
        if layer.get("curves") and layer.get("frame")
    ]
    crowded = any(sum(_coincide(a["frame"], b["frame"]) for b in family) > 2 for a in family)
    if not crowded:
        return True
    host = min(family, key=lambda f: int(f.get("layer") or 1))
    everyone = sum(1 for fig, parts in plan if fig["name"] == name for _ in (parts or [fig]))
    return (
        everyone == len(family)
        and len(family) <= 8
        and not host["x_log"]
        and not host["y_log"]
        and all(_own_axis(host, f) for f in family if f is not host)
    )


def _own_axis(host: dict[str, Any], f: dict[str, Any]) -> bool:
    return (
        _coincide(host["frame"], f["frame"])
        and not f["x_log"]
        and not f["y_log"]
        and f["y_to"] != f["y_from"]
        and same_scale((host["x_from"], host["x_to"], False), (f["x_from"], f["x_to"], False))
        and "y" not in (f.get("tick_labels_hidden") or ())
        and bool(f.get("axes_exchanged")) == bool(host.get("axes_exchanged"))
        and not any(f.get(k) for k in ("annotation_marks", "drawn_shapes", "row_range"))
        and not any(
            k == "errBand" or k.startswith(("yErr", "xErr")) or k in ("xRows", "rowFilter")
            for c in f["curves"]
            for k, v in c.items()
            if v
        )
    )
