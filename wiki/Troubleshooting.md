# Troubleshooting

Quick answers to the problems people hit most. If yours is not here, see the last section.

## The app closed when I closed the browser tab

That is by design: plain `qz` behaves like an app and shuts the server down when the last tab closes (a page refresh does not). To keep it running:

```bash
QZ_AUTO_SHUTDOWN=0 qz       # Windows PowerShell: $env:QZ_AUTO_SHUTDOWN = "0"; qz
qz --no-browser             # persistent / headless; never auto-exits
```

A tab that goes away without closing (asleep, discarded, crashed, computer suspended) does not stop the server for 24 hours of awake time (`QZ_AUTO_SHUTDOWN_IDLE_HOURS`). The terminal says why it stops.

Ctrl+C in the terminal stops any mode. Then open the printed `[qz] quantized -> ...` URL yourself.

## "Port 8000 is busy"

If you did not pass `--port`, `qz` prints a note and picks a free port, so the full app and a standalone [[DiraCulator]] can run side by side. Use the URL it prints. Browser storage is per port, so the page on the other port starts with an empty autosave and recent list, and says so; nothing is lost. If the port is held by an earlier `qz` with no tab left (a tab that crashed or was closed after the browser discarded it keeps it for 24 hours), stop it with Ctrl+C in its window and relaunch. If you passed `--port N` explicitly and it is busy, `qz` errors instead; pick another port or stop the other program.

## "Missing or invalid API token" (401) or a locked page

Every `/api` call needs a per-launch token, which the launch URL carries. Open the URL printed by `qz` (a bookmark to `http://127.0.0.1:8000/` only works while your browser still holds the session cookie, and a new launch has a new token). For scripts, set `QZ_API_TOKEN` yourself; see [[Scripting & API|Scripting-and-API]].

## The macOS installer will not install or open

- The `.dmg` is built for **Apple silicon only**. There is no Intel (x86-64) build; on an Intel Mac use `pipx install quantized-lab` instead.
- The build is **unsigned**, so the first launch is blocked by Gatekeeper. Right-click the app and choose **Open** (then confirm) the first time.

See [[Installation]].

## "UI not built" or a blank page after installing from source

The server serves a built UI bundle. A wheel built without it ships without a UI, and a bare checkout has none. Build the frontend first:

```bash
cd frontend && npm ci && npm run build      # then: uv build, or run qz
```

Or double-click the `run` launcher (`run.cmd` on Windows, `run.command` on macOS; first time right-click, Open), which builds on first use. A normal `pip` / `pipx` install already includes the UI.

## `qz --desktop` says it needs pywebview

The native window is an optional extra:

```bash
pip install "quantized-lab[desktop]"      # or: pipx install "quantized-lab[desktop]"
```

Everything else works without it. In the desktop window, "Copy figure" uses the browser clipboard path unless you opt in to the Windows-only native vector clipboard with `QZ_WIN_CLIPBOARD=1`; the installed Tauri app does not have that path.

## A project (`.dwk`) will not open: "written by a newer Quantized"

Project files are versioned. An older build refuses a file that uses features it does not know, rather than silently dropping them. Update to the version that saved it ([Releases](https://github.com/pquarterman17/quantized/releases)). The changelog notes the project file version each release reads and writes. `quantized.api.read_workspace` refuses the same files, naming both versions.

## An Origin project opened only partly

Origin's file formats are decoded without Origin, and a book the reader cannot fully decode is reported, not guessed. Run the batch converter to see exactly what was lost:

```bash
qz convert legacy.opj --to csv --out out/
```

Read the summary lines and `out/convert-report.json`: each book is listed with its outputs and problems. A book that was not fully decoded is skipped, and the exit status is 1. `--allow-partial` writes it anyway, still reported. See [[Origin Interop|Origin-Interop]].

## An `.ogs` script imports no rows in Origin

Known issue: the exported script names its CSV by a relative file name,
which Origin does not resolve against the script's folder. Before running
it, edit the `impASC fname:=` line to the CSV's full path. (The graph the
script builds is always a scatter plot.)

## A file I convert or export already exists

Nothing is overwritten by default and no output is ever written over an input. Use `--overwrite` (CLI) or `overwrite=True` (API), or choose a new output folder.

## An optional feature says an extra is missing

Some features need extras (`stats`, `wavelets`, `bumps`, `office`, `client`, `desktop`); the message names the one to install, for example `pip install "quantized-lab[stats]"`. The desktop installers already include `stats`, `wavelets`, `bumps` and `office`. See [[Installation]].

## A plugin is not showing up

Plugins load once at startup. Run `qz plugin list` to see its status and any error, and restart the app after adding one. See [[Plugins]].

## Still stuck

Open an issue at <https://github.com/pquarterman17/quantized/issues>. Include the output of **Help ▸ Copy diagnostics** (it holds shape and settings, not your raw data), your version (`qz --version`), your operating system and how you installed Quantized.
