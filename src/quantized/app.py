"""FastAPI application factory for quantized.

Thin transport layer only — business logic lives in ``calc/`` and ``io/``.
Composes the per-domain routers; each router is a thin adapter.
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import Collection
from contextlib import asynccontextmanager
from pathlib import Path
from typing import TYPE_CHECKING

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from quantized import __version__
from quantized.auth import CHALLENGE_HEADER, resolve_token, server_proof
from quantized.body_limit import BodyLimitMiddleware
from quantized.io.workbook_transfer_store import cleanup_transfer_dir
from quantized.jobs import jobs
from quantized.plugins import load_plugins
from quantized.routes import (
    _arrayresults,
    _datasetcache,
    _fitresults,
    about,
    aggregate,
    baseline,
    books,
    calc,
    combine_scans,
    composition,
    convert_quick,
    corrections,
    crystallography,
    curve_measure,
    database,
    datasets,
    desktop_clipboard,
    desktop_pack,
    desktop_window,
    diffusion,
    doe,
    electrical,
    electrochemistry,
    epitaxy,
    error_propagation,
    export,
    export_figure_animation,
    export_figure_batch,
    export_figures,
    export_figures_aux,
    export_figures_pie,
    export_fonts,
    export_multivar,
    export_page,
    export_picture,
    export_spc,
    export_statplots,
    export_table,
    export_ternary_paths,
    fit_implicit,
    fitting,
    fitting_bootstrap,
    fitting_bumps,
    fitting_global,
    fitting_models,
    fitting_posterior,
    fitting_report,
    fitting_robust,
    fitting_standard_curve,
    fitting_stats,
    force_curve,
    growth,
    import_template,
    import_wizard,
    jobs_api,
    magnetic,
    magnetic_derived,
    magnetic_transition,
    magnetometry,
    map_analysis,
    map_grid,
    map_ops,
    map_stack_fit,
    math_extras,
    model_evaluate,
    optical_gap,
    optics,
    parsers,
    peaks,
    peaks_batch,
    peaks_xrd,
    picture_grey,
    plot,
    prefs,
    project_search,
    reductions,
    reference,
    refl_map,
    reflectivity,
    reflectivity_dream_estimate,
    reflectivity_evaluate,
    reflectivity_graded,
    reflectivity_layercheck,
    report_export,
    results,
    rsm,
    samples,
    sans,
    semiconductor,
    series_analysis,
    sims,
    sld,
    source_watch,
    spectral,
    spectro_extras,
    statplots,
    stats,
    stats_ci,
    stats_cluster,
    stats_design,
    stats_life,
    stats_model,
    stats_multivar_ext,
    stats_outliers,
    stats_power,
    stats_rowtests,
    stats_screening,
    stats_spc,
    stats_tests_ext,
    stats_varcomp,
    structures,
    substrates,
    superconductor,
    surface_fit,
    thermal,
    thin_film,
    timeseries,
    transform,
    vacuum,
    workbook_transfer,
    xray,
    xrd_match,
)
from quantized.routes import desktop_bridge as desktop_bridge_routes
from quantized.routes._errors import validation_error_handler
from quantized.security import dev_origins_from_env, host_allowed
from quantized.web_guard import authorized, origin_ok, security_guard

if TYPE_CHECKING:
    from quantized.desktop_bridge import DesktopApi

__all__ = ["create_app", "app"]

# Built SPA (vite build → src/quantized/web/). A build artifact, gitignored;
# present in packaged/installed runs, absent in a bare dev checkout.
#
# One resolution serves both cases: Path(__file__).parent always points at
# wherever the ``quantized`` package itself lives, so a PyPI/pipx install
# (the built wheel bundles ``web/`` alongside app.py — see
# [tool.hatch.build.targets.wheel] artifacts in pyproject.toml and the
# "build frontend first" step in README.md) and a dev checkout that has run
# ``npm run build`` resolve to the same relative path with no branching.
_WEB_DIR = Path(__file__).parent / "web"

# ── Desktop-style lifecycle (client presence over /api/ws) ──────────────────
# The SPA holds a WebSocket open; the status bar's connected dot reflects it.
# Auto-shutdown on last-tab-close is opt-in (env QZ_AUTO_SHUTDOWN=1, for the
# future `qz --desktop` run model) so dev/tests are never killed.
_clients = 0
_connections = 0  # total accepted; a change means a client came back
_ever_connected = False
_AUTO_SHUTDOWN = os.environ.get("QZ_AUTO_SHUTDOWN") == "1"
_SHUTDOWN_GRACE_S = 1.5  # tab refresh disconnects + reconnects within ~1 s


async def _lifecycle_ws(ws: WebSocket) -> None:
    """Client-presence socket: count live tabs; (optionally) shut down when the
    last one drops past a refresh-safe grace window. Module-level to keep
    create_app simple."""
    global _clients, _connections, _ever_connected
    # The HTTP middleware doesn't run on the WS upgrade — enforce the same
    # Host + Origin + API-token checks here (closing before accept()).
    if not host_allowed(ws.headers.get("host")):
        await ws.close(code=1008)  # policy violation
        return
    if not origin_ok(ws) or not authorized(ws):
        await ws.close(code=1008)  # policy violation
        return
    await ws.accept()
    _clients += 1
    _connections += 1
    _ever_connected = True
    try:
        while True:
            await ws.receive_text()  # idles until disconnect
    except WebSocketDisconnect:
        pass
    finally:
        _clients -= 1
        if _AUTO_SHUTDOWN and _clients == 0:
            asyncio.get_running_loop().create_task(_grace_check())


async def _grace_check() -> None:
    """Exit unless a client reconnected within the grace window.

    Never while a job is queued or running (BUG-037): wait them out, then give a
    client one more full grace window before exiting."""
    seen = _connections
    while _AUTO_SHUTDOWN and _ever_connected and _clients == 0 and _connections == seen:
        busy = jobs.has_active()
        await asyncio.sleep(_SHUTDOWN_GRACE_S)
        if busy or jobs.has_active():
            continue
        if _clients == 0 and _connections == seen:
            os._exit(0)


@asynccontextmanager
async def _app_lifespan(app: FastAPI):  # type: ignore[no-untyped-def]
    """App lifespan: clean up the executor pool + dataset cache on shutdown."""
    # Startup: sweep expired large-workbook transfer packages (Group F) from
    # an EXISTING transfer dir -- never creates it, never fails startup.
    try:
        cleanup_transfer_dir()
    except OSError:
        logging.getLogger(__name__).warning("transfer-package cleanup failed", exc_info=True)
    yield
    # Shutdown: terminate the job executor with pending cancellation
    jobs._pool.shutdown(wait=False, cancel_futures=True)
    jobs._fast_pool.shutdown(wait=False, cancel_futures=True)
    # RSM_CUTS_PLAN item 18: drop every cached dataset (local-server-
    # hardening -- lifespan hook, never atexit).
    _datasetcache.clear_cache()
    _fitresults.clear_fit_results()  # P4: the fits' kept per-point arrays
    _arrayresults.clear_results()  # P4 phase 4: baseline / background / sigop results


def create_app(
    *,
    dev_origins: Collection[str] | None = None,
    api_token: str | None = None,
    desktop_bridge: DesktopApi | None = None,
) -> FastAPI:
    """Build the FastAPI app and wire the domain routers.

    ``dev_origins`` are the only cross-origin pages (besides the Tauri shell)
    allowed to call /api. None reads them from the environment, where
    ``qz --dev`` exports the Vite port (``security.dev_origins_from_env``);
    every other run mode leaves it unset, so the set is empty there.

    ``api_token`` is the secret every /api route but /api/health needs
    (``quantized.auth``). None takes ``QZ_API_TOKEN``, which the ``qz``
    launcher exports, else a fresh random token.

    ``desktop_bridge`` is stored at ``app.state.desktop_bridge``. It is None
    except in a desktop shell's server (``desktop_shell_server``, or ``qz
    --desktop``); without it the ``/api/desktop`` routes are 404. ``qz
    --desktop`` also limits them to its own window (``web_guard``)."""
    allowed_dev = frozenset(dev_origins_from_env() if dev_origins is None else dev_origins)
    application = FastAPI(title="quantized", version=__version__, lifespan=_app_lifespan)
    application.state.dev_origins = allowed_dev
    application.state.api_token = resolve_token() if api_token is None else api_token
    application.state.desktop_bridge = desktop_bridge
    application.state.shell_window_key = None  # set by ``qz --desktop``
    application.add_exception_handler(RequestValidationError, validation_error_handler)
    # CORS read access for the Vite dev origin in --dev only (empty otherwise:
    # the served SPA and the desktop shells are same-origin and need none).
    application.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(allowed_dev),
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Body caps while the body streams (413) -- inside the guard, so an
    # unauthenticated request is refused before its size matters.
    application.add_middleware(BodyLimitMiddleware)
    # Host, Origin and API-token checks, the SPA index cookie bootstrap and
    # the CSP header -- see ``quantized.web_guard``. Registered last, so it is
    # the outermost layer and refuses before anything reads a body.
    application.middleware("http")(security_guard)

    @application.get("/api/health")
    def health(request: Request) -> dict[str, str]:
        # "app" is the identity field the launchers key on: the sibling
        # fermiviewer serves the same {"status": "ok"} shape on the same
        # default port (8000), and a probe that checks status alone adopts
        # it — rendering the wrong app's UI in a Quantized window.
        body = {"status": "ok", "app": "quantized", "version": __version__}
        # A launcher's challenge (quantized.auth.server_proof), answered for
        # the socket this request actually arrived on.
        nonce, server = request.headers.get(CHALLENGE_HEADER), request.scope.get("server")
        if nonce and server:
            proof = server_proof(application.state.api_token, server[0], server[1], nonce)
            if proof:
                body["proof"] = proof
        return body

    application.include_router(about.router)
    application.include_router(parsers.router)
    application.include_router(books.router)
    application.include_router(samples.router)
    application.include_router(import_wizard.router)
    application.include_router(import_template.router)
    application.include_router(plot.router)
    application.include_router(datasets.router)
    application.include_router(corrections.router)
    application.include_router(database.router)
    application.include_router(fitting.router)
    application.include_router(fitting_bootstrap.router)
    application.include_router(fitting_bumps.router)
    application.include_router(fitting_global.router)
    application.include_router(fitting_posterior.router)
    application.include_router(series_analysis.router)
    application.include_router(error_propagation.router)
    application.include_router(fitting_stats.router)
    application.include_router(fitting_standard_curve.router)
    application.include_router(fitting_report.router)
    application.include_router(fitting_models.router)
    application.include_router(fitting_robust.router)
    application.include_router(jobs_api.router)
    application.include_router(project_search.router)
    application.include_router(prefs.router)
    application.include_router(baseline.router)
    application.include_router(results.router)
    application.include_router(stats.router)
    application.include_router(stats_design.router)
    application.include_router(stats_power.router)
    application.include_router(stats_model.router)
    application.include_router(model_evaluate.router)
    application.include_router(doe.router)
    application.include_router(stats_outliers.router)
    application.include_router(stats_tests_ext.router)
    application.include_router(stats_spc.router)
    application.include_router(stats_life.router)
    application.include_router(stats_screening.router)
    application.include_router(stats_ci.router)
    application.include_router(stats_rowtests.router)
    application.include_router(stats_varcomp.router)
    application.include_router(statplots.router)
    application.include_router(reference.router)
    application.include_router(export.router)
    application.include_router(export_figure_animation.router)
    application.include_router(export_figure_batch.router)
    application.include_router(export_figures.router)
    application.include_router(export_figures_aux.router)
    application.include_router(export_figures_pie.router)
    application.include_router(export_ternary_paths.router)
    application.include_router(export_fonts.router)
    application.include_router(export_statplots.router)
    application.include_router(export_multivar.router)
    application.include_router(export_spc.router)
    application.include_router(export_picture.router)
    application.include_router(export_table.router)
    application.include_router(export_page.router)
    application.include_router(report_export.router)
    application.include_router(magnetometry.router)
    application.include_router(peaks.router)
    application.include_router(peaks_batch.router)
    application.include_router(peaks_xrd.router)
    application.include_router(convert_quick.router)
    application.include_router(reductions.router)
    application.include_router(xrd_match.router)
    application.include_router(reflectivity.router)
    application.include_router(refl_map.router)
    application.include_router(reflectivity_dream_estimate.router)
    application.include_router(reflectivity_evaluate.router)
    application.include_router(reflectivity_graded.router)
    application.include_router(reflectivity_layercheck.router)
    application.include_router(rsm.router)
    application.include_router(xray.router)
    application.include_router(sld.router)
    application.include_router(source_watch.router)
    application.include_router(spectral.router)
    application.include_router(crystallography.router)
    application.include_router(composition.router)
    application.include_router(epitaxy.router)
    application.include_router(growth.router)
    application.include_router(structures.router)
    application.include_router(electrical.router)
    application.include_router(optics.router)
    application.include_router(vacuum.router)
    application.include_router(thermal.router)
    application.include_router(diffusion.router)
    application.include_router(electrochemistry.router)
    application.include_router(substrates.router)
    application.include_router(semiconductor.router)
    application.include_router(thin_film.router)
    application.include_router(timeseries.router)
    application.include_router(stats_multivar_ext.router)
    application.include_router(stats_cluster.router)
    application.include_router(spectro_extras.router)
    application.include_router(superconductor.router)
    application.include_router(magnetic.router)
    application.include_router(magnetic_derived.router)
    application.include_router(magnetic_transition.router)
    application.include_router(aggregate.router)
    application.include_router(map_ops.router)
    application.include_router(map_stack_fit.router)
    application.include_router(map_grid.router)
    application.include_router(picture_grey.router)
    application.include_router(map_analysis.router)
    application.include_router(transform.router)
    application.include_router(sims.router)
    application.include_router(surface_fit.router)
    application.include_router(optical_gap.router)
    application.include_router(combine_scans.router)
    application.include_router(force_curve.router)
    application.include_router(sans.router)
    application.include_router(curve_measure.router)
    application.include_router(math_extras.router)
    application.include_router(fit_implicit.router)
    application.include_router(calc.router)
    application.include_router(workbook_transfer.router)
    application.include_router(desktop_bridge_routes.router)
    application.include_router(desktop_pack.router)
    application.include_router(desktop_window.router)
    application.include_router(desktop_clipboard.router)

    # Client-presence WebSocket (registered before the SPA mount so the
    # catch-all StaticFiles route never shadows it).
    application.websocket("/api/ws")(_lifecycle_ws)

    # Load user/third-party plugins once (gap #8). Registration is isolated
    # per-plugin and logged; a broken plugin never crashes startup. Cheap when
    # none are installed (an empty dir scan + entry-point lookup). Fit-model /
    # parser routes read the shared registries at request time, so plugin
    # contributions are visible regardless of this call's position.
    try:
        load_plugins()
    except Exception:  # pragma: no cover - load_plugins already isolates per-plugin
        logging.getLogger("quantized.plugins").exception("plugin loading failed")

    # Serve the built SPA at / when present (production / packaged runs). In a
    # bare dev checkout the dir is absent and the Vite dev server serves the UI.
    if _WEB_DIR.is_dir():
        # The standalone quick-convert page (``qz convert --gui``): the same
        # SPA index, which mounts only the converter at this path.
        @application.get("/convert", include_in_schema=False)
        def _convert_page() -> FileResponse:
            return FileResponse(_WEB_DIR / "index.html")

        application.mount("/", StaticFiles(directory=_WEB_DIR, html=True), name="web")
    return application


app = create_app()
