"""Structural guards — enforced from day one so they never need retrofitting.

The MATLAB predecessor (BosonPlotter.m ~7k lines) and the first Python port
(thin_film_toolkit server.py 5.5k lines) both rotted into god-scripts for
lack of an enforced boundary. These invariants make that impossible by
construction:

1. LICENSE GUARD    — no GPL package in runtime/extra deps (this is Apache-2.0).
2. GOD-MODULE GUARD — no source module over MAX_MODULE_LINES. Raise the
   ceiling ONLY with a written justification in the commit message.
3. LAYERING GUARD   — datastruct/io/calc/plugins never import the web stack, so
   their tests run server-free and business logic can't leak into transport.
4. DATA FILE GUARD  — every non-.py file under src/quantized/ (excluding the
   built web/ SPA and __pycache__) is pinned to a loader that actually reads
   it. tools/bundle/qz-server.spec's collect_data_files("quantized") ships
   every such file into the PyInstaller sidecar automatically (see its
   comment for the bug this fixed: only src/quantized/web ever shipped, so
   the installed app 500'd on the Elements calculator, SLD presets, and the
   demo dataset); this is the matching Python-side pin so a new data file
   with no working loader fails a test instead of shipping broken.

5. AGENT-DOC GUARD  -- CLAUDE.md files stay small, the Origin ledger has no
   unmerged "to merge" sections, and their links resolve.

See CLAUDE.md "Architecture & hard rules" for the full rationale.
"""

from __future__ import annotations

import ast
import os
import re
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src" / "quantized"

# GPL packages we must never ship at runtime (parser oracles etc. are dev-only).
# `liborigin`/`ropj` read Origin projects but are GPL — quantized rolls its own
# clean-room reader instead (see io/origin_project.py). Substring match, so
# "liborigin" also blocks the "python-liborigin2" wrapper.
GPL_PACKAGES = {
    "rosettasciio", "rsciio", "hyperspy", "exspy", "holospy", "liborigin", "ropj",
    # Igor .ibw readers on PyPI (``igor`` 0.3 and ``igor2`` are LGPL-3+, checked
    # against their metadata): io/igor_ibw.py is in-house. "igor" also blocks
    # "igor2" (substring match).
    "igor", "pyigor", "igorpy",
}
MAX_MODULE_LINES = 500
# plugins/ is pure too: the plugin machinery (discovery, contract, registration)
# must never reach the web stack — plugins register through io/calc, not routes.
# portable/ (P1.7 "Pack Project" PR 1) is pure for the same reason: the bundle
# contract + dry-run manifest builder take a payload dict and a probe callback
# in, return a dict out — a future bridge method is the only thing allowed to
# touch pywebview/fastapi.
PURE_LAYERS = ("io", "calc", "plugins", "portable")
FORBIDDEN_IN_PURE = ("fastapi", "pydantic", "quantized.routes", "starlette")


def _pyproject() -> dict:
    return tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))


def test_no_gpl_in_runtime_deps() -> None:
    """Apache-2.0 project: no GPL in [project.dependencies] or extras.

    Dev-only oracles (if ever needed) live in [dependency-groups], which
    does not ship to users and is intentionally not scanned here.
    """
    pyproject = _pyproject()
    runtime = " ".join(pyproject["project"].get("dependencies", [])).lower()
    for pkg in GPL_PACKAGES:
        assert pkg not in runtime, (
            f"GPL package '{pkg}' in [project.dependencies] — Apache-2.0 "
            f"violation. Dev-only deps belong in [dependency-groups]."
        )
    extras = pyproject["project"].get("optional-dependencies", {})
    for extra, deps in extras.items():
        joined = " ".join(deps).lower()
        for pkg in GPL_PACKAGES:
            assert pkg not in joined, f"GPL package '{pkg}' in extra '{extra}'"


def test_igor_readers_are_not_in_the_lockfile() -> None:
    """The lockfile resolves transitive dependencies too: no ``igor`` package
    may arrive through one (the pyproject scan alone cannot see it)."""
    lock = (ROOT / "uv.lock").read_text(encoding="utf-8")
    names = re.findall(r'^name = "([^"]+)"', lock, flags=re.M)
    assert not [n for n in names if "igor" in n.lower()]


def test_no_god_modules() -> None:
    """No source module exceeds the line ceiling."""
    offenders = []
    for path in SRC.rglob("*.py"):
        n_lines = len(path.read_text(encoding="utf-8").splitlines())
        if n_lines > MAX_MODULE_LINES:
            offenders.append(f"{path.relative_to(ROOT)}: {n_lines} lines")
    assert not offenders, (
        f"Modules over {MAX_MODULE_LINES} lines (split before merging):\n  "
        + "\n  ".join(offenders)
    )


