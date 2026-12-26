# Local API token, CSP and body limits

The Quantized server listens on loopback only. Loopback alone does not keep
other callers out. Any local process, or any other user on a shared machine,
could call `/api/*`, for example `/api/parsers/import` on a file in the server
user's home. Three protections close that gap. They live in
`src/quantized/auth.py`, `web_guard.py` and `body_limit.py`.

## 1. API token

Each launch has a random token (`secrets.token_urlsafe(32)`, 256 bits). Every
`/api` route needs it, and so do the `/api/ws` WebSocket and the generated schema
pages (`/openapi.json`, `/docs`, `/redoc`). The only exempt paths are:

- `/api/health`, which the launchers and the e2e harness poll before the app
  is open (see "A port that is already taken" below).
- CORS preflights (`OPTIONS` with `Access-Control-Request-Method`), which
  never carry credentials.
- The static SPA assets, which hold no secrets.

A request without the token gets `401 {"detail": "missing or invalid API
token"}`. A WebSocket without it is closed with code 1008. Every comparison
uses `hmac.compare_digest`.

### How the browser gets it

The launcher opens a **launch URL** that carries the token once:
`http://127.0.0.1:8000/?token=…`. The index sets this cookie:

```
qz_token_<port>=<token>; HttpOnly; SameSite=Strict; Path=/
```

It then sends the page on to the same URL without the token. It does this
with a zero-delay meta refresh, not a `303` redirect. When the launch URL is
opened from another site (the Tauri splash on `tauri.localhost`, or a link on
some other page), Chromium withholds a `SameSite=Strict` cookie from every
request in that redirect chain, so a `303` would land on the locked page.
This was measured. The refresh is a new navigation started by the server's
own page, so the cookie goes with it.

From then on, the page's own requests carry the cookie automatically, and
page scripts cannot read it. The port is part of the cookie name because
cookies are scoped by host, not port. Without it, two servers (8000 plus an
ephemeral fallback) would overwrite each other's cookie in the same browser.

The index sets the cookie **only** for a request that already presents the
token. A request to `/` with neither the token nor the cookie gets a short
401 page asking for the launch link. If the cookie went to any request for
`/`, any local process could fetch it, and the token would protect nothing.

| Run mode | What opens the launch URL |
|---|---|
| `qz` | The browser tab that qz opens. qz also prints the URL. |
| `qz --no-browser` | Nothing. Open the printed `[qz] quantized -> …` URL yourself. |
| `qz --desktop` | The pywebview window loads the launch URL of the server its own process started. It never uses a server that is already running. |
| Tauri shell | The shell generates the token, passes it to the sidecar as `QZ_API_TOKEN`, and navigates to the launch URL. It never adopts a server that is already running, because it cannot know that server's token. |
| `qz --dev` | See below. |

### A port that is already taken

The launch URL carries the token. So `qz` sends neither to a server it is not
itself holding the port for until that server proves it has the same token.
The launcher sends a random nonce in `X-Quantized-Challenge` to `/api/health`,
and the server answers `proof`, an HMAC-SHA256 under its token of the nonce and
the address and port the request arrived on. The token itself is not sent.

- `qz` and `qz convert --gui` open the browser only after a valid proof (their
  own server gives one once it is up).
- With an explicit `--port` that something else holds, they exit without
  printing the link.
- `qz --desktop` always serves its own window (`desktop_window_process.py`):
  the native bridge lives in the serving process, so a window on another
  launch's server would have none. When the default port is taken it starts on
  a free port and says so in one line; an explicit `--port` that is taken is an
  error, said before the slow imports. A page still honours `bridge=0` in its
  URL (the parameter can only turn the bridge off), but no launcher sets it.

`/api/health` is public, so anyone on the machine can ask for a proof. This
reveals nothing about a random token; a hand-chosen `QZ_API_TOKEN` must be
random for the same reason.

A bookmark to `http://127.0.0.1:8000/` works for as long as the browser
keeps the session cookie for that server. A new launch has a new token, so
use the new launch URL.

### `qz --dev` (Vite HMR)

In dev mode, Vite serves the index on `127.0.0.1:5173` and proxies `/api` (HTTP and
WebSocket) to the backend. The backend therefore never serves the index, so
qz opens a dev-only bootstrap route instead:

```
http://127.0.0.1:5173/api/auth/bootstrap?token=…
```

