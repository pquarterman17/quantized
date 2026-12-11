"""The Q-Q export's opt-in colours and dashes (``QQOptions.point_color`` ... ``band_dash``).

The default request draws the plot as it always was (muted line, solid; dotted band); a look
changes only what it names.
"""

from __future__ import annotations

import copy
import re
import xml.etree.ElementTree as ET
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_qq import qq_linestyle
from test_stat_qq import FIX

client = TestClient(app)
NS = "{http://www.w3.org/2000/svg}"


def _request(**looks: Any) -> dict[str, Any]:
    case = next(c for c in sorted(FIX) if "lower" in FIX[c]["geometry"])
    req = copy.deepcopy(FIX[case]["export_request"])
    req["dist3"].update(looks)
    return req


def _svg(req: dict[str, Any]) -> ET.Element:
    r = client.post("/api/export/statplot-figure", json=req)
    assert r.status_code == 200, r.text
    return ET.fromstring(r.text)


def _style(root: ET.Element, gid: str) -> dict[str, str]:
    for g in root.iter(NS + "g"):
        if g.get("id") == gid:
            for el in g.iter(NS + "path"):
                style = el.get("style") or ""
                pairs = (p.split(":", 1) for p in style.split(";") if ":" in p)
                return {k.strip(): v.strip() for k, v in pairs}
    raise AssertionError(f"no element with gid {gid}")


def test_a_request_without_looks_draws_the_plot_as_before() -> None:
    root = _svg(_request())
    line, band = _style(root, "qq-line"), _style(root, "qq-band-lower")
    assert "stroke-dasharray" not in line
    assert "stroke-dasharray" in band  # the dotted band
    assert line["stroke"] == band["stroke"]  # the one muted ink


def test_the_colours_reach_the_points_the_line_and_both_band_edges() -> None:
    root = _svg(_request(point_color="#dc1e1e", line_color="#1ea03c", band_color="#1e3cdc"))
    assert _style(root, "qq-line")["stroke"] == "#1ea03c"
    assert _style(root, "qq-band-lower")["stroke"] == "#1e3cdc"
    assert _style(root, "qq-band-upper")["stroke"] == "#1e3cdc"
    assert re.search(r"#dc1e1e", ET.tostring(root, encoding="unicode"), re.I)


def test_the_dashes_reach_the_line_and_the_band() -> None:
    root = _svg(_request(line_dash="dashed", band_dash="solid"))
    assert "stroke-dasharray" in _style(root, "qq-line")
    assert "stroke-dasharray" not in _style(root, "qq-band-lower")
    other = _svg(_request(line_dash="shortdashdot"))
    assert (
        _style(other, "qq-line")["stroke-dasharray"] != _style(root, "qq-line")["stroke-dasharray"]
    )


@pytest.mark.parametrize(
    "look",
    [{"point_color": "red"}, {"line_color": "#12345"}, {"line_dash": "custom"}, {"band_dash": "x"}],
)
def test_a_malformed_look_is_refused(look: dict[str, str]) -> None:
    r = client.post("/api/export/statplot-figure", json=_request(**look))
    assert r.status_code == 422


def test_qq_linestyle_keeps_matplotlibs_legacy_patterns() -> None:
    assert qq_linestyle(None, 1.0, ":") == ":"
    assert qq_linestyle("dashed", 1.0, "-") == "--"
    assert qq_linestyle("solid", 1.0, ":") == "-"
    assert isinstance(qq_linestyle("shortdash", 1.5, "-"), tuple)