# tools/ scripts rot exactly like source modules but were walked by no guard
# (ROBUSTNESS #7 census, 2026-08-01: export_origin_graphs.py had already
# drifted to 506 — the lib/api.ts failure class, one directory over). Same
# ceiling; files already over it are pinned at their found size and may only
# shrink. Never add a pin — split instead.
TOOLS_PINS: dict[str, int] = {
    # (export_origin_graphs.py graduated 2026-08-21: manifest checkpoint
    # helpers extracted to manifest_checkpoint.py, 507 -> 489 lines.)
}


def test_no_god_tools() -> None:
    """No tools/ script exceeds the ceiling; pinned legacy files only shrink."""
    offenders = []
    for path in (ROOT / "tools").rglob("*.py"):
        rel = path.relative_to(ROOT).as_posix()
        n_lines = len(path.read_text(encoding="utf-8").splitlines())
        limit = TOOLS_PINS.get(rel, MAX_MODULE_LINES)
        if n_lines > limit:
            offenders.append(f"{rel}: {n_lines} lines (limit {limit})")
        elif rel in TOOLS_PINS and n_lines <= MAX_MODULE_LINES:
            offenders.append(
                f"{rel}: {n_lines} lines — under the general ceiling; "
                "delete its TOOLS_PINS entry (graduation)"
            )
    assert not offenders, (
        "tools/ size guard failures (split the script, or lower its pin "
        "after an extraction):\n  " + "\n  ".join(offenders)
    )


def test_pure_layers_do_not_import_server_stack() -> None:
    """datastruct/io/calc/plugins must not import fastapi/pydantic/starlette/routes."""
    pure_files: list[Path] = [p for p in [SRC / "datastruct.py"] if p.exists()]
    for layer in PURE_LAYERS:
        pure_files.extend((SRC / layer).rglob("*.py"))

    offenders = []
    for path in pure_files:
        for line in path.read_text(encoding="utf-8").splitlines():
            stripped = line.strip()
            if not (stripped.startswith(("import ", "from "))):
                continue
            if any(bad in stripped for bad in FORBIDDEN_IN_PURE):
                offenders.append(f"{path.relative_to(ROOT)}: {stripped}")
    assert not offenders, (
        "datastruct/io/calc are pure libraries — no web-stack imports:\n  "
        + "\n  ".join(offenders)
    )


# Every non-.py package data file, mapped to a callable proving its consumer's
# public loader can actually read it. A new data file added anywhere under
# src/quantized/ must be added here (with a working loader) or
# test_every_data_file_has_a_pinned_loader fails — the Python-side half of
# the collect_data_files("quantized") fix in tools/bundle/qz-server.spec.
def _element_data_loads() -> None:
    from quantized.calc.element_data import element_data

    assert len(element_data()) == 118


def _phase_database_loads() -> None:
    from quantized.calc.phase_database import phase_database

    assert len(phase_database()) == 52


def _refl_sld_presets_loads() -> None:
    from quantized.calc.sld import refl_sld_presets

    assert len(refl_sld_presets()) > 0


def _demo_sample_exists() -> None:
    from quantized.routes.samples import _DEMO_FILE

    assert _DEMO_FILE.is_file()


def _figure_fonts_register() -> None:
    """The bundled figure face registers with matplotlib: every shipped TTF is a listed face."""
    from matplotlib import font_manager

    from quantized.calc.figure_bundled_fonts import BUNDLED_FONT_FILES, ensure_bundled_fonts

    ensure_bundled_fonts()
    listed = {Path(f.fname).name for f in font_manager.fontManager.ttflist if f.name == "Arimo"}
    assert set(BUNDLED_FONT_FILES) <= listed


def _font_licence_text_ships() -> None:
    assert "SIL OPEN FONT LICENSE" in (SRC / "fonts" / "OFL-Arimo.txt").read_text(encoding="utf-8")


def _font_sources_record_ships() -> None:
    assert "Arimo" in (SRC / "fonts" / "SOURCES.txt").read_text(encoding="utf-8")


DATA_FILE_LOADERS = {
    **{SRC / "fonts" / n: _figure_fonts_register for n in (
        "Arimo-Regular.ttf", "Arimo-Bold.ttf", "Arimo-Italic.ttf", "Arimo-BoldItalic.ttf")},
    SRC / "fonts" / "OFL-Arimo.txt": _font_licence_text_ships,
    SRC / "fonts" / "SOURCES.txt": _font_sources_record_ships,
    SRC / "calc" / "element_data.json": _element_data_loads,
    SRC / "calc" / "phase_database.json": _phase_database_loads,
    SRC / "calc" / "refl_sld_presets.json": _refl_sld_presets_loads,
    SRC / "samples" / "demo_vsm.csv": _demo_sample_exists,
}