Vite proxies this request to the backend. The backend checks the token, sets
the cookie, and redirects to `/` on the Vite origin. The cookie lands on
`127.0.0.1` because the browser made the request to `127.0.0.1:5173`, and
Vite forwards it on every proxied `/api` call. The route exists only when
`QZ_DEV_VITE_PORT` is set, which only `qz --dev` does. Everywhere else it
returns 401 like any other unauthenticated `/api` path.

That link points at the Vite port, not the API port, so the API's proof cannot
vouch for it: whatever held `:5173` could relay the challenge to the real API.
Instead `qz --dev` trusts only its own Vite child, on one exact address. It
refuses to start when `:5173` is already in use and runs Vite with
`--host 127.0.0.1 --strictPort`. It prints and opens the link only after that
child's own output reports `Local: http://127.0.0.1:5173/` and the API on
`127.0.0.1` (where Vite's proxy sends the link) has proved it holds the token.
If Vite exits first, no link is printed and no browser opens. The link and the
admitted dev origin name `127.0.0.1`, not `localhost`, which a browser may
resolve to `::1`, where a different process can listen.

The token is exported as `QZ_API_TOKEN` before uvicorn starts. The `--reload`
subprocess inherits it, so a backend reload keeps the token the browser
already holds.

### Scripts and other programmatic callers

To call the API from a script, set `QZ_API_TOKEN` before you launch the
server. qz uses that value instead of generating one. Give the same variable
to your script:

```bash
export QZ_API_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
qz --no-browser &
python my_script.py   # quantized.client.QuantizedClient reads QZ_API_TOKEN
curl -H "X-Quantized-Token: $QZ_API_TOKEN" http://127.0.0.1:8000/api/fitting/models
```

- `QuantizedClient` reads `QZ_API_TOKEN`, or takes `token=…`, and sends it
  as the `X-Quantized-Token` header. A 401 names the variable to set.
- A user-supplied token must be at least 32 characters from `A-Z a-z 0-9 . _ ~ -`.
  qz refuses to start with a shorter or unsafe one.
- The environment variable was chosen over a token file because it is the
  simplest secure channel. It is readable only by processes of the same user
  (and by root), it needs no file permissions to get right on every OS, and
  it leaves nothing stale on disk.
- Other pages cannot set the custom header cross-site. Doing so needs a CORS
  preflight, and CORS admits only the `qz --dev` Vite origin.

In-repo callers:

- The FastAPI `TestClient`s in `tests/` are authenticated once, in
  `tests/conftest.py`. Every client sends its app's token in the header.
  `tests/test_api_auth.py` removes the header to test refusals.
- The e2e harness (`frontend/e2e/playwright.config.ts`) sets `QZ_API_TOKEN`
  for its webServer and workers, and `gotoApp` opens the launch URL. If you
  reuse an e2e server that is already running, start it with the same
  variable.
- `tools/bench/*` (through `envelope-lib.mjs`) and
  `tools/visual/origin_figures.mjs` export a token before they spawn `qz`.

## 2. Content-Security-Policy

Every non-API response, including the SPA index, carries this header:

```
default-src 'self'; script-src 'self'; object-src 'none';
frame-ancestors 'none'; base-uri 'self';
style-src 'self'; style-src-attr 'unsafe-inline';
img-src 'self' data:; font-src 'self' data:;
connect-src 'self'; worker-src 'self'; frame-src 'none'; form-action 'self'
```

The first line is the baseline. Each later directive was added because a
Chromium run of the whole e2e suite reported a `securitypolicyviolation`
without it:

- `style-src-attr 'unsafe-inline'`: KaTeX markup (equation previews) and
  several components use inline `style` attributes. Stylesheets and `<style>`
  elements stay `'self'`-only.
- `img-src data:`: Report, figure and thumbnail previews are `data:` PNGs.
  (`blob:` URLs are used only for downloads, which `img-src` does not
  govern.)
- `font-src data:`: The KaTeX stylesheet inlines a small font as a `data:`
  URI.

`connect-src 'self'` also covers the same-origin `ws:` of `/api/ws`. The app
embeds no frames, and no form posts anywhere but its own origin.

Every response also carries `X-Content-Type-Options: nosniff` and
`Referrer-Policy: no-referrer`; non-API responses add
`Cross-Origin-Opener-Policy: same-origin`. An API response of a type a browser
renders as a document (HTML, SVG, XML: exported figures and reports, built
from user data) carries `default-src 'none'` with `sandbox`, so nothing in it
runs. The two pages the request guard writes itself (the `qz --dev` launch
page and the locked page) hold no user data and keep the app policy; the
launch page's refresh would not run in a sandboxed document. PDFs and data
responses carry no CSP, so the browser's PDF viewer keeps working.

The Vite server of `qz --dev` serves its own HTML without this policy (hot
reload needs inline script); it is a developer mode only.

`frontend/e2e/specs/csp-auth.spec.ts` loads the app,
imports, plots and typesets an equation, and fails on any violation.

`src-tauri/tauri.conf.json` sets the same policy for the assets the shell
bundles (the `loading.html` splash). That splash has no inline script or
style. The live app inside the Tauri window comes from the server, so the
server's header applies to it.

## 3. Request body limits

`BodyLimitMiddleware` enforces the caps while the body streams in, not after
Starlette has buffered or spooled it:

| Content-Type | Cap | Why |
|---|---|---|
| `multipart/form-data` | 512 MiB + 1 MiB | The per-file upload cap (`routes/_uploadstream.py`, sized from the instrument corpus), plus room for boundaries. |
| anything else (JSON, raw bodies) | 256 MiB | The largest measured JSON is a 188 MB workspace and a 78 MB plot payload (`docs/performance_envelope.md`). The workbook-transfer body is capped at 128 MB by its store. |

- A declared `Content-Length` over the cap is refused before any body byte is
  read.
- A chunked body is counted as it arrives and refused once it passes the cap.

Both cases return `413 {"detail": "request body too large (limit N bytes)"}`
with `Connection: close`. Unauthenticated requests are refused first, by the
token check, so their size never matters.

## 4. Desktop bridge over HTTP

Both desktop shells give their page the desktop file bridge (`DesktopApi`) as
`POST /api/desktop/<method>`. The bridge is attached in the server process: by
`--shell-channel stdio` for the installed (Tauri) app, and by `qz --desktop`
for its own pywebview window (only when the server binds loopback). In every
other run mode these routes answer 404. Setting `QZ_NATIVE_BRIDGE=0` attaches
no bridge in either shell. No script bridge (`js_api`, Tauri IPC) is exposed to
the page.

The page learns that a bridge is there from a second cookie, set by the same
bootstrap as the token cookie:

```
qz_shell_<port>=tauri|pywebview; SameSite=Strict; Path=/
```

`qz --desktop`'s bridge belongs to its own window, not to every page its
server serves (the server can be shared under one `QZ_API_TOKEN`). That window's
launch URL also carries a per-launch `window_key`, which the bootstrap trades
for an HttpOnly `qz_window_<port>` cookie and strips from the URL. Only a
bootstrap carrying the key sets the marker (others clear it, except a `bridge=0`
page, which ignores it), and the bridge routes answer 403 without that cookie.
The installed app uses no window key: its port and token are its own.

The window key tells cookie stores apart, not windows. Two `qz --desktop`
windows share the webview storage folder but not a server: each has its own
port, so its own `qz_window_<port>` cookie, recent files and autosave.

The marker is not a secret, is readable by the page (no `HttpOnly`) and grants
nothing: it only selects which client the page uses. Its value comes from the
server, never from the URL. A server with no bridge clears it, so a plain `qz`
on a port the installed app used does not leave the page expecting a shell.

A bridge request must pass the Host and token checks above, and must also
carry an `Origin` header that names this server itself: the request's scheme,
the port of the socket it arrived on, and the Host's name (`localhost` and
`127.0.0.1` pair up; `[::1]` only with an `[::1]` Host). A missing Origin,
`null`, another local port and the Tauri shell origins all get 403, which is
stricter than the general guard. Every route is POST, because all loopback
ports are same-site and a no-CORS GET from another port would carry the cookie
and no Origin.

