// Put one fake `PyWebviewApi` behind either shell, so a bridge consumer's
// specs run against both implementations: pywebview's injected object, or the
// HTTP adapter (lib/desktopHttpBridge.ts) talking to a fake server that hands
// each route back to the same fake. A method the fake lacks answers 404, as a
// server without that route would.

import { vi } from "vitest";

export const SHELL_KINDS = ["pywebview", "http"] as const;
export type ShellKind = (typeof SHELL_KINDS)[number];

type FakeApi = Record<string, ((...args: never[]) => Promise<unknown>) | undefined>;

/** Route body back into the bridge method's argument order. */
const ARGS: Record<string, readonly string[]> = {
  pick_files: ["directory", "multiple"],
  pick_directory: ["directory"],
  pick_relink_directory: ["directory"],
  path_status: ["path"],
  save_file_dialog: ["suggested_name", "directory"],
  write_project_file: ["path", "content", "lock_token", "quick"],
  open_project_file: ["directory"],
  read_project_file: ["path"],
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
  let body: Record<string, unknown> = {};
  if (init.body instanceof FormData) {
    const content = init.body.get("content") as File;
    body = { ...(JSON.parse(String(init.body.get("args"))) as object), content: await content.text() };
  } else if (typeof init.body === "string") body = JSON.parse(init.body) as Record<string, unknown>;
  try {
    const out = await fn(...(ARGS[method] ?? []).map((k) => body[k]));
    return new Response(JSON.stringify(out ?? null), { status: 200 });
  } catch (e) {
    // The message only, never the error object: no stack reaches the body.
    const detail = e instanceof Error ? `${e.name}: ${e.message}` : "shell method failed";
    return new Response(JSON.stringify({ detail }), { status: 500 });
  }
}

/** Attach `api` as the shell of the given kind; `null` detaches both. */
export function setShellOf(kind: ShellKind, api: object | null): void {
  const g = globalThis as { pywebview?: { api?: object } };
  delete g.pywebview;
  document.cookie = `${shellCookie()}=; Max-Age=0`;
  if (stubbed) {
    globalThis.fetch = realFetch;
    stubbed = false;
  }
  if (api === null) return;
  if (kind === "pywebview") {
    g.pywebview = { api };
    return;
  }
  document.cookie = `${shellCookie()}=tauri`;
  const before = globalThis.fetch;
  stubbed = true;
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = /^\/api\/desktop\/(\w+)$/.exec(String(input))?.[1];
    if (method === undefined) return before(input, init);
    return answer(api as FakeApi, method, init ?? {});
  }) as typeof fetch;
}