def test_data_file_loaders_pinned_contracts() -> None:
    """Each pinned data file's consumer loads it and returns the expected shape."""
    for loader in DATA_FILE_LOADERS.values():
        loader()


def test_every_data_file_has_a_pinned_loader() -> None:
    """Census: no package data file may ship without a loader test pinning it.

    This is what makes the guard future-proof — collect_data_files("quantized")
    will happily ship a brand-new JSON/CSV into the sidecar, but if nothing
    ever proves the file loads, a broken or missing file only surfaces as a
    500 in the installed app. Excludes the built web/ SPA (not a
    Python-loaded data file; the smoke-test in release.yml covers it) and
    __pycache__.
    """
    found = set()
    for path in SRC.rglob("*"):
        if path.is_dir() or path.suffix == ".py":
            continue
        if "__pycache__" in path.parts or "web" in path.parts:
            continue
        if path.name == "CLAUDE.md":  # agent docs; excluded from wheel/sdist/sidecar
            continue
        found.add(path)

    unknown = found - set(DATA_FILE_LOADERS)
    missing = set(DATA_FILE_LOADERS) - found
    assert not unknown, (
        "new package data file(s) with no pinned loader test — add one to "
        "DATA_FILE_LOADERS in this file:\n  "
        + "\n  ".join(str(p.relative_to(ROOT)) for p in sorted(unknown))
    )
    assert not missing, (
        "pinned data file(s) missing from disk (stale DATA_FILE_LOADERS "
        "entry?):\n  " + "\n  ".join(str(p.relative_to(ROOT)) for p in sorted(missing))
    )


