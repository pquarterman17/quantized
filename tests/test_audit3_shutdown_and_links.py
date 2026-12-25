"""An external link loads no data, and a prefixed path holds no dot segments."""

from __future__ import annotations

from pathlib import Path

import openpyxl
import pytest
from openpyxl.packaging.relationship import Relationship
from openpyxl.workbook.external_link.external import ExternalBook, ExternalLink

from quantized import data_roots
from quantized.io import excel


def test_a_workbook_external_link_is_not_loaded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    book = openpyxl.Workbook()
    book.active.append([1.0, 2.0])
    link = ExternalLink(externalBook=ExternalBook(id="rId1"))
    link.file_link = Relationship(
        type="externalLinkPath", Target="other.xlsx", TargetMode="External", Id="rId1"
    )
    book._external_links.append(link)
    path = tmp_path / "linked.xlsx"
    book.save(path)
    assert openpyxl.load_workbook(path, read_only=True)._external_links  # the file has one
    monkeypatch.setattr(
        "openpyxl.reader.workbook.read_external_link",
        lambda *a: pytest.fail("the link data was read"),
    )
    assert excel.read_sheet(path)[1] == [[1.0, 2.0]]


@pytest.mark.parametrize("tail", [r"sub\..\a.dat", r".\a.dat"])
def test_a_prefixed_path_with_dot_segments_is_refused_under_its_own_root(
    tail: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Windows does not normalise a prefixed path, so the containment test
    (which does) says nothing about where it leads."""
    root = "\\\\?\\C:\\data"
    monkeypatch.setattr(data_roots, "_WINDOWS", True)
    monkeypatch.setattr(data_roots, "_configured_roots", lambda: [root])
    monkeypatch.setattr(data_roots, "allowed_data_roots", lambda: ())
    assert not data_roots.is_refused_network_path(root + "\\a.dat")
    assert data_roots.is_refused_network_path(root + "\\" + tail)
