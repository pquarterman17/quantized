"""Does an XRDML 1-D scan measure X-ray REFLECTIVITY rather than powder XRD?

The file says so itself, in two places, and a scan counts as reflectivity
only when the angular range agrees:

* the 2theta range stays at small angles (``max <= 15`` deg): the specular
  reflectivity curve lives below the first Bragg reflections of a film; and
* the file names the measurement -- ``scanAxis`` is a COUPLED 2Theta/Omega
  scan (a powder scan is ``Gonio``), or a comment / measurement-program entry
  says ``XRR`` / ``reflectivity`` / ``reflectometry``.

Fail closed: a wide-angle scan, or a small-angle one with neither hint, stays
powder XRD. No file or sample name is consulted. Pure layer.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

__all__ = ["REFLECTIVITY_MAX_2THETA", "is_reflectivity_scan"]

#: Largest 2theta (deg) a reflectivity scan reaches before it is a wide scan.
REFLECTIVITY_MAX_2THETA = 15.0

_KEYWORD = re.compile(r"\b(xrr|reflectivity|reflectometry)\b", re.IGNORECASE)
_COUPLED = {"2theta-omega", "omega-2theta", "2theta/omega", "omega/2theta"}


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def is_reflectivity_scan(root: ET.Element, two_theta_max: float) -> bool:
    """Whether the file's own fields mark its 1-D scan as reflectivity."""
    if not two_theta_max <= REFLECTIVITY_MAX_2THETA:
        return False
    for e in root.iter():
        tag = _local(e.tag)
        if tag == "scan" and (e.get("scanAxis") or "").strip().lower() in _COUPLED:
            return True
        if tag == "entry" and e.text and _KEYWORD.search(e.text):
            return True
    return False