def test_plan_items_claiming_completion_are_moved_to_completed() -> None:
    """Plan drift guard: completed items must be struck and moved to Completed.

    Per plan-hygiene rules, when an item finishes, it's moved to the
    ## Completed section with strike-through (~~**Item**~~). Items that claim
    completion or have all sub-boxes checked, in tier sections without being
    struck, are drift.

    DRIFT DETECTION (flagged as errors):
    1. **Text claims completion:** Item text contains CLOSED, SHIPPED, COMPLETE,
       or DONE (unless qualified by except/BLOCKED/pending/residual/etc).
    2. **All sub-boxes checked:** Item has [x] sub-items and ALL are marked
       with [x] — indicates completed work not moved to Completed.

    EXCEPTIONS (not flagged as drift):
    1. **Partial completions:** Claims containing "except", "apart from",
       "BLOCKED", "blocked on", "owner-gated", "awaiting", "pending",
       "residual", or "partially".
    2. **Already struck:** Items starting with ~~text~~ formatting.
    3. **In/past Completed:** Items at or after ## Completed section line.

    Reference: PORT_PLAN #1/2/5 (2026-08-10) — items with all [x] sub-boxes
    never claimed text completion, yet were drift. GUI_INTERACTION_PLAN
    #8/#11/#12 — items claimed "CLOSED" but weren't moved.
    """
    import re

    COMPLETION_WORDS = {"CLOSED", "SHIPPED", "COMPLETE", "DONE"}
    # Qualifiers indicating partial completion or blocked status
    PARTIAL_QUALIFIERS = {
        "except",
        "apart from",
        "BLOCKED",
        "blocked on",
        "owner-gated",
        # An item stating its own gate is OPEN is by definition not complete.
        # ORIGIN_FILE_DECODE #55 reads "TOOLING COMPLETE; OWNER VISUAL-REVIEW
        # GATE OPEN" with review at 0/353 -- a scoped claim about the tooling,
        # not the item. Chosen over a bare "OWNER" match, which would exclude
        # any item merely mentioning the owner (2026-08-10, orchestrator call
        # on an escalation the sweeping agent correctly declined to make).
        "GATE OPEN",
        "awaiting",
        "pending",
        "residual",
        "partially",
    }
    plans_dir = ROOT / "plans"

    drift_found = []

    for plan_file in sorted(plans_dir.glob("*.md")):
        # Skip archived/draft/survey/notes files
        excludes = ("_DRAFT.md", "_SURVEY.md", "_NOTES.md")
        if "archive" in plan_file.parts or plan_file.name.endswith(excludes):
            continue

        text = plan_file.read_text(encoding="utf-8")
        lines = text.splitlines()

        # Find the ## Completed section line number
        completed_idx = None
        for i, line in enumerate(lines):
            if line.strip().startswith("## Completed"):
                completed_idx = i
                break

        # Scan tier sections
        for i, line in enumerate(lines):
            if completed_idx is not None and i >= completed_idx:
                break

            # Match numbered items: "N. **[x] Item**" or "N. **Item**"
            item_match = re.match(
                r"^(\d+)\.\s+(?:\*\*\[(.)\]\s+)?\*\*(.+?)\*\*", line
            )
            if not item_match:
                continue

            item_num, checkbox_char, item_text = item_match.groups()

            # Is already struck? Skip.
            if line.strip().startswith("~~"):
                continue

            # Collect context (item line + next few lines)
            context = "\n".join([line] + lines[i + 1 : min(i + 4, len(lines))])

            # DRIFT DETECTOR #1: Text claims completion (unqualified)
            text_claims_completion = any(word in context for word in COMPLETION_WORDS)
            if text_claims_completion:
                # But skip if claim has a qualifier (partial work)
                if not any(q in context for q in PARTIAL_QUALIFIERS):
                    drift_found.append(
                        f"{plan_file.name}:{item_num} claims completion "
                        "but not struck"
                    )
                    continue

            # DRIFT DETECTOR #2: All sub-items are [x] (even without text claim)
            # This catches completed work that never claimed CLOSED/SHIPPED/etc.
            sub_items = []
            for j in range(i + 1, len(lines)):
                next_line = lines[j]
                # Stop at next top-level item. Also matches an ALREADY-STRUCK
                # item ("N. ~~**Title**~~ **STATUS**" — the number stays
                # unstruck, only the title is wrapped). Without the optional
                # `~~`, a struck item never registers as a boundary, so the
                # scan for the PRECEDING open item's sub-boxes runs straight
                # through it and vacuums up unrelated checked boxes from
                # whatever numbered item comes after it (see
                # ORIGIN_FILE_DECODE_PLAN #4, a prose goal statement with no
                # sub-items of its own that inherited #48-#52's checked boxes
                # this way).
                if re.match(r"^\d+\.\s+(?:~~)?\*\*", next_line):
                    break
                # Collect sub-items (indented checkboxes)
                if re.match(r"^\s+- \[", next_line):
                    sub_items.append(next_line)

            # If there are sub-items and ALL are [x], it's drift
            if sub_items and all("- [x]" in s for s in sub_items):
                drift_found.append(
                    f"{plan_file.name}:{item_num} has all sub-items checked "
                    "but not struck"
                )

    assert not drift_found, (
        "Plan items must be moved to ## Completed when finished (see docstring "
        "for detection rules and exceptions). Drift found:\n  "
        + "\n  ".join(drift_found)
    )


# ── 5. CODEQL EXCLUSION GUARD ────────────────────────────────────────────────
# .github/codeql/codeql-config.yml drops two queries from the default suite
# because their threat model does not describe this program (read that file for
# the reasoning, and SECURITY.md for the per-site rationale). A query-filter is
# repo-WIDE: it silences the query everywhere, including in code written after
# the decision by someone who never saw it.
#
# These guards are what make that acceptable. They pin the exclusion to the
# exact sites it was granted for, so the day a new SQL sink or a new
# exception-text-returning route appears, the build fails and the decision gets
# made again deliberately instead of by default. Extend the registers below
# ONLY together with the review that justifies the new site.

CODEQL_CONFIG = ROOT / ".github" / "codeql" / "codeql-config.yml"

# The complete set of queries the config may exclude.
EXCLUDED_QUERIES = {"py/sql-injection", "py/stack-trace-exposure"}

# Every site the excluded queries would have flagged, keyed by path relative to
# src/quantized. Marked in the source with a `NOTE(codeql <rule>)` comment on
# the line ABOVE the reported line -- above, because code scanning counts an
# alert sitting on a line a PR touches as NEW for that PR, so annotating the
# reported line reddens the very change that documents it.
CODEQL_NOTE_SITES = {
    "io/sqlite_query.py": {"py/sql-injection"},
    "routes/fitting.py": {"py/stack-trace-exposure"},
    "routes/fitting_stats.py": {"py/stack-trace-exposure"},
    "routes/peaks.py": {"py/stack-trace-exposure"},
    "routes/stats.py": {"py/stack-trace-exposure"},
}

