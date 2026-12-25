r"""A reflectivity model without one of its parts, written out as a model of the same kind.

Pure calc layer, the first half of "do I need this?" (``calc.refl_layercheck``). A request's
``parameters``, ``graded`` layers and ``repeats`` go in; the same three come out with the part
gone and everything that named it either renumbered or refused in ONE sentence
(:class:`Refused`): nothing is guessed, a check that cannot be asked plainly is not asked.

Parts, "the model without X":

* a LAYER (:func:`without_layer`): its parameters go (and its cells in other data sets, its
  graded knots, its dead layers), the layers below it renumber, and the neighbours meet.
  Rule: the interface that survives is the LOWER layer's own, ``L{i+1}.roughness`` (the engine's
  roughness of a layer is the interface above it), so the removed layer's own roughness goes with
  it. Its thickness is not lost: it is given to the upper neighbour in one start and to the lower
  one in another (:attr:`Reduced.starts`), because the fit of the smaller model can only reach the
  right fringe from a start near it. Inside a repeat block the layer goes from every period (the
  block shrinks, or disappears when it was its only layer); a second stack that mirrors the first
  (every ``B.L{i}`` field tied to ``L{i}``, as ``calc.refl_domain`` writes it) loses it too.
* DEAD LAYERS of a magnetic layer (:func:`without_dead_layers`).
* the GRADIENT of a graded layer (:func:`without_gradient`): one SLD instead of the knots.
* the SECOND DOMAIN (:func:`without_domain`): every ``B.`` and ``mix.`` value.
* a data set's OWN value (:func:`without_own_value`): ``S2.L1.msld`` follows the shared ``L1.msld``.
* a value held at 0 (:func:`with_zero`): a layer's magnetic SLD, absorption, roughness.
"""

from __future__ import annotations

import copy
import re
from dataclasses import dataclass, field
from typing import Any

from quantized.calc.refl_fit import check_model
from quantized.calc.refl_model import ReflParams

__all__ = ["Reduced", "Refused", "with_zero", "without_dead_layers", "without_domain",
           "without_gradient", "without_layer", "without_own_value"]

_LAYER = re.compile(r"^((?:S[0-9]+\.)?)((?:B\.)?)L(0|[1-9][0-9]*)\.(.+)$", re.ASCII)
_BLOCK = re.compile(r"^((?:B\.)?)repeat([1-9][0-9]*)\.(.+)$", re.ASCII)
_NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_.]*")


class Refused(ValueError):
    """The part cannot be asked about; the message is one sentence for the user."""


@dataclass
class Reduced:
    """The model without a part. ``starts`` are start values for the SAME parameters
    (``label``, parameter list); the first is the one to use when there is no other reason."""

    parameters: list[dict[str, Any]]
    graded: list[dict[str, Any]] | None
    repeats: list[dict[str, Any]] | None
    what: str
    notes: list[str] = field(default_factory=list)
    starts: list[tuple[str, list[dict[str, Any]]]] = field(default_factory=list)
    #: Names (in the FULL model) that went, and how many free values that took with them.
    removed: list[str] = field(default_factory=list)
    n_free_removed: int = 0
    #: The full model's names of the removed part's own limits, for the prior-width question.
    removed_free: list[str] = field(default_factory=list)
    #: New name -> the full model's name, where they differ (a layer below the removed one).
    name_map: dict[str, str] = field(default_factory=dict)
    #: Values of the FULL model's removed values at which it IS the smaller model (a thickness
    #: of 0, no dead layer, a held 0): a number, or ``("copy", name)`` for the value of that
    #: name in the smaller fit. The fuller model is refitted from there as well, so it can never
    #: end worse than the smaller one only for want of a start.
    neutral: dict[str, Any] = field(default_factory=dict)


def _free(p: dict[str, Any]) -> bool:
    return bool(p.get("vary")) and not p.get("tie") and not p.get("expr")


def _names_in(text: str) -> list[str]:
    return _NAME.findall(text)


def _layers(parameters: list[dict[str, Any]], second: bool = False) -> int:
    top = -1
    for p in parameters:
        m = _LAYER.match(str(p["name"]))
        if m and bool(m.group(2)) == second:
            top = max(top, int(m.group(3)))
    return top + 1


def _rename(parameters: list[dict[str, Any]], mapping: Any) -> list[dict[str, Any]]:
    """Every name, tie target and name inside an expression through ``mapping(name)``."""
    out = []
    for p in parameters:
        q = dict(p)
        q["name"] = mapping(str(p["name"]))
        if p.get("tie"):
            q["tie"] = mapping(str(p["tie"]))
        if p.get("expr"):
            q["expr"] = _NAME.sub(lambda m: mapping(m.group(0)), str(p["expr"]))
        out.append(q)
    return out