**The consent rule: a route may only ask for a dialog; no route accepts a path
and grants it, except `open_picked_project` for the project the Open dialog just
answered with (below).** A dialog route takes only dialog options (start directory,
suggested name, multiple). The shell shows the dialog (the Tauri shell over the
private pipe, `qz --desktop` through its window, in process),
and consent is granted inside the bridge from what the person picked. Only one
dialog can be open at a time (409 otherwise). If the request goes away, the
dialog stays on screen and its result is dropped.

**Opening a project grants writing that one file** (`desktop_project_open.py`):
the file the person picked in the native Open dialog, if it has a `.dwk`/`.json`
name, is a workspace and was not imported from. `open_project_file` with
`append` reads it as data and grants no write. With `data` (Open…) and no
`append`, a picked project is returned unread with nothing granted;
`open_picked_project` then grants and reads it, only for the path that dialog
answered with and only once. The invariant: **only the latest, not yet declined
pick can be read that way.** A later `open_project_file` drops the pending pick,
and so does `forget_picked_project` (no arguments), which the page calls when the
person answers Cancel or the save did not happen. `read_project_file` grants nothing
for a path the person had not opened or saved here. No save ever writes a file
imported from, or a name that is not a project file's.

**Write consent alone does not overwrite.** A project is written without a new
Save dialog only if this process wrote it before, or the person opened it and
this window then took its lock, and the file still holds what the process last
read or wrote (SHA-256, `desktop_file_identity.py`).
`project_lock_read` then omits `writable`; otherwise it answers
`writable: false` with a `reason` (`not saved here`, `changed on disk`), and
`write_project_file` refuses with the same text. A Save dialog the person just
answered allows one write attempt, whatever its result.

