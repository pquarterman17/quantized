"""An e2e spec writes its pictures to its own output folder, never to a fixed place in the checkout.

``table-beside-page.spec.ts`` wrote into ``../.claude/shots``, a folder that a fresh checkout
does not have: it passed or failed by whether another spec had created the folder first.
``test.info().outputPath(name)`` always exists, is per test, and is ignored by git.
"""

from __future__ import annotations

import re
from pathlib import Path

E2E = Path(__file__).parent.parent / "frontend" / "e2e"
_FIXED = re.compile(
    r"""\.claude/shots"""
    r"""|(?:screenshot\(\{\s*path:\s*|writeFileSync\()(?:process\.env\.\w+\s*\?\?\s*)?["'`](?!\$\{)"""
)


def test_no_spec_writes_to_a_fixed_path_in_the_checkout() -> None:
    specs = sorted(E2E.rglob("*.ts"))
    assert specs, f"no e2e specs under {E2E}"
    found = [
        f"{p.name}:{n}"
        for p in specs
        for n, line in enumerate(p.read_text("utf-8").splitlines(), 1)
        if _FIXED.search(line)
    ]
    assert not found, "use test.info().outputPath(name): " + ", ".join(found)


def test_the_pattern_sees_the_shapes_it_exists_for() -> None:
    for bad in (
        'writeFileSync("../.claude/shots/a.png", png);',
        'await page.screenshot({ path: "a.png" });',
        'await page.screenshot({ path: process.env.QZ_SHOT ?? "a.png" });',
    ):
        assert _FIXED.search(bad), bad
    for good in (
        'await page.screenshot({ path: test.info().outputPath("a.png") });',
        "if (shots) await page.screenshot({ path: `${shots}/a.png` });",
        "writeFileSync(path.join(shots, `a.png`), bytes);",
    ):
        assert not _FIXED.search(good), good
