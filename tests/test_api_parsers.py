"""Integration tests for the /api/parsers routes (TestClient)."""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.datastruct import DataStruct
from quantized.io.origin_project import import_manifest as originfigures_mod
from quantized.routes import _originimport
from quantized.routes import _plainimport as plainimport_mod
from quantized.routes import parsers as parsers_mod

client = TestClient(app)
# raise_server_exceptions=False (see tests/test_routes_malformed_dataset.py's
# same setup): an unhandled exception must come back as a real HTTP 500
# response to inspect, not be re-raised into the test itself.
no_raise_client = TestClient(app, raise_server_exceptions=False)
FIXTURE = Path(__file__).parent / "fixtures" / "qd_edp124.dat"


def test_import_qd_returns_datastruct() -> None:
    resp = client.post("/api/parsers/import", json={"path": str(FIXTURE)})
    assert resp.status_code == 200
    body = resp.json()
    assert body["labels"][0] == "Moment"  # + QD companions (io/qd_companions.py)
    assert body["units"][0] == "emu"
    assert len(body["time"]) == 401
    assert len(body["values"]) == 401
    assert body["metadata"]["parser_name"] == "import_qd_vsm"


def test_import_missing_file_404() -> None:
    resp = client.post("/api/parsers/import", json={"path": "definitely_not_here.dat"})
    assert resp.status_code == 404


def test_import_unknown_format_422(tmp_path: Path) -> None:
    bogus = tmp_path / "mystery.zzz"
    bogus.write_text("not a known format")
    resp = client.post("/api/parsers/import", json={"path": str(bogus)})
    assert resp.status_code == 422


def test_upload_qd_returns_datastruct() -> None:
    content = FIXTURE.read_bytes()
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("qd_edp124.dat", content, "application/octet-stream")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["labels"][0] == "Moment"  # + QD companions (io/qd_companions.py)
    assert len(body["time"]) == 401
    assert body["metadata"]["parser_name"] == "import_qd_vsm"


def test_upload_metadata_encoding_failure_is_500_not_422(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A parser that leaves a non-JSON-native value in metadata (here, a
    numpy uint8 -- ``json.dumps`` raises ``TypeError`` on it) is a parser BUG,
    not bad input: it must surface as HTTP 500 with a server traceback, not
    get caught by the ``CALC_ERRORS_IO`` adapter (which includes
    ``TypeError``) and misreported as a 422 blaming the uploaded file (second
    review-pass item 2). The failure happens during ``DataStructResponse``
    construction -- AFTER ``_import_with_books`` (the parse) has already
    succeeded -- so this only regresses if encoding is wrongly covered by the
    same adapter as the parse."""
    bad = DataStruct(
        time=np.array([0.0, 1.0]),
        values=np.array([[1.0], [2.0]]),
        labels=["x"],
        units=[""],
        metadata={"bad": np.uint8(5)},
    )
    monkeypatch.setattr(plainimport_mod, "import_auto_sheets", lambda path: [bad])
    resp = no_raise_client.post(
        "/api/parsers/upload",
        files={"file": ("data.csv", b"x,y\n1,2\n", "text/csv")},
    )
    assert resp.status_code == 500


def test_import_metadata_encoding_failure_is_500_not_422(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Same as above for ``/api/parsers/import`` -- ``NaN`` under
    ``allow_nan=False`` this time, covering the other non-JSON-native
    failure mode named in the review item."""
    bad = DataStruct(
        time=np.array([0.0, 1.0]),
        values=np.array([[1.0], [2.0]]),
        labels=["x"],
        units=[""],
        metadata={"bad": float("nan")},
    )
    monkeypatch.setattr(plainimport_mod, "import_auto_sheets", lambda path: [bad])
    target = tmp_path / "data.csv"
    target.write_text("x,y\n1,2\n")
    resp = no_raise_client.post("/api/parsers/import", json={"path": str(target)})
    assert resp.status_code == 500


def test_upload_unknown_format_422() -> None:
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("mystery.zzz", b"not a known format", "text/plain")},
    )
    assert resp.status_code == 422


