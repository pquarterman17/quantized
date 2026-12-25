"""``GET /api/about``: what this server is, for the About dialog."""

from __future__ import annotations

import platform
from pathlib import Path

from fastapi import APIRouter
from pydantic import BaseModel

from quantized import __version__
from quantized.build_info import checkout_root, head_commit, read_stamp, stale_reason

router = APIRouter(prefix="/api", tags=["about"])

_WEB_DIR = Path(__file__).parent.parent / "web"


class AboutResponse(BaseModel):
    version: str
    commit: str | None  # the checkout's HEAD; None for an installed package
    python: str
    platform: str
    license: str
    built: str | None  # when the served bundle was built
    stale: str | None  # why it is out of date, from a source checkout


@router.get("/about", response_model=AboutResponse)
def about_route() -> AboutResponse:
    root = checkout_root()
    stamp = read_stamp(_WEB_DIR) or {}
    return AboutResponse(
        version=__version__,
        commit=head_commit(root) if root else None,
        python=platform.python_version(),
        platform=f"{platform.system()} {platform.release()} ({platform.machine()})",
        license="Apache-2.0",
        built=stamp.get("built"),
        stale=stale_reason(_WEB_DIR, root),
    )