**Figure export** (`desktop_bridge_figure.py`). `write_figure` takes the
rendered bytes, a format, a title and which project and data file the graph is
about; it takes no destination. The invariants:

- A figure is written only into a folder this process already learned from the
  person: that of this graph's earlier export in the same project, else that of
  a project whose write grant it holds, else (a project never saved) that of a
  data file it holds a read grant for. With none, nothing is written and the
  page is told a Save dialog is needed.
- Without a Save dialog a write only creates a new file. It never replaces one.
- A file is replaced only when the person's own Save dialog (`pick_figure_file`)
  confirmed that name; the answer is good for one write of that format. A file
  imported from is never replaced.
- Only the figure formats are written, under their own extension, and only
  bytes that start like one.
- A written figure carries no grant. The memory of export folders is not
  persisted.

This is the one place where a grant on a file (the project, a data file) lets
new files be created beside it.

`write_project_file`, `write_figure` (its `content` is the figure), `pack_preview` and `pack_start` are multipart: an `args` JSON part and
a `content` file part (send it with a filename).

| Attacker | Result |
|---|---|
| A client of a `qz --desktop` server with its own cookie store (a browser tab, another program), with the token | No window key: 403 on every bridge route |
| Script injected in the page | The same bridge methods the page has; it can ask for a dialog but not answer it, and project content it writes cannot gain read access that was never established (below) |
| DNS rebinding | Refused by the Host check; no cookie |
| Another local page or port | Foreign Origin: 403 |
| Another OS user | No token; cannot reach the anonymous pipes |
| Same-user process | Could trigger a dialog, not answer it (process injection is out of scope per SECURITY.md) |

Not served: `attach` (launcher wiring). `clipboard_probe` and
`copy_figure_clipboard` answer 404 except for the `qz --desktop` shell on
Windows with `QZ_WIN_CLIPBOARD=1`; the bytes are checked before the clipboard
is opened.

`POST /api/desktop/window/close_guard`, `close_ack` and `close_decision` are the
page's half of the unsaved-changes question on close. They pass the same gate,
tell the shell's guard (over the private pipe, or in process for
`qz --desktop`), and answer `{"ok": false, "supported": false}` when there is
none (the page then shows nothing). The guard
honours a decision only while it is holding a close the user asked for, so a
script in the page cannot close the app; it could disarm the question, or delay
a close until the "not responding" box.

Close requests are numbered. The shell's `qz:close-requested` event carries
`detail.seq`, a strictly increasing integer, and `close_decision` takes
`{"close": bool, "seq": int}`. The guard honours a decision only if `seq` is
the newest number it sent: an older one, one it never sent, or a notice without
a number is ignored, and the request stays held. A request whose send to the
page failed does not count as sent: the guard goes back to holding the request
before it, or no request number at all when there was none (no decision is
then taken). The route refuses a body without `seq` (422) and tells the shell
nothing. `close_ack` is not numbered.

The one script each shell runs in the page dispatches that DOM event. It is
constant apart from the request's number, an integer the shell formats itself;
nothing from the page or from a file is put into it.

**Declared sources.** `grant_source_paths` and Pack Project may read the
dataset sources a project file names. The paths in a request are only checked
against that set. The invariant, in both shells: **content the page authored in
this process can never make eligible a path that had not already been
established.** When the file being read was written for the page (by
`write_project_file` or `pack_start`, matched by path, filesystem identity or
exact content), or is covered only by a save dialog, a source it names is
eligible only if it is eligible now (read-consented, under a live folder grant,
in the previous declared set, inspected under a relink folder grant while that
project was open, or copied by Pack Project) or was so when that content was
written (a folder grant alone does not count there), so a saved project can be reopened after another. Each write replaces
its write-time record; records are capped. A project file the person opens that
the page did not write declares everything it names. Overwrite protection
always covers every named source. All of this is per process: after a restart,
an earlier file is treated like any other file the person opens
(`desktop_consent_sources.py`).
