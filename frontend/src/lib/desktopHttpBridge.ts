// The desktop shells' half of `DesktopBridgeApi`: each method is
// `POST /api/desktop/<method>` to the Python `DesktopApi`, returning its dict
// (quantized/routes/desktop_bridge.py, desktop_pack.py, desktop_clipboard.py;
// docs/api_auth.md). The installed app and `qz --desktop` are the same here.
//
// Lazy: lib/desktopBridge.ts's `api()` imports it on the first native call.
//
// A non-2xx answer or a network error throws, so every caller's catch path
// applies. The one exception is 409, "another dialog is already open".
// Rejecting would read as "no usable bridge" and open a browser file picker on
// top of the native dialog, so the dialog methods answer with their own error
// dict instead. Where the caller shows `error` (save, relink, pack) it is
// shown there; where the caller reads that dict as a cancel (open files, open
// project, pick folder) the message is toasted here, so it is never taken for
// the user cancelling.
//
// The token cookie and `Origin` go with every same-origin POST on their own.
// The clipboard routes exist only where the shell has a native clipboard
// (Windows `qz --desktop`, opted in); elsewhere they answer 404.

import { toast } from "../store/toasts";
import { ensureOk, HttpError } from "./api/http";
import type { DesktopBridgeApi } from "./desktopBridge";

type Out = Record<string, unknown>;

async function post(method: string, init: RequestInit = {}): Promise<Out> {
  const res = await fetch(`/api/desktop/${method}`, { method: "POST", ...init });
  return (await (await ensureOk(res)).json()) as Out;
}

// The route models refuse unknown keys and do not coerce (BridgeBody).
const json = (method: string, body: Out): Promise<Out> =>
  post(method, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** A project travels as a file part, never JSON-escaped. The filename matters:
 *  without one the server reads it as a form field, capped at 1 MB. */
function multipart(method: string, args: Out, content: string): Promise<Out> {
  const form = new FormData();
  form.append("args", JSON.stringify(args));
  form.append("content", new Blob([content], { type: "application/json" }), "project.dwk");
  return post(method, { body: form });
}

/** Renders travel as file parts too (same 1 MB field cap). */
function figure(pngB64: string, svgB64: string): Promise<Out> {
  const form = new FormData();
  form.append("png", new Blob([pngB64]), "figure.png.b64");
  form.append("svg", new Blob([svgB64]), "figure.svg.b64");
  return post("copy_figure_clipboard", { body: form });
}

async function dialog(method: string, body: Out, busy: Out, announce = false): Promise<Out> {
  try {
    return await json(method, body);
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 409) throw e;
    if (announce) toast(e.message, "danger");
    return { ...busy, error: e.message };
  }
}

/** `Required`: a method added to `DesktopBridgeApi` without one here fails `tsc`. */
export const httpDesktopBridge: Required<DesktopBridgeApi> = {
  probe: () => post("probe"),
  clipboard_probe: () => post("clipboard_probe"),
  copy_figure_clipboard: figure,
  pick_files: (directory = "", multiple = true) =>
    dialog("pick_files", { directory, multiple }, { paths: [] }, true),
  pick_directory: (directory = "") => dialog("pick_directory", { directory }, { path: null }, true),
  pick_relink_directory: (directory = "") => dialog("pick_relink_directory", { directory }, { path: null }),
  revoke_relink_dir: () => post("revoke_relink_dir"),
  path_status: (path) => json("path_status", { path }),
  save_file_dialog: (suggestedName = "", directory = "") =>
    dialog("save_file_dialog", { suggested_name: suggestedName, directory }, { path: null }),
  write_project_file: (path, content, lockToken = "", quick = false) =>
    multipart("write_project_file", { path, lock_token: lockToken, quick }, content),
  open_project_file: (directory = "", append = false, data = false) =>
    dialog("open_project_file", { directory, ...(append ? { append } : {}), ...(data ? { data } : {}) }, { path: null }, true),
  read_project_file: (path) => json("read_project_file", { path }),
  open_picked_project: (path) => json("open_picked_project", { path }),
  forget_picked_project: () => post("forget_picked_project"),
  probe_source: (path) => json("probe_source", { path }),
  grant_source_paths: (paths) => json("grant_source_paths", { paths }),
  project_lock_acquire: (path) => json("project_lock_acquire", { path }),
  project_lock_read: (path) => json("project_lock_read", { path }),
  project_lock_refresh: (path, token) => json("project_lock_refresh", { path, token }),
  project_lock_takeover: (path, expectedToken) =>
    json("project_lock_takeover", { path, expected_token: expectedToken }),
  project_lock_release: (path, token) => json("project_lock_release", { path, token }),
  pick_pack_destination: (directory = "") => dialog("pick_pack_destination", { directory }, { path: null }),
  pack_preview: (content, projectName, destinationParent) =>
    multipart("pack_preview", { project_name: projectName, destination_parent: destinationParent }, content),
  pack_start: (token, content, includeFlagged = false) =>
    multipart("pack_start", { token, include_flagged: includeFlagged }, content),
  pack_status: () => post("pack_status"),
  pack_cancel: () => post("pack_cancel"),
  pack_reset: () => post("pack_reset"),
  pick_figure_file: (about) => dialog("pick_figure_file", { ...about }, { path: null }),
  write_figure: (figure, args) => {
    const form = new FormData();
    form.append("args", JSON.stringify(args));
    form.append("content", figure, "figure");
    return post("write_figure", { body: form });
  },
};