# The one module allowed to execute SQL. `py/sql-injection` is excluded
# repo-wide, so a second connector would inherit that silence for free.
# io/convert_sqlite.py only WRITES a new database (reviewed 2026-11-27): every value is a bound
# parameter and the only interpolated text is an identifier made from a dataset or channel label,
# double-quoted with embedded quotes doubled (a hostile label is tested).
SQL_EXECUTING_MODULES = {"io/sqlite_query.py", "io/convert_sqlite.py"}


def _excluded_query_ids() -> set[str]:
    """Query ids under `query-filters:` in the CodeQL config.

    Parsed with a regex rather than PyYAML: pyyaml is only present here as a
    transitive of a dev dependency, and a structural guard must not be the
    thing that breaks when an unrelated package drops it. The file is ours,
    single-purpose, and its shape is asserted below.
    """
    text = CODEQL_CONFIG.read_text(encoding="utf-8")
    body = text.split("query-filters:", 1)[1] if "query-filters:" in text else ""
    return set(re.findall(r"^\s+id:\s*(\S+)\s*$", body, flags=re.MULTILINE))


def test_codeql_config_is_wired_into_the_workflow() -> None:
    """An unreferenced config silently grants nothing — or silently everything."""
    assert CODEQL_CONFIG.is_file(), f"missing {CODEQL_CONFIG.relative_to(ROOT)}"
    workflow = (ROOT / ".github" / "workflows" / "codeql.yml").read_text(encoding="utf-8")
    assert "config-file: ./.github/codeql/codeql-config.yml" in workflow, (
        "codeql.yml must pass config-file: ./.github/codeql/codeql-config.yml "
        "to github/codeql-action/init, or the exclusions below do nothing and "
        "the alerts they cover reappear."
    )


def test_codeql_exclusions_match_the_register() -> None:
    """The config may exclude exactly the reviewed queries — no more."""
    excluded = _excluded_query_ids()
    assert excluded == EXCLUDED_QUERIES, (
        f"CodeQL exclusions drifted.\n  config: {sorted(excluded)}\n  "
        f"register: {sorted(EXCLUDED_QUERIES)}\nA query-filter silences a query "
        "for the WHOLE repository. Adding one needs a written rationale in "
        ".github/codeql/codeql-config.yml, an entry in SECURITY.md, and a guard "
        "here pinning the sites it covers."
    )
    security = (ROOT / "SECURITY.md").read_text(encoding="utf-8")
    for query in EXCLUDED_QUERIES:
        assert query in security, (
            f"'{query}' is excluded from CodeQL but absent from SECURITY.md — "
            "every exclusion must be reviewable without reading CI config."
        )


def test_codeql_note_markers_match_the_register() -> None:
    """The annotated sites are exactly the ones the exclusions were granted for.

    Fails both ways on purpose: an unregistered marker means new code is
    leaning on an exclusion nobody re-reviewed, and a missing marker means a
    registered site lost its explanation (or moved) and the register is stale.
    """
    found: dict[str, set[str]] = {}
    for path in sorted(SRC.rglob("*.py")):
        hits = set(re.findall(r"NOTE\(codeql\s+(\S+?)\)", path.read_text(encoding="utf-8")))
        if hits:
            found[path.relative_to(SRC).as_posix()] = hits
    assert found == CODEQL_NOTE_SITES, (
        f"CodeQL NOTE markers drifted.\n  found:    {found}\n  "
        f"register: {CODEQL_NOTE_SITES}\nEvery site relying on an excluded "
        "query must carry a NOTE(codeql <rule>) marker and appear in "
        "SECURITY.md. If this is genuinely new by-design code, review it, "
        "document it, then add it here."
    )
    for path, queries in CODEQL_NOTE_SITES.items():
        assert queries <= EXCLUDED_QUERIES, (
            f"{path} is annotated for {sorted(queries - EXCLUDED_QUERIES)}, which "
            "no longer appears in the CodeQL config — drop the marker instead."
        )


def test_sql_execution_stays_in_the_reviewed_connector() -> None:
    """Only the reviewed connector may import sqlite3.

    `py/sql-injection` is excluded repo-wide, so a second SQL connector would
    be born unmonitored. Confining the import is the cheap, robust proxy: the
    query text has to reach a cursor somehow, and in this codebase that means
    the stdlib driver.
    """
    pattern = re.compile(r"^\s*(?:import sqlite3|from sqlite3 import)", re.MULTILINE)
    importers = {
        path.relative_to(SRC).as_posix()
        for path in SRC.rglob("*.py")
        if pattern.search(path.read_text(encoding="utf-8"))
    }
    assert importers == SQL_EXECUTING_MODULES, (
        f"sqlite3 importers drifted.\n  found:    {sorted(importers)}\n  "
        f"register: {sorted(SQL_EXECUTING_MODULES)}\nCodeQL's py/sql-injection "
        "is excluded repo-wide for the reviewed connector, so a new one gets "
        "that silence for free. Review the new module's query handling, then "
        "register it here."
    )


