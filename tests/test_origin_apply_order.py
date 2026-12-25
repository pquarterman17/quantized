"""Opening Origin graph A and then graph B shows B exactly as opening B alone does (F-1613).

Every fifth project of the local corpus is imported as the app does and handed to
``frontend/src/store/originApplyOrder.test.ts``, which opens random pairs of its graphs through the
real store and compares every view field and the export request. ``QZ_ORIGIN_ORDER_EVERY=1`` takes
the whole corpus.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

from origin_corpus import origin_corpus_dir
from test_origin_app_open_corpus import _FRONTEND, write_dumps


@pytest.mark.realdata
def test_a_graph_opened_after_another_is_the_graph_opened_alone(tmp_path: Path) -> None:
    npx = shutil.which("npx")
    if not Path(origin_corpus_dir()).is_dir() or not npx:
        pytest.skip("needs the Origin corpus and node")
    every = int(os.environ.get("QZ_ORIGIN_ORDER_EVERY", "5"))
    assert write_dumps(tmp_path, several_graphs=True, every=every) > 0
    run = subprocess.run(
        [npx, "vitest", "run", "src/store/originApplyOrder.test.ts"],
        cwd=_FRONTEND,
        env={**os.environ, "QZ_ORIGIN_ORDER": str(tmp_path)},
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert run.returncode == 0, run.stdout[-6000:] + run.stderr[-3000:]
    # a skipped vitest run also exits 0: the counts file says the pairs really ran
    counts = json.loads((tmp_path / "order-counts.txt").read_text(encoding="utf-8"))
    assert counts["pairs"] > 0 and counts["faults"] == 0, counts