def _check(red: Reduced, channels: list[dict[str, Any]]) -> Reduced:

    try:
        check_model(red.parameters, channels, red.graded, red.repeats)
    except ValueError as exc:
        raise Refused(f"the model without {red.what} is not a model the fit accepts: {exc}"
                      ) from exc
    return red


def _reduced(parameters: list[dict[str, Any]], graded: Any, repeats: Any, what: str
             ) -> Reduced:
    return Reduced(copy.deepcopy(parameters), copy.deepcopy(graded) if graded else None,
                   copy.deepcopy(repeats) if repeats else None, what)


def _tied_to_removed(parameters: list[dict[str, Any]], gone: set[str], what: str) -> None:
    for p in parameters:
        n = str(p["name"])
        if n in gone:
            continue
        if p.get("tie") and str(p["tie"]) in gone:
            raise Refused(f"{n} is tied to {p['tie']}, which goes with {what}: untie it or tie it "
                          "to something else first")
        if p.get("expr"):
            hit = [t for t in _names_in(str(p["expr"])) if t in gone]
            if hit:
                raise Refused(f"{n} is computed from {hit[0]}, which goes with {what}: change "
                              "its expression first")


def without_layer(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                  graded: list[dict[str, Any]] | None, repeats: list[dict[str, Any]] | None,
                  layer: int) -> Reduced:
    """The model without film layer ``layer`` (see the module doc for the rules)."""
    what = f"layer {layer}"
    n = _layers(parameters)
    if not 1 <= layer <= n - 2:
        raise Refused(f"layer {layer} is not a film layer: the layers are 0 (incident medium) to "
                      f"{n - 1} (substrate), and only 1 to {n - 2} can be removed")
    names = {str(p["name"]) for p in parameters}
    second = _layers(parameters, second=True) > 0
    mirror = False
    if second:
        own = [p for p in parameters if (m := _LAYER.match(str(p["name"]))) and m.group(2)
               and not m.group(1) and int(m.group(3)) == layer]
        # The same film twice, judged on its structure: a second domain's magnetic SLD and
        # angle may be its own.
        mirror = _layers(parameters, second=True) == n and all(
            p.get("tie") == str(p["name"])[2:] for p in own
            if str(p["name"]).rsplit(".", 1)[1] not in ("msld", "mangle")
        ) and any(p.get("tie") == f"L{layer}.thickness" for p in own)
    red = _reduced(parameters, graded, repeats, what)

    def hits(name: str) -> bool:
        m = _LAYER.match(name)
        return bool(m) and int(m.group(3)) == layer and (not m.group(2) or mirror)  # type: ignore[union-attr]

    gone = {nm for nm in names if hits(nm)}
    specs = {str(p["name"]): p for p in parameters}
    thick = specs.get(f"L{layer}.thickness")
    rp = ReflParams(parameters)
    d_lost = float(rp.values[rp.index[f"L{layer}.thickness"]]) if thick is not None else 0.0
    # repeat blocks: which block shrinks, which vanishes (their parameters follow)
    blocks_a = [s for s in (red.repeats or []) if s.get("stack") in (None, "", "A")]
    blocks_b = [s for s in (red.repeats or []) if s.get("stack") == "B"]
    dropped_blocks: dict[str, set[int]] = {"": set(), "B.": set()}
    for tag, blocks, applies in (("", blocks_a, True), ("B.", blocks_b, mirror)):
        if not applies:
            continue
        for k, b in enumerate(blocks):
            if int(b["first"]) <= layer <= int(b["last"]):
                if int(b["first"]) == int(b["last"]):
                    dropped_blocks[tag].add(k)
                    gone |= {nm for nm in names if (m := _BLOCK.match(nm)) and m.group(1) == tag
                             and int(m.group(2)) == k + 1}
                red.notes.append(f"layer {layer} is inside repeat block {k + 1}: it goes from "
                                 f"every one of the {b['count']} periods")
    _tied_to_removed(parameters, gone, what)
    for p in parameters:
        if str(p["name"]) in gone and _free(p):
            red.removed_free.append(str(p["name"]))
    red.removed = sorted(gone)
    red.n_free_removed = len(red.removed_free)

    def layer_map(name: str) -> str:
        m = _LAYER.match(name)
        if m and int(m.group(3)) > layer and (not m.group(2) or mirror):
            return f"{m.group(1)}{m.group(2)}L{int(m.group(3)) - 1}.{m.group(4)}"
        b = _BLOCK.match(name)
        if b and (not b.group(1) or mirror):
            k = int(b.group(2)) - 1
            shift = sum(1 for j in dropped_blocks[b.group(1)] if j < k)
            return f"{b.group(1)}repeat{k + 1 - shift}.{b.group(3)}"
        return name

    kept = [str(p["name"]) for p in red.parameters if str(p["name"]) not in gone]
    red.name_map = {layer_map(k): k for k in kept if layer_map(k) != k}
    # a layer of no thickness and no roughness above it is no layer: the interface that stays is
    # the lower layer's own (the rule above)
    red.neutral = {n_: 0.0 for n_ in gone if (m_ := _LAYER.match(n_)) is not None
                   and m_.group(4) in ("thickness", "roughness") and not m_.group(2)}
    red.parameters = _rename([p for p in red.parameters if str(p["name"]) not in gone],
                             layer_map)
    # the thickness goes to a neighbour in one start each
    base = red.parameters
    cand = []
    for label, j in (("upper neighbour", layer - 1), ("lower neighbour", layer + 1)):
        if not 1 <= j <= n - 2:
            continue
        name = f"L{j if j < layer else j - 1}.thickness"
        spec = next((p for p in base if p["name"] == name), None)
        if spec is None or spec.get("tie") or spec.get("expr"):
            continue
        q = copy.deepcopy(base)
        s = next(p for p in q if p["name"] == name)
        s["value"] = float(s["value"]) + d_lost
        if s.get("max") is not None:
            s["max"] = float(s["max"]) + d_lost
        cand.append((f"its {d_lost:g} Å given to the {label}", q))
    red.starts = cand or [("start from the present values", base)]
    red.parameters = red.starts[0][1]
    if red.graded:
        out = []
        for g in red.graded:
            if int(g["layer"]) == layer:
                continue
            g = dict(g)
            g["layer"] = int(g["layer"]) - (1 if int(g["layer"]) > layer else 0)
            out.append(g)
        red.graded = out or None
    if red.repeats:
        keep = []
        counters = {"": 0, "B.": 0}
        for s in red.repeats:
            tag = "B." if s.get("stack") == "B" else ""
            k = counters[tag]
            counters[tag] += 1
            if tag == "B." and not mirror:
                keep.append(s)
                continue
            if k in dropped_blocks[tag]:
                continue
            s = dict(s)
            f, la = int(s["first"]), int(s["last"])
            if f > layer:
                f -= 1
            if la >= layer:
                la -= 1
            s["first"], s["last"] = f, la
            keep.append(s)
        red.repeats = keep or None
    red.notes.append(f"the interface that stays is the lower layer's own roughness; the roughness "
                     f"above layer {layer} goes with it")
    return _check(red, channels)


