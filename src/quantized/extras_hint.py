"""Wording for "this optional package is missing" refusals.

The desktop installer freezes the server into a PyInstaller sidecar that
already carries every analysis extra (``stats``, ``wavelets``, ``bumps``,
``office``). A user of that app cannot run ``pip``, so a refusal there must not
tell them to. A pip / uv install of ``quantized-lab`` keeps the pip hint.

Pure: stdlib only, so ``calc/`` modules may import it.
"""

from __future__ import annotations

import sys

__all__ = ["install_hint", "is_desktop_build"]


def is_desktop_build() -> bool:
    """True inside the frozen desktop sidecar (PyInstaller sets ``sys.frozen``)."""
    return bool(getattr(sys, "frozen", False))


def install_hint(extra: str, *, uv_sync: bool = False) -> str:
    """The sentence that says how to get the missing analysis ``extra``.

    ``uv_sync`` adds the ``uv sync --extra`` form for the two bumps messages
    that always offered it.
    """
    if is_desktop_build():
        return (
            "this copy of Quantized was built without it. "
            "Reinstall or update the desktop app from the latest release."
        )
    hint = f"Install with: pip install quantized-lab[{extra}]"
    return f"{hint} (or: uv sync --extra {extra})" if uv_sync else hint