def test_upload_over_cap_returns_413(monkeypatch: pytest.MonkeyPatch) -> None:
    """ROBUSTNESS_PLAN #3: an upload past the byte cap is rejected with 413
    before it's fully written to disk, on the ordinary (non-Origin) branch."""
    from quantized.routes import _uploadstream

    monkeypatch.setattr(_uploadstream, "MAX_UPLOAD_BYTES", 10)
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("big.csv", b"x" * 100, "text/csv")},
    )
    assert resp.status_code == 413
    assert "big.csv" in resp.json()["detail"]


def test_upload_opj_over_cap_returns_413(monkeypatch: pytest.MonkeyPatch) -> None:
    """Same cap applies on the Origin project (persistent-stage) branch."""
    from quantized.routes import _uploadstream

    monkeypatch.setattr(_uploadstream, "MAX_UPLOAD_BYTES", 10)
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("big.opj", b"x" * 100, "application/octet-stream")},
    )
    assert resp.status_code == 413


def test_upload_strips_path_components() -> None:
    # A malicious filename with .. must be reduced to its basename.
    content = FIXTURE.read_bytes()
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("../../evil/qd_edp124.dat", content, "application/octet-stream")},
    )
    assert resp.status_code == 200


# ── /import path confinement (CodeQL py/path-injection hardening) ─────────────