def _string_literal_text(node: ast.expr) -> str | None:
    """Best-effort literal text of a string or f-string AST node.

    For an f-string only the static (non-``{...}``) parts are checked -- a
    codebase-authored non-ASCII character always lives in a literal part, and
    interpolated values can't be known statically anyway.
    """
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        parts = [
            c.value
            for c in node.values
            if isinstance(c, ast.Constant) and isinstance(c.value, str)
        ]
        return "".join(parts)
    return None


# raise ValueError(...) / raise RuntimeError(...) messages in calc/io end up
# in an HTTP `detail` too, via a route's `except (...): raise HTTPException(
# status_code=422, detail=str(exc))` -- they just aren't a literal in the
# HTTPException( call itself, so the routes/-only AST walk below can't see
# them. Scanned as their own root set, same AST approach.
_RAISE_EXC_NAMES = {"ValueError", "RuntimeError"}


def _ascii_offenders(root: Path, *, raise_exceptions: bool) -> list[str]:
    """Walk every .py file under `root`, flagging non-ASCII string literals
    either in `HTTPException(..., detail=...)` calls (raise_exceptions=False,
    the routes/ shape) or in `raise ValueError(...)`/`raise RuntimeError(...)`
    calls (raise_exceptions=True, the calc/io shape)."""
    offenders = []
    for path in root.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            texts: list[str] = []
            if raise_exceptions:
                if not (
                    isinstance(node, ast.Raise)
                    and isinstance(node.exc, ast.Call)
                    and isinstance(node.exc.func, ast.Name)
                    and node.exc.func.id in _RAISE_EXC_NAMES
                ):
                    continue
                lineno = node.lineno
                for arg in node.exc.args:
                    text = _string_literal_text(arg)
                    if text is not None:
                        texts.append(text)
            else:
                if not (
                    isinstance(node, ast.Call)
                    and isinstance(node.func, ast.Name)
                    and node.func.id == "HTTPException"
                ):
                    continue
                lineno = node.lineno
                for kw in node.keywords:
                    if kw.arg != "detail":
                        continue
                    text = _string_literal_text(kw.value)
                    if text is not None:
                        texts.append(text)
            for text in texts:
                bad = sorted({c for c in text if ord(c) > 127})
                if bad:
                    offenders.append(
                        f"{path.relative_to(ROOT)}:{lineno}: "
                        f"{[f'U+{ord(c):04X}' for c in bad]} in {text!r}"
                    )
    return offenders


def test_route_error_details_are_ascii() -> None:
    """Every codebase-authored HTTP-visible error string is ASCII.

    A codebase-authored non-ASCII error string has shipped before --
    ``routes/books.py``'s "upload expired" message used an em dash (U+2014),
    and separately ``calc/diffusion.py`` spelled ``dx`` as capital-delta-x
    (U+0394) and ``calc/crystallography.py``/``calc/reflectivity.py`` used
    <=/>=/sigma glyphs -- all of which reach an HTTP client, the
    crystallography/reflectivity/diffusion ones via a route's
    ``except (...): raise HTTPException(422, detail=str(exc))``. This walks
    two shapes: every ``HTTPException(detail=...)`` literal in routes/, and
    every ``raise ValueError(...)``/``raise RuntimeError(...)`` message
    literal in calc/ and io/ (f-strings included, static parts only).
    """
    offenders = _ascii_offenders(SRC / "routes", raise_exceptions=False)
    offenders += _ascii_offenders(SRC / "calc", raise_exceptions=True)
    offenders += _ascii_offenders(SRC / "io", raise_exceptions=True)
    assert not offenders, (
        "Non-ASCII HTTPException(detail=...) literal(s) in routes/ (use "
        "plain ASCII, e.g. '--' not an em dash):\n  " + "\n  ".join(offenders)
    )