def without_dead_layers(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                        graded: Any, repeats: Any, layer: int) -> Reduced:
    """The model without the dead layers (``L{i}.dead_above`` / ``dead_below``) of a layer."""
    what = f"the dead layers of layer {layer}"
    red = _reduced(parameters, graded, repeats, what)
    gone = {str(p["name"]) for p in red.parameters
            if (m := _LAYER.match(str(p["name"]))) and int(m.group(3)) == layer
            and m.group(4) in ("dead_above", "dead_below")}
    if not gone:
        raise Refused(f"layer {layer} has no dead layers to take out")
    _tied_to_removed(parameters, gone, what)
    red.removed_free = [str(p["name"]) for p in red.parameters if str(p["name"]) in gone
                        and _free(p)]
    red.removed, red.n_free_removed = sorted(gone), len(red.removed_free)
    red.neutral = dict.fromkeys(gone, 0.0)
    red.parameters = [p for p in red.parameters if str(p["name"]) not in gone]
    red.starts = [("start from the present values", red.parameters)]
    return _check(red, channels)


def without_gradient(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                     graded: list[dict[str, Any]] | None, repeats: Any, layer: int) -> Reduced:
    """The graded layer ``layer`` as one uniform layer (the mean of its knots)."""
    what = f"the gradient of layer {layer}"
    if not any(int(g["layer"]) == layer for g in graded or ()):
        raise Refused(f"layer {layer} is not a graded layer")
    red = _reduced(parameters, graded, repeats, what)
    knots = [p for p in red.parameters if (m := _LAYER.match(str(p["name"]))) and not m.group(1)
             and not m.group(2) and int(m.group(3)) == layer and m.group(4).startswith("knot")]
    sld = [p for p in knots if str(p["name"]).endswith(".sld")]
    isld = [p for p in knots if str(p["name"]).endswith(".isld")]
    gone = {str(p["name"]) for p in knots}
    _tied_to_removed(parameters, gone, what)
    lo = [float(p["min"]) for p in sld if p.get("min") is not None]
    hi = [float(p["max"]) for p in sld if p.get("max") is not None]
    mean = sum(float(p["value"]) for p in sld) / len(sld)
    any_free = any(_free(p) for p in sld)
    new = {"name": f"L{layer}.sld", "value": mean, "vary": any_free,
           "min": min(lo) if lo else None, "max": max(hi) if hi else None}
    out = [p for p in red.parameters if str(p["name"]) not in gone]
    out.append(new)
    if isld:
        out.append({"name": f"L{layer}.isld", "vary": any(_free(p) for p in isld),
                    "value": sum(float(p["value"]) for p in isld) / len(isld),
                    "min": min((float(p["min"]) for p in isld if p.get("min") is not None),
                               default=None),
                    "max": max((float(p["max"]) for p in isld if p.get("max") is not None),
                               default=None)})
    red.removed = sorted(gone)
    red.removed_free = [str(p["name"]) for p in knots if _free(p)]
    red.n_free_removed = len(red.removed_free) - sum(1 for q in out if q is new and any_free)
    red.parameters = out
    red.graded = [g for g in red.graded or () if int(g["layer"]) != layer] or None
    red.starts = [("one SLD, the mean of the knots", red.parameters)]
    return _check(red, channels)


