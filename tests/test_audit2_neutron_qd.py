"""Adversarial audit regressions: neutron, magnetometry and SIMS parsers."""

from __future__ import annotations

from pathlib import Path

from quantized.io.registry import import_auto


def _write(tmp_path: Path, name: str, text: str) -> Path:
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def test_qd_quoted_comment_keeps_columns_in_place(tmp_path: Path) -> None:
    text = (
        "[Header]\nBYAPP,x\n[Data]\n"
        "Comment,Temperature (K),Magnetic Field (Oe),Moment (emu)\n"
        ',300,0,1\n"a, b",300,100,2\n'
    )
    ds = import_auto(_write(tmp_path, "q.dat", text))
    assert ds.time.tolist() == [0.0, 100.0]
    assert ds.values[:, 0].tolist() == [1.0, 2.0]