def test_bug_tracker_headings_are_well_formed() -> None:
    """A spliced plan edit must not be able to hide behind a green suite.

    BUG-019's own entry was written into ``plans/BUGS_AND_ISSUES.md`` by
    inserting before the first match of ``## New issue template`` -- which
    was a backtick-quoted MENTION of that heading inside BUG-010's review
    prose, not the heading itself. The entry landed mid-sentence inside
    another entry, its own ``## BUG-019 -- ...`` title became prose, and the
    displaced tail created a second, malformed ``## New issue template``
    heading. Every existing check passed, so nothing said a word.

    Two cheap invariants catch that shape:

    1. The three structural headings appear exactly once each.
    2. Every ``BUG-``/``UX-``/``PERF-``/``FEATURE-`` id that the Active
       queue table lists has a matching ``## <ID>`` section heading -- a
       title demoted to prose (or an id filed with no entry at all) fails
       here.
    """
    doc = (ROOT / "plans" / "BUGS_AND_ISSUES.md").read_text(encoding="utf-8")
    lines = doc.splitlines()

    for heading in ("## Active queue", "## New issue template", "## Change log"):
        count = sum(1 for line in lines if line.strip() == heading)
        assert count == 1, (
            f"{heading!r} appears {count} times in plans/BUGS_AND_ISSUES.md "
            "(expected exactly 1) -- a duplicated or malformed structural "
            "heading usually means an entry was spliced at the wrong anchor."
        )

    # Ids whose own ## section heading starts the line. A heading may be
    # struck through (## ~~BUG-012 -- ...~~), which is the documented way a
    # fixed entry is marked.
    entry_ids = set(re.findall(r"^## ~*((?:BUG|UX|PERF|FEATURE)-\d+)", doc, flags=re.MULTILINE))
    # Ids the Active queue lists in its first column.
    queue_ids = set(re.findall(r"^\| ((?:BUG|UX|PERF|FEATURE)-\d+) \|", doc, flags=re.MULTILINE))

    missing = sorted(queue_ids - entry_ids)
    assert not missing, (
        "plans/BUGS_AND_ISSUES.md lists these ids in the Active queue but has "
        "no '## <ID>' section heading for them: " + ", ".join(missing) + ". "
        "Either the entry is absent, or its heading was demoted to prose by a "
        "mis-anchored insert."
    )


# -- Agent-instruction docs stay small, folded and linked -------------------
# CLAUDE.md files load into agent context (the root one every session, a
# nested one whenever work touches its directory), so size is a cost paid on
# every turn. Narratives belong behind a link (CONTRIBUTING.md, docs/, the
# Origin ledger); the root keeps hard rules plus one-line pointers.

ROOT_CLAUDE_MAX_LINES = 160
NESTED_CLAUDE_MAX_LINES = 150
LEDGER = ROOT / "docs" / "origin_re" / "DECODE_LEDGER.md"
LEDGER_MAX_LINES = 450  # past ~400, split into docs/origin_re/ledger/<area>.md
_PRUNE_DIRS = {"node_modules", "worktrees", "__pycache__", "web", "dist", "target"}
_MD_LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")


def _walk_md(start: Path, name: str | None = None) -> list[Path]:
    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(start):
        dirnames[:] = [
            d
            for d in dirnames
            if d not in _PRUNE_DIRS and (not d.startswith(".") or d in {".claude", ".github"})
        ]
        for fn in filenames:
            if (name is None and fn.endswith(".md")) or fn == name:
                found.append(Path(dirpath) / fn)
    return sorted(found)


def _nested_claude_files() -> list[Path]:
    return [p for p in _walk_md(ROOT, "CLAUDE.md") if p != ROOT / "CLAUDE.md"]


def _slug(heading: str) -> str:
    text = heading.strip().lower().replace("`", "")
    return re.sub(r"[^\w\- ]", "", text).replace(" ", "-")


def test_claude_md_files_stay_small() -> None:
    root_lines = len((ROOT / "CLAUDE.md").read_text(encoding="utf-8").splitlines())
    assert root_lines <= ROOT_CLAUDE_MAX_LINES, (
        f"CLAUDE.md is {root_lines} lines (max {ROOT_CLAUDE_MAX_LINES}). It loads into "
        "every session: turn the new narrative into a one-line rule plus a link and "
        "move the story to a nested CLAUDE.md, CONTRIBUTING.md or docs/."
    )
    nested = _nested_claude_files()
    assert nested, "expected nested CLAUDE.md files (src/quantized, tests, frontend, ...)"
    over = [
        f"{p.relative_to(ROOT).as_posix()}: {n}"
        for p in nested
        if (n := len(p.read_text(encoding="utf-8").splitlines())) > NESTED_CLAUDE_MAX_LINES
    ]
    assert not over, f"nested CLAUDE.md over {NESTED_CLAUDE_MAX_LINES} lines: {over}"