def without_domain(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                   graded: Any, repeats: Any) -> Reduced:
    """The model with no second domain: every ``B.`` and ``mix.`` value and the blocks of the
    second stack go."""
    what = "the second domain"
    red = _reduced(parameters, graded, repeats, what)
    gone = {str(p["name"]) for p in red.parameters
            if re.match(r"^(?:S[0-9]+\.)?(?:B\.|mix\.)", str(p["name"]), re.ASCII)
            or str(p["name"]).startswith(("B.", "mix."))}
    if not gone:
        raise Refused("the model has no second domain")
    _tied_to_removed(parameters, gone, what)
    red.removed_free = [str(p["name"]) for p in red.parameters if str(p["name"]) in gone
                        and _free(p)]
    red.removed, red.n_free_removed = sorted(gone), len(red.removed_free)
    red.parameters = [p for p in red.parameters if str(p["name"]) not in gone]
    red.repeats = [s for s in red.repeats or () if s.get("stack") != "B"] or None
    red.starts = [("start from the present values", red.parameters)]
    return _check(red, channels)


def without_own_value(parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                      graded: Any, repeats: Any, name: str) -> Reduced:
    """A data set's own cell (``S2.L1.msld``) removed: the data set follows the shared value."""
    what = f"{name} (its own value)"
    if not re.match(r"^S[0-9]+\.", name):
        raise Refused(f"{name} is not a data set's own value (S2.L1.msld, ...)")
    red = _reduced(parameters, graded, repeats, what)
    gone = {name}
    if name not in {str(p["name"]) for p in red.parameters}:
        raise Refused(f"the model has no value {name}")
    _tied_to_removed(parameters, gone, what)
    red.removed_free = [name for p in red.parameters if p["name"] == name and _free(p)]
    red.removed, red.n_free_removed = [name], len(red.removed_free)
    red.neutral = {name: ("copy", re.sub(r"^S[0-9]+\.", "", name))}
    red.parameters = [p for p in red.parameters if p["name"] != name]
    red.starts = [("start from the present values", red.parameters)]
    return _check(red, channels)


def with_zero(parameters: list[dict[str, Any]], channels: list[dict[str, Any]], graded: Any,
              repeats: Any, name: str) -> Reduced:
    """The model with ``name`` held at 0 and not fitted (a magnetic SLD, an absorption, a
    roughness): "is this layer magnetic / absorbing / rough at all?"."""
    what = f"{name} (held at 0)"
    red = _reduced(parameters, graded, repeats, what)
    spec = next((p for p in red.parameters if p["name"] == name), None)
    if spec is None:
        raise Refused(f"the model has no value {name}")
    if spec.get("tie") or spec.get("expr"):
        raise Refused(f"{name} is tied or computed: ask about the value it follows")
    red.removed_free = [name] if _free(spec) else []
    red.removed, red.n_free_removed = [name], len(red.removed_free)
    red.neutral = {name: 0.0}
    spec.update(value=0.0, vary=False)
    if spec.get("min") is not None and float(spec["min"]) > 0:
        spec["min"] = 0.0
    red.starts = [("start from the present values", red.parameters)]
    return _check(red, channels)
