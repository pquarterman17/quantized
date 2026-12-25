# Desktop: the installed app and `qz --desktop`

Both desktop shells, the installed app (Tauri) and `qz --desktop` (a pywebview
window), give the page the same native file features:

- native Open, Save and folder dialogs;
- real source paths, so **Re-import** needs no second pick;
- **Save** writes back to the same project file (Save As picks a new one), from
  the first Ctrl+S after opening it. It asks where to save when another program
  changed the file or it cannot be written, and is refused while another window
  holds the project. A file you imported data from is never saved over. That
  protection is complete only in the desktop app: a browser tab empties a file as
  soon as you choose it in its Save picker, before the app can refuse it, so pick
  a new name there. An appended workspace is protected until the app is closed;
- Recent projects reopen by path (after a restart, the app asks you to choose
  the file once, because consent to read a path lasts one launch);
- relink with **Browse**, project locks between instances, and **Pack project**.

There is one code path: the page calls the local Python server over HTTP
([api_auth.md](api_auth.md#4-desktop-bridge-over-http)), and the shell only
shows the dialog and holds back a close.

## The installed app

What it still lacks:

- the native vector clipboard (below);
- a file dragged onto the window is read as a copy, with no source path.

A dialog asked for from a popped-out window opens on the main window.

### Closing with unsaved changes

Closing the main window (its close button, **Quit** in the tray menu, the
macOS Quit command, or **Update & Restart**) asks **Save changes to …?** with
**Save**, **Don't save** and **Cancel** when:

- a named project has changed since it was last saved; or
- a workspace never saved to a file has changed since it was restored or
  opened. Selecting another dataset or moving a plot window counts as a change.

**Save** is the ordinary Save (Save As for an unnamed workspace). If it fails or
you cancel its dialog, the app stays open. **Don't save** does what closing a
browser tab does: the autosave is written and kept, so the next launch can still
offer the unsaved work. The project file is not touched.

Preferences ▸ General ▸ "Warn before closing with unsaved changes" turns the
question off. It never appears for DiraCulator, for popped-out windows, on the
loading screen, or with no dataset in an unnamed workspace (project notes typed
there are not kept). `qz --desktop` asks the same question when its window is
closed (no tray and no updater there).

If the page does not answer within about three seconds, the app asks
**Quantized is not responding. Close anyway?** instead, so a stuck page cannot
hold the window open.

An update is downloaded first and the question comes just before it installs.
Cancel keeps the app open, and the update is offered again at the next launch.

Shutting down or logging off the computer is not covered, and on macOS neither
is **Quit** from the Dock.

### Turning the native features off

Set the environment variable `QZ_NATIVE_BRIDGE=0` and start the app again (on
Windows: `setx QZ_NATIVE_BRIDGE 0`, then quit and reopen it). Either shell then
behaves like a browser tab: files are picked with the browser's picker, saves
are downloads and there is no close question. Unset the variable to turn them
back on.

## Desktop window (`qz --desktop`)

`uv run qz --desktop` (or `pip install quantized-lab[desktop]` then
`qz --desktop`) opens the app in a native pywebview window instead of a
browser tab.

Two cases open a window without the native features, behaving like a browser
tab:

- a Quantized server with the same token already holds the port: the window
  reuses it, and `qz` prints a note;
- `--host` reaches beyond this machine (`--allow-remote`).

Downloads (exports, and Save in a window without the native features) are
allowed in this window; on Linux they open a Save dialog.

On Linux the pywebview window needs a UTF-8 locale other than `C`.

## Vector "Copy figure" into Word and PowerPoint (Windows, opt-in)

In a browser, **Copy figure** puts a 300-DPI PNG on the clipboard, plus an SVG
where the browser accepts one. The success message always says which one went
("as vector (SVG) + PNG" or "as a 300-DPI PNG (not vector)").

On Windows the desktop window can instead write the clipboard natively, like
Origin's *Copy Page*. It puts three formats on the clipboard in one go:

- the figure as SVG with every glyph as an outline (the registered
  `image/svg+xml` format; Microsoft 365 Word and PowerPoint paste it as a
  scalable, ungroupable graphic);
- the 300-DPI PNG (`PNG`), which older Office pastes instead;
- a bitmap (`CF_DIB`) for apps that read neither.

There is no EMF: no permissively licensed EMF writer exists, so Office 2016
and older paste the PNG. Both renders come from the same renderer as
**File ▸ Export**, so the paste matches an export.

This path is **off by default** until it has been checked on real Windows +
Office. To turn it on:

1. Install the desktop extra on Windows (`pip install quantized-lab[desktop]`
   brings pywin32 with it).
2. Set `QZ_WIN_CLIPBOARD=1` before launching, e.g. in PowerShell:
   `$env:QZ_WIN_CLIPBOARD = "1"; qz --desktop`.

The setting is read when the window opens. Without it (or on macOS/Linux) the
desktop window uses the browser clipboard path described above.

**Only the pywebview window (`qz --desktop`) has this path, not the installed
Windows app.** The two clipboard routes exist only for that shell on Windows
with the flag set. The installed app's sidecar is built with
`uv sync --group bundle` and no `desktop` extra
(`.github/workflows/release.yml`), so pywin32 is not in it either. There, Copy
figure uses the browser clipboard path, whatever `QZ_WIN_CLIPBOARD` says.

### Smoke test (owner, once, before making it default-on)

With the flag set, open a dataset, right-click the plot and choose
**Copy figure**; the message must read "copied … as vector (SVG) + PNG".
Paste into Microsoft 365 PowerPoint: the figure must arrive as a graphic that
stays sharp at 400 % zoom and offers *Graphics Format ▸ Convert to Shape*.
Paste into Word: same. Paste into Paint: a bitmap appears at the right size.
Then repeat **Copy figure (vector)** on a statistics plot. Finally copy while
another program holds the clipboard open (e.g. a clipboard manager mid-paste)
and confirm a "copy failed: …" message rather than silence. Record the Office
build and the result in `plans/FUTURE_SCOPE.md` under the vector-clipboard
item.