def test_import_rejects_path_outside_allowed_roots(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A path resolving outside the allowed roots is rejected (403), not read."""
    allowed = tmp_path / "allowed"
    allowed.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    target = outside / "qd.dat"
    target.write_bytes(FIXTURE.read_bytes())
    monkeypatch.setattr(parsers_mod, "_allowed_roots", lambda: (os.path.realpath(allowed),))
    resp = client.post("/api/parsers/import", json={"path": str(target)})
    assert resp.status_code == 403


def test_import_blocks_traversal_escape(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A '..' that escapes the root after resolution is rejected (403)."""
    allowed = tmp_path / "allowed"
    allowed.mkdir()
    secret = tmp_path / "secret.dat"
    secret.write_bytes(FIXTURE.read_bytes())
    monkeypatch.setattr(parsers_mod, "_allowed_roots", lambda: (os.path.realpath(allowed),))
    escape = str(allowed / ".." / "secret.dat")
    resp = client.post("/api/parsers/import", json={"path": escape})
    assert resp.status_code == 403


def test_import_allows_path_inside_root(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A path inside an allowed root imports normally (200)."""
    allowed = tmp_path / "allowed"
    allowed.mkdir()
    target = allowed / "qd_edp124.dat"
    target.write_bytes(FIXTURE.read_bytes())
    monkeypatch.setattr(parsers_mod, "_allowed_roots", lambda: (os.path.realpath(allowed),))
    resp = client.post("/api/parsers/import", json={"path": str(target)})
    assert resp.status_code == 200
    assert resp.json()["metadata"]["parser_name"] == "import_qd_vsm"


def test_allowed_roots_includes_home_and_cwd() -> None:
    roots = parsers_mod._allowed_roots()
    assert os.path.realpath(Path.home()) in roots
    assert os.path.realpath(Path.cwd()) in roots


def test_allowed_roots_honours_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    extra = tmp_path / "data_root"
    extra.mkdir()
    monkeypatch.setenv("QZ_DATA_ROOTS", str(extra))
    assert os.path.realpath(extra) in parsers_mod._allowed_roots()


def test_upload_origin_project_returns_all_books(tmp_path):
    """A multi-book .opj upload carries a 'books' payload array (import-all UX)."""
    import numpy as np

    from quantized.datastruct import DataStruct
    from quantized.io.origin_project.writer import opj_bytes

    def mk(book, xlong):
        return DataStruct(
            time=np.array([1.0, 2.0]),
            values=np.array([[3.0], [4.0]]),
            labels=("M",),
            units=("emu",),
            metadata={"origin_book": book, "x_column_long": xlong},
        )

    data = opj_bytes([mk("LoopA", "Field"), mk("ScanB", "2Theta")])
    resp = client.post(
        "/api/parsers/upload", files={"file": ("two.opj", data, "application/octet-stream")}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "books" in body and len(body["books"]) == 2
    names = {b["metadata"]["origin_book"] for b in body["books"]}
    assert names == {"LoopA", "ScanB"}
    # non-project uploads stay unchanged (no books key)
    csv = b"x,y\n1,2\n3,4\n"
    resp2 = client.post("/api/parsers/upload", files={"file": ("plain.csv", csv, "text/csv")})
    assert resp2.status_code == 200
    assert "books" not in resp2.json()


def test_opj_import_filters_nonactionable_figure_records(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The presentation gate applies to old ``.opj`` as well as ``.opju``.

    Real ``XMCD.opj`` contains dozens of internal/hintless layer anchors; they
    belong in decoder diagnostics, not as disabled rows in the Library.
    """
    import numpy as np

    from quantized.datastruct import DataStruct

    project = tmp_path / "dead-figures.opj"
    project.write_bytes(b"CPYA synthetic route fixture")
    ds = DataStruct(
        time=np.array([1.0, 2.0]),
        values=np.array([[3.0], [4.0]]),
        labels=("Y",),
        units=("",),
        metadata={"origin_book": "Book1"},
    )
    monkeypatch.setattr(_originimport, "read_origin_project_all", lambda *_args, **_kw: (ds, [ds]))
    monkeypatch.setattr(
        originfigures_mod,
        "extract_figures",
        lambda _raw: [
            {"name": "Graph1", "curves": [{"book": "Book1", "x": "A", "y": "B"}]},
            {"name": "SYSTEM", "curves": [], "source_hint": ""},
        ],
    )

    body, _ = parsers_mod._import_with_books(project)

    assert [f["name"] for f in body["figures"]] == ["Graph1"]
    assert body["figures"][0]["fidelity"]["status"] == "best_effort"
    assert body["origin_fidelity"]["version"] == 1
    assert body["origin_fidelity"]["graph_records_total"] == 2
    assert body["origin_fidelity"]["graph_records_actionable"] == 1
    assert body["origin_fidelity"]["graph_records_filtered"] == 1
    assert body["origin_fidelity"]["filtered_figures"][0]["name"] == "SYSTEM"


@pytest.mark.realdata
def test_every_origin_corpus_file_imports_without_crashing(corpus_dir: Path) -> None:
    """Every real ``.opj``/``.opju`` in the corpus must import through the route
    with HTTP 200 — an integration crash-safety guard over the whole Origin
    pipeline (decode + figures + folder tree). Regression guard for the
    deep-nesting RecursionError and the EOF Y-transition-marker IndexError,
    both of which 500'd this route before being fixed. Auto-skips in CI
    (corpus is local-only)."""
    origin = corpus_dir / "origin"
    if not origin.is_dir():
        pytest.skip("origin corpus subdir absent")
    # The owner's projects sit DIRECTLY under origin/ (non-recursive glob on
    # purpose: origin/public/ is the third-party specimen corpus, which has
    # files that must not import). The directory can exist with none of them.
    files = sorted(p for ext in ("*.opj", "*.opju") for p in origin.glob(ext))
    if not files:
        pytest.skip("no owner Origin projects directly under test-data/origin")
    failures = []
    for p in files:
        resp = client.post("/api/parsers/import", json={"path": str(p)})
        if resp.status_code != 200:
            failures.append(f"{p.name}: HTTP {resp.status_code} — {resp.text[:120]}")
    assert not failures, "Origin imports that did not return 200:\n" + "\n".join(failures)


def test_upload_ncnr_error_channels_round_trips_as_json_object() -> None:
    """Merge-blocking regression: ``io/ncnr.py`` stores
    ``metadata["error_channels"]`` with INTEGER keys (``{1: 2}``), and
    ``datastruct_payload`` passes ``ds.metadata`` straight through to the
    wire. Before ``_encode_json`` coerced dict keys like stdlib
    ``json.dumps``, this route returned a body ``resp.json()`` could not
    parse -- a real NCNR import via ``DataStructResponse`` was broken end
    to end, not just in the encoder's unit tests."""
    fixture = Path(__file__).parent / "fixtures" / "ncnr_s3.datA"
    resp = client.post(
        "/api/parsers/upload",
        files={"file": ("ncnr_s3.datA", fixture.read_bytes(), "text/plain")},
    )
    assert resp.status_code == 200
    body = resp.json()  # must parse at all -- this is the regression
    assert body["metadata"]["error_channels"] == {"1": 2}
