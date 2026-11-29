"""The desktop installer bundles the analysis extras (plan item 49).

Static guards (the frozen build itself is exercised by the release smoke,
``tools/bundle/smoke_extras.py``) plus the desktop-versus-pip refusal wording.
"""

from __future__ import annotations

import re
import sys
import tomllib
from pathlib import Path

import pytest

from quantized.extras_hint import install_hint, is_desktop_build

ROOT = Path(__file__).resolve().parents[1]
ANALYSIS_EXTRAS = ("stats", "wavelets", "bumps", "office")
LEFT_OUT = ("desktop", "origin-com")


def _sync_lines(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    return [ln.strip() for ln in text.splitlines() if re.match(r"\s*uv sync\b.*--group bundle", ln)]


def test_every_analysis_extra_exists_in_pyproject() -> None:
    data = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    extras = data["project"]["optional-dependencies"]
    assert set(ANALYSIS_EXTRAS) <= set(extras)
    assert set(LEFT_OUT) <= set(extras)


def test_every_workflow_that_builds_the_sidecar_syncs_the_extras() -> None:
    """Grep every workflow (toolchain rule): all `--group bundle` syncs agree."""
    found: dict[str, list[str]] = {}
    for wf in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
        lines = _sync_lines(wf)
        if lines:
            found[wf.name] = lines
    assert "release.yml" in found, "no workflow builds the sidecar"
    for name, lines in found.items():
        for line in lines:
            extras = set(re.findall(r"--extra\s+(\S+)", line))
            assert extras == set(ANALYSIS_EXTRAS), f"{name}: {line!r} syncs {sorted(extras)}"


def test_spec_collects_every_extra() -> None:
    spec = (ROOT / "tools" / "bundle" / "qz-server.spec").read_text(encoding="utf-8")
    for pkg in ("statsmodels", "lifelines", "pywt", "bumps", "docx", "pptx"):
        assert f'"{pkg}"' in spec, f"qz-server.spec does not collect {pkg}"
    assert "statsmodels.tsa.arima.model" in spec
    assert "collect_data_files(pkg)" in spec


def test_release_smokes_the_extras_on_both_platforms() -> None:
    text = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert text.count("tools/bundle/smoke_extras.py") == 2  # Windows + Unix steps


def test_smoke_script_names_one_check_per_extra() -> None:
    src = (ROOT / "tools" / "bundle" / "smoke_extras.py").read_text(encoding="utf-8")
    for route in (
        "/api/stats/glm-logistic",
        "/api/stats/kaplan-meier",
        "/api/timeseries/arima",
        "/api/transform/sigop",
        "/api/fitting/bumps",
        "/api/report/export",
    ):
        assert route in src


def test_pip_wording_outside_the_desktop_build() -> None:
    assert not is_desktop_build()
    assert install_hint("stats") == "Install with: pip install quantized-lab[stats]"
    assert install_hint("bumps", uv_sync=True).endswith("(or: uv sync --extra bumps)")


def test_desktop_wording_has_no_pip_command(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    assert is_desktop_build()
    for extra in ANALYSIS_EXTRAS:
        for uv_sync in (False, True):
            text = install_hint(extra, uv_sync=uv_sync)
            assert "pip" not in text and "uv " not in text
            assert "desktop app" in text


def test_frozen_refusals_name_no_pip_command(monkeypatch: pytest.MonkeyPatch) -> None:
    """What a desktop user is shown, built when the refusal fires, is pip-free."""
    from fastapi.testclient import TestClient

    from quantized.app import app
    from quantized.calc import stats_glm, stats_survival

    monkeypatch.setattr(sys, "frozen", True, raising=False)
    for pkg in ("statsmodels", "lifelines"):
        monkeypatch.setitem(sys.modules, pkg, None)
    for check in (stats_glm._check_statsmodels, stats_survival._check_lifelines):
        with pytest.raises(RuntimeError) as exc:
            check()
        assert "pip" not in str(exc.value) and "desktop app" in str(exc.value)
    client = TestClient(app)
    body = {"y": [float(i % 7) for i in range(40)], "p": 1, "d": 0, "q": 0}
    resp = client.post("/api/timeseries/arima", json=body)
    assert resp.status_code == 501
    assert "pip" not in resp.json()["detail"] and "desktop app" in resp.json()["detail"]