def test_no_unmerged_ledger_sections_in_docs() -> None:
    offenders = [
        p.relative_to(ROOT).as_posix()
        for p in _walk_md(ROOT / "docs")
        if "Ledger entries (to merge)" in p.read_text(encoding="utf-8")
    ]
    assert not offenders, (
        "fold these 'Ledger entries (to merge)' sections into "
        f"docs/origin_re/DECODE_LEDGER.md and delete them: {offenders}"
    )
    n = len(LEDGER.read_text(encoding="utf-8").splitlines())
    assert n <= LEDGER_MAX_LINES, (
        f"DECODE_LEDGER.md is {n} lines: split it into docs/origin_re/ledger/<area>.md "
        "and keep DECODE_LEDGER.md as the index"
    )


_LEDGER_ROW = re.compile(r"^\|\s*([FBR]-\d+)\s*\|")


def _duplicate_ledger_ids(text: str) -> dict[str, list[int]]:
    """Row ID (F-NNN, B-NN, R-NN: first cell of a table row) -> its 1-based lines, if used twice."""
    seen: dict[str, list[int]] = {}
    for lineno, line in enumerate(text.splitlines(), 1):
        match = _LEDGER_ROW.match(line)
        if match:
            seen.setdefault(match.group(1), []).append(lineno)
    return {row_id: lines for row_id, lines in seen.items() if len(lines) > 1}


def _all_ledger_text() -> str:
    """The ledger plus its split-out sections (`docs/origin_re/ledger/*.md`): one ID space."""
    parts = [LEDGER, *sorted((LEDGER.parent / "ledger").glob("*.md"))]
    return "\n".join(p.read_text(encoding="utf-8") for p in parts)


def test_every_decode_ledger_row_id_appears_once() -> None:
    """A new row takes the table's highest ID plus one. #1285 numbered its row after the table's
    LAST row and reused F-119, so two different findings shared one ID that other docs cite. The
    check reads the ledger AND its split-out sections, so a split never hides a reused ID."""
    dupes = _duplicate_ledger_ids(_all_ledger_text())
    assert not dupes, (
        "decode ledger row IDs (DECODE_LEDGER.md and docs/origin_re/ledger/*.md) used more than "
        f"once (grep both for the highest F-/B-/R- number before adding a row): {dupes}"
    )


def test_the_split_ledger_sections_are_read() -> None:
    """The split-out plot-kind rows are part of the ID check, so a split never hides rows."""
    assert "| F-115 |" in _all_ledger_text()
    assert "| F-115 |" not in LEDGER.read_text(encoding="utf-8")


def test_the_ledger_id_check_sees_a_reused_id() -> None:
    sample = (
        "| F-1 | a |\n| F-2 | b |\nprose | F-1 | not a row start\n"
        "| F-1 | reused |\n| B-07 | x |\n| R-07 | y |\n"
    )
    assert _duplicate_ledger_ids(sample) == {"F-1": [1, 4]}
    assert _duplicate_ledger_ids("| F-119 |x|\n| F-120 |y|\n") == {}


def test_skills_have_front_matter() -> None:
    skills = sorted((ROOT / ".claude" / "skills").glob("*/SKILL.md"))
    assert skills, "expected shared skills under .claude/skills/"
    for path in skills:
        parts = path.read_text(encoding="utf-8").split("---")
        assert len(parts) >= 3 and parts[0] == "", f"{path}: missing YAML front-matter"
        assert re.search(rf"^name: {path.parent.name}$", parts[1], re.MULTILINE), path
        assert re.search(r"^description: \S", parts[1], re.MULTILINE), path


def test_agent_doc_links_resolve() -> None:
    """Every relative link (and #anchor into a markdown file) in the CLAUDE.md
    files, the skills, and the Origin ledger + README points at something real."""
    docs = [ROOT / "CLAUDE.md", *_nested_claude_files(), LEDGER]
    docs.append(ROOT / "docs" / "origin_re" / "README.md")
    docs.extend(sorted((ROOT / ".claude" / "skills").glob("*/SKILL.md")))
    broken: list[str] = []
    for doc in docs:
        for target in _MD_LINK.findall(doc.read_text(encoding="utf-8")):
            if re.match(r"[a-z]+:", target):
                continue  # http(s)/mailto
            rel, _, anchor = target.partition("#")
            path = (doc.parent / rel).resolve() if rel else doc
            where = f"{doc.relative_to(ROOT).as_posix()} -> {target}"
            if not path.exists():
                broken.append(where)
            elif anchor and path.suffix == ".md":
                text = path.read_text(encoding="utf-8")
                headings = re.findall(r"^#+ (.+)$", text, re.MULTILINE)
                if anchor not in {_slug(h) for h in headings}:
                    broken.append(where + " (no such heading)")
    assert not broken, "broken links:\n" + "\n".join(broken)
