// Put a fake `DesktopBridgeApi` behind the desktop shell: the shell cookie, and
// a fake server that hands each `/api/desktop/<method>` route back to the fake,
// so a bridge consumer's specs run through the real HTTP adapter
// (lib/desktopHttpBridge.ts). A method the fake lacks answers 404, as a server
// without that route would.

import { vi } from "vitest";

type FakeApi = Record<string, ((...args: never[]) => Promise<unknown>) | undefined>;

/** Route body back into the bridge method's argument order. */
const ARGS: Record<string, readonly string[]> = {
  copy_figure_clipboard: ["png", "svg"],
  pick_files: ["directory", "multiple"],
  pick_directory: ["directory"],
  pick_relink_directory: ["directory"],
  path_status: ["path"],
  save_file_dialog: ["suggested_name", "directory"],
  write_project_file: ["path", "content", "lock_token", "quick"],
  open_project_file: ["directory", "append", "data"],
  read_project_file: ["path"],
  open_picked_project: ["path"],
  probe_source: ["path"],
  grant_source_paths: ["paths"],
  project_lock_acquire: ["path"],
  project_lock_read: ["path"],
  project_lock_refresh: ["path", "token"],
  project_lock_takeover: ["path", "expected_token"],
  project_lock_release: ["path", "token"],
  pick_pack_destination: ["directory"],
  pack_preview: ["content", "project_name", "destination_parent"],
  pack_start: ["token", "content", "include_flagged"],
};

export const shellCookie = (port = location.port || "80"): string => `qz_shell_${port}`;

const realFetch = globalThis.fetch;
let stubbed = false;

async function answer(api: FakeApi, method: string, init: RequestInit): Promise<Response> {
  const fn = api[method] as ((...args: unknown[]) => Promise<unknown>) | undefined;
  if (!fn) return new Response(JSON.stringify({ detail: "Not Found" }), { status: 404 });
  const body: Record<string, unknown> = {};
  if (init.body instanceof FormData) {
    for (const [name, part] of init.body.entries()) {
      if (name === "args") Object.assign(body, JSON.parse(String(part)));
      else body[name] = await (part as File).text();
    }
  } else if (typeof init.body === "string") Object.assign(body, JSON.parse(init.body));
  try {
    const out = await fn(...(ARGS[method] ?? []).map((k) => body[k]));
    return new Response(JSON.stringify(out ?? null), { status: 200 });
  } catch (e) {
    // The message only, never the error object: no stack reaches the body.
    const detail = e instanceof Error ? `${e.name}: ${e.message}` : "shell method failed";
    return new Response(JSON.stringify({ detail }), { status: 500 });
  }
}

/** Attach `api` as the desktop shell's bridge; `null` detaches it. */
export function setShell(api: object | null, name: "tauri" | "pywebview" = "tauri"): void {
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  if (stubbed) {
    globalThis.fetch = realFetch;
    stubbed = false;
  }
  if (api === null) return;
  document.cookie = `${shellCookie()}=${name}`;
  const before = globalThis.fetch;
  stubbed = true;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = /^\/api\/desktop\/(\w+)$/.exec(String(input))?.[1];
    if (method === undefined) return before(input, init);
    return answer(api as FakeApi, method, init ?? {});
  }) as typeof fetch;
}
