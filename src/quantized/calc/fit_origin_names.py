"""Which registry model an Origin fit function name is, and why not when it is not.

Pure calc layer. An imported ``.opju`` fit names its function in Origin's own words
(``Line``, ``Gauss``, ``BesselK0withoffset``, ``Sech2_Book1 (User)``). This turns that
name plus the fit's parameter names into a registry model, or into a refusal that
names the function.

Two keys must agree before a name is trusted:

* the NAME: an exact registry name, else a case-insensitive match that picks exactly
  one registry name (Origin's lower-case ``line`` and its capitalised ``Line`` are the
  same function). No Origin alias outside the registry's own names was proven in the
  corpus, so none is invented;
* the PARAMETERS: the fit's parameter names, in the order the file stores them, must be
  exactly Origin's order for that model (``fit_origin_param_order``). A name whose
  parameters differ is a different function that happens to share a name (a user
  function, or an Origin function the registry defines another way), so it is refused
  rather than guessed.

The values the file stores are in Origin's order; :func:`registry_start` hands them back
in the registry's order, which is what a saved fit, ``p0`` and the Curve Fit table use.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import NamedTuple

from .fit_models import FIT_MODELS
from .fit_origin_param_order import ORIGIN_PARAM_ORDER, registry_values_from_origin

__all__ = ["OriginFitFunction", "map_origin_function", "registry_start"]


class OriginFitFunction(NamedTuple):
    """The outcome of mapping one Origin fit function: ``model`` (a registry name) or
    ``refusal`` (a sentence naming the function), never both."""

    model: str | None
    refusal: str | None


def _registry_name(function: str) -> str | None:
    if function in FIT_MODELS:
        return function
    folded = [name for name in FIT_MODELS if name.lower() == function.lower()]
    return folded[0] if len(folded) == 1 else None


def map_origin_function(function: str, param_names: Sequence[str]) -> OriginFitFunction:
    """The registry model for Origin's ``function`` fitted with ``param_names``."""
    model = _registry_name(function)
    if model is None:
        return OriginFitFunction(
            None, f"Origin fit function '{function}' is not in the fit library"
        )
    registry = [str(n) for n in FIT_MODELS[model]["paramNames"]]
    origin = list(ORIGIN_PARAM_ORDER.get(model, tuple(registry)))
    if list(param_names) != origin:
        return OriginFitFunction(
            None,
            f"Origin fit function '{function}' has parameters ({', '.join(param_names)}); "
            f"the library's {model} takes ({', '.join(origin)})",
        )
    return OriginFitFunction(model, None)


def registry_start(model: str, origin_values: Sequence[float]) -> list[float]:
    """``origin_values`` (Origin's parameter order) in ``model``'s registry order."""
    return registry_values_from_origin(model, origin_values)
