"""``qz`` — launch the quantized app (API + built SPA) and open the browser.

    qz                  serve http://127.0.0.1:8000, open a browser tab, and
                        exit when the last tab closes (app-like run model;
                        pre-set QZ_AUTO_SHUTDOWN=0 to opt out). A tab that
                        drops without closing is waited for 24 h
                        (QZ_AUTO_SHUTDOWN_IDLE_HOURS; quantized.presence)
    qz --port 9000      use a different port
    qz --no-browser     don't open a browser (headless / CI; never auto-exits);
                        open the printed launch URL yourself
    qz --dev            Vite dev server (HMR) + auto-reloading backend
    qz --desktop        native window (pywebview; pip install quantized-lab[desktop])
    qz --calc           calculator-only view (DiraCulator materials calculators),
                        opens /?view=calc; combine with --desktop for a small
                        native window titled "DiraCulator", or with --dev to
                        open the Vite dev server at /?view=calc (also:
                        `diraculator` console-script alias runs this by default)
    qz plugin list      list discovered plugins and what they contribute
    qz plugin enable <name>    re-enable a previously disabled plugin
    qz plugin disable <name>   disable a plugin without deleting it
    qz convert FILES... --to {csv,xlsx,dwk} --out DIR
                        convert Origin projects (.opj/.opju), every book and
                        sheet, without Origin; fails closed per book and
                        writes DIR/convert-report.json (quantized.cli_convert).
                        HDF5/NeXus, .mat, .ibw, .curves, images and other imported
                        files convert to csv/xlsx, every dataset in them
    qz run RECIPE.json FILES... --out DIR [--format csv|xlsx|dwk]
                        [--figures pdf|svg|png] [--background FILE]
                        re-run an analysis template saved in the app on new
                        files, headless; refuses a recipe with a step it
                        cannot replay exactly (quantized.cli_run,
                        docs/headless-recipes.md)

If the requested port is busy and ``--port`` was NOT given explicitly, qz
falls back to a free ephemeral port automatically (the main app is often
already running on 8000) and prints a note. An explicit ``--port`` that's
busy still errors as before.

Every /api call needs the per-launch API token (``docs/api_auth.md``): the
browser gets it from the launch URL qz opens (and prints), scripts from
``QZ_API_TOKEN`` set before launch.

The UI is served from the Vite build output (``src/quantized/web``). On a bare
dev checkout that directory is absent — build it once with
``cd frontend && npm run build``, or just double-click the ``run`` launcher,
which builds on first use.
"""

from __future__ import annotations

import argparse
import os
import sys
from functools import partial
from pathlib import Path

import uvicorn

from quantized import __version__
from quantized.auth import ensure_launch_token, launch_url
from quantized.build_info import checkout_root, stale_warning
from quantized.desktop_shell_channel import claim_stdio
from quantized.desktop_window_process import end_process_soon, wait_for_jobs
from quantized.heavy_import import heavy_imports
from quantized.server_launch import (
    _foreign_listener,
    _open_when_healthy,
    _resolve_port,
    _run_desktop,
    _run_dev,
    check_bind_host,
)
from quantized.server_ports import bare_host, url_host

# Same resolution as quantized.app._WEB_DIR (kept as a separate constant here
# rather than importing app.py, so this pre-uvicorn check stays cheap — it
# doesn't need to pull in FastAPI and every router just to print a warning).
_WEB_DIR = Path(__file__).parent / "web"


# Set only while `main_calc()` runs as the console script: see `main`.
_AS_PROGRAM = False


def main(argv: list[str] | None = None) -> None:
    """Dispatch: ``qz plugin ...`` / ``qz upload-cache ...`` / ``qz convert
    ...`` / ``qz run ...`` to their CLIs, else launch the server."""
    # Whether this call IS the program (a console script calls with no
    # arguments), not a caller of it: only the program may end the process.
    as_program = _AS_PROGRAM or argv is None
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] == "convert":
        from quantized.cli_convert import convert_command

        status = convert_command(args[1:])
        if as_program and status == 0 and "webview" in sys.modules:  # --gui --desktop
            _end_after_window()
        sys.exit(status)
    if args and args[0] == "run":
        with heavy_imports("quantized.cli_run"):
            from quantized.cli_run import run_command

        sys.exit(run_command(args[1:]))
    if args and args[0] == "plugin":
        _plugin_command(args[1:])
        return
    if args and args[0] == "upload-cache":
        _upload_cache_command(args[1:])
        return
    _serve(args, as_program)


def main_calc(argv: list[str] | None = None) -> None:
    """``diraculator`` console-script entry point — the same as ``qz --calc``.

    Injects ``--calc`` ahead of the caller's args and delegates to ``main``;
    ``--desktop``/``--port``/etc. all still compose normally (e.g.
    ``diraculator --desktop``)."""
    global _AS_PROGRAM
    args = list(sys.argv[1:] if argv is None else argv)
    was, _AS_PROGRAM = _AS_PROGRAM, _AS_PROGRAM or argv is None
    try:
        main(["--calc", *args])
    finally:
        _AS_PROGRAM = was


def _line_buffer_output() -> None:
    """Show each printed line at once. Output sent to a file or a pipe is
    block-buffered, so a line printed before the server starts (the launch
    link, "port busy", "no native file features") would appear only at exit."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)  # None: no console at all
        if reconfigure is None:
            continue
        try:
            reconfigure(line_buffering=True)
        except (OSError, ValueError):  # a closed or replaced stream: leave it
            pass


def _end_after_window() -> None:
    """The window has closed: do not linger on threads that were still serving
    a request. A running job (a conversion writing files) is finished first; a
    project write already was (the bridge)."""
    with heavy_imports("quantized.jobs"):
        from quantized.jobs import jobs

    wait_for_jobs(jobs)
    end_process_soon()


def _serve(argv: list[str], as_program: bool = False) -> None:
    """Parse serve args, (optionally) schedule the browser, and run the server."""
    _line_buffer_output()
    parser = argparse.ArgumentParser(prog="qz", description="Launch the quantized app.")
    parser.add_argument(
        "--version",
        action="version",
        version=__version__,
        help="print the installed quantized version and exit",
    )
    parser.add_argument("--host", default="127.0.0.1", help="bind host (default 127.0.0.1)")
    parser.add_argument(
        "--allow-remote",
        action="store_true",
        help="allow a --host other than loopback (exposes the app to the network)",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=None,
        help="bind port (default 8000; falls back to a free port if that's "
        "busy and --port wasn't given explicitly)",
    )
    parser.add_argument(
        "--no-browser", action="store_true", help="do not open a browser tab"
    )
    parser.add_argument(
        "--calc",
        action="store_true",
        help="calculator-only view (DiraCulator) — opens /?view=calc",
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--dev", action="store_true", help="Vite dev server (HMR) + reloading backend"
    )
    mode.add_argument(
        "--desktop", action="store_true", help="native window (pywebview)"
    )
    # Set only by the desktop shell that spawns this server. A flag, not an
    # environment variable, so child processes do not inherit it.
    parser.add_argument("--shell-channel", choices=("stdio",), help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    shell_streams = None
    if args.shell_channel:
        if args.dev or args.desktop:
            parser.error("--shell-channel cannot be combined with --dev or --desktop")
        # Before anything can print: stdout belongs to the protocol from here.
        shell_streams = claim_stdio()
    args.host = bare_host(args.host)  # "[::1]" and "::1" are the same host
    host_error = check_bind_host(args.host, allow_remote=args.allow_remote)
    if host_error:
        parser.error(host_error)
    # The per-launch API token (quantized.auth; docs/api_auth.md): exported as
    # QZ_API_TOKEN before uvicorn imports quantized.app, which reads it there
    # (and in --dev's reloader subprocess). A user-set QZ_API_TOKEN is kept.
    try:
        token = ensure_launch_token()
    except ValueError as exc:
        parser.error(str(exc))

    explicit_port = args.port is not None
    port = _resolve_port(args.host, args.port if explicit_port else 8000, explicit=explicit_port)
    calc_path = "/?view=calc" if args.calc else ""

    # An explicit busy port never falls back: fail before a launch link (it
    # carries the token) is printed or opened against someone else's server,
    # directly or through --dev's Vite proxy. --desktop checks for itself.
    if (
        explicit_port
        and not args.desktop
        and (in_use := _foreign_listener(args.host, port, token))
    ):
        parser.error(in_use)

    if args.dev:
        if args.calc:
            _run_dev(args.host, port, calc=True)
        else:
            _run_dev(args.host, port)
        return
    # From a source checkout only; --dev (above) serves live, and the shell
    # channel's stdout belongs to its protocol.
    if shell_streams is None and (stale := stale_warning(_WEB_DIR, checkout_root())):
        print(stale, flush=True)
    if args.desktop:
        # An explicit port that is taken is an error; a default one moves.
        launch = partial(_run_desktop, explicit_port=True) if explicit_port else _run_desktop
        if args.calc:
            # 600x860 (owner report, 2026-08-02): 520x680 was too small — the
            # calc-only shell centers content in a 480px column
            # (.qzk-calc-body{max-width:480px}), so 520 left almost no
            # margin, and 680 was too short for a typical card-heavy tab
            # (e.g. Electrical's 5 cards) to be visible without a manual
            # resize first. Matches the Tauri --calc window (src-tauri/src/
            # main.rs), which hits the identical CSS.
            launch(args.host, port, title="DiraCulator", width=600, height=860, path=calc_path)
        else:
            launch(args.host, port)
        if as_program:
            _end_after_window()
        return

    if shell_streams is not None:
        # The shell is the window: no browser, no launch link.
        with heavy_imports("quantized.desktop_shell_server"):
            from quantized.desktop_shell_server import run_shell_server

        run_shell_server(*shell_streams, host=args.host, port=port)
        return

    # The launch URL carries the token once; the index trades it for the
    # HttpOnly cookie and redirects it out of the address bar.
    path = calc_path
    if not explicit_port and port != 8000:
        # Browser storage is per port: the page says why it holds other work.
        path += ("&" if path else "/?") + "port_busy=8000"
    url = launch_url(f"http://{url_host(args.host)}:{port}", token, path)
    if not _WEB_DIR.is_dir():
        print(
            f"[qz] UI not built ({_WEB_DIR} missing). "
            "Run: cd frontend && npm run build  (or use the run launcher).",
            flush=True,
        )

    if not args.no_browser:
        # App-like run model: the SPA holds /api/ws open per tab, and app.py
        # exits when the last tab closes (past a refresh grace window) — armed
        # here, before uvicorn imports quantized.app by string, so the module-
        # level env read sees it. setdefault so an explicit QZ_AUTO_SHUTDOWN=0
        # in the user's environment wins. Headless (--no-browser) never arms.
        os.environ.setdefault("QZ_AUTO_SHUTDOWN", "1")
        # Open the tab once /api/health answers (a fixed delay races the cold
        # numpy/scipy/matplotlib import); daemon thread, so Ctrl+C still exits.
        _open_when_healthy(url, args.host, port)

    # Flushed: redirected output is block-buffered, and the link is the only way in.
    print(f"[qz] quantized -> {url}   (press Ctrl+C to stop)", flush=True)
    uvicorn.run("quantized.app:app", host=args.host, port=port, log_level="warning")


def _upload_cache_command(argv: list[str]) -> None:
    """``qz upload-cache [info|clear]`` — the on-disk copies of Origin
    projects opened through the browser file picker (kept so their other
    books still load after a restart; ``routes/_uploadcache.py``).

    ``info`` (default) prints the directory and what it holds; ``clear``
    deletes every staged upload after a confirmation (``--yes`` skips it).
    """
    parser = argparse.ArgumentParser(
        prog="qz upload-cache", description="Inspect or clear staged Origin project uploads."
    )
    sub = parser.add_subparsers(dest="action")
    sub.add_parser("info", help="show where staged uploads are kept and their size")
    clear = sub.add_parser("clear", help="delete every staged upload")
    clear.add_argument("--yes", action="store_true", help="do not ask for confirmation")
    args = parser.parse_args(argv)

    from quantized.routes._uploadcache import get_cache

    cache = get_cache()
    info = cache.info()
    size_mb = info["bytes"] / 1e6
    print(f"[qz] Origin upload cache: {info['path']}")
    print(f"  {info['entries']} staged upload(s), {size_mb:.1f} MB (limit 2 GiB)")
    if args.action != "clear":
        return
    if info["entries"] and not args.yes:
        answer = input("  Delete them all? Lazy books will need a re-import. [y/N] ")
        if answer.strip().lower() not in ("y", "yes"):
            print("[qz] nothing deleted.")
            return
    done = cache.clear()
    print(f"[qz] deleted {done['removed']} staged upload(s), {done['bytes'] / 1e6:.1f} MB.")


def _plugin_command(argv: list[str]) -> None:
    """``qz plugin ...`` — inspect and manage installed/drop-in plugins.

    Subcommands: ``list`` (default — also runs when no subcommand is given),
    ``enable <name>``, ``disable <name>``. ``<name>`` is the source
    identifier shown in the first column of ``qz plugin list`` (the drop-in
    module's file stem, or the entry-point name for a packaged plugin).
    Enable/disable persist the ``disabled`` list in
    ``<config_dir>/plugins.json`` (see :mod:`quantized.plugins.loader`); a
    disabled plugin is never imported, so it can be parked without deleting
    it.
    """
    parser = argparse.ArgumentParser(prog="qz plugin", description="Inspect quantized plugins.")
    sub = parser.add_subparsers(dest="action")
    sub.add_parser("list", help="list discovered plugins and what they contribute")
    enable_parser = sub.add_parser("enable", help="re-enable a disabled plugin")
    enable_parser.add_argument("name", help="plugin source identifier (see 'qz plugin list')")
    disable_parser = sub.add_parser("disable", help="disable a plugin without deleting it")
    disable_parser.add_argument("name", help="plugin source identifier (see 'qz plugin list')")
    args = parser.parse_args(argv)

    if args.action == "enable":
        _plugin_set_enabled(args.name, enabled=True)
    elif args.action == "disable":
        _plugin_set_enabled(args.name, enabled=False)
    else:
        _plugin_list()


def _plugin_list() -> None:
    """Print each discovered plugin: identifier, name/version, contributions, status."""
    from quantized.plugins import load_plugins

    infos = load_plugins()
    if not infos:
        print("No plugins discovered.")
        print("  Drop a .py module into the plugins directory, or install a package")
        print("  exposing the 'quantized.plugins' entry point. See docs/plugins.md.")
        return
    for info in infos:
        head = info.source
        if info.name:
            head += f"  ({info.name} v{info.version})"
        print(f"{head}  [{info.status}]")
        if info.parsers:
            print(f"    parsers: {', '.join(info.parsers)}")
        if info.fit_models:
            print(f"    fit models: {', '.join(info.fit_models)}")
        if info.steps:
            print(f"    steps: {', '.join(info.steps)}")
        if info.error:
            print(f"    ! {info.error}")


def _plugin_set_enabled(name: str, *, enabled: bool) -> None:
    """``qz plugin enable|disable <name>``: flip ``name``'s disabled state.

    ``name`` is validated against the currently discoverable plugins (a
    disabled plugin still shows up here — only a nonexistent source is
    rejected) so a typo fails loudly with the known names, instead of
    silently writing a dead entry to ``plugins.json``. Reloads afterwards so
    the change (and a following ``qz plugin list``) reflects it immediately.
    """
    from quantized.plugins import disable_plugin, enable_plugin, load_plugins

    known = {info.source for info in load_plugins()}
    if name not in known:
        print(f"[qz] unknown plugin {name!r}.")
        if known:
            print(f"  known plugins: {', '.join(sorted(known))}")
        else:
            print("  no plugins discovered. Run 'qz plugin list' for details.")
        sys.exit(1)

    if enabled:
        enable_plugin(name)
    else:
        disable_plugin(name)
    load_plugins()
    print(f"[qz] plugin {name!r} {'enabled' if enabled else 'disabled'}.")


if __name__ == "__main__":
    main()
