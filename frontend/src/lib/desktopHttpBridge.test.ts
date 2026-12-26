// The desktop shells' bridge: that it covers every `DesktopBridgeApi` method, what
// each sends, how its failures look to the callers, and when `api()` uses it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import bridgeSource from "./desktopBridge.ts?raw";
import {
  api,
  CANCELLED,
  hasDesktopShell,
  openFiles,
  openProject,
  packPreview,
  packStart,
  packStatus,
  pathState,
  pickNativeDirectory,
  pickPackDestination,
  pickRelinkDirectory,
  DIALOG_FAILED,
  pickSaveDestination,
  probe,
  saveProjectTo,
  shellKind,
} from "./desktopBridge";
import { nativeClipboardReady, primeNativeClipboard } from "./desktopClipboard";
import { httpDesktopBridge } from "./desktopHttpBridge";
import { createDesktopLockProvider } from "./desktopLockProvider";
import { useToasts } from "../store/toasts";
import { shellCookie } from "../test/fakeShell";

/** The method names declared in `interface <name> { ... }`. */
function members(source: string, name: string): string[] {
  const body = new RegExp(`interface ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(source)?.[1] ?? "";
  return [...body.matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]);
}

const attach = (cookie = `${shellCookie()}=tauri`): void => {
  document.cookie = cookie;
};
const detach = (): void => {
  for (const c of document.cookie.split("; ")) if (c) document.cookie = `${c.split("=")[0]}=; Max-Age=0`;
};

interface Sent {
  url: string;
  init: RequestInit;
}
let sent: Sent[] = [];
let respond: () => Response | Promise<Response> = () => new Response("{}");

beforeEach(() => {
  detach();
  sent = [];
  respond = () => new Response("{}");
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return Promise.resolve(respond());
  });
  useToasts.setState({ toasts: [] });
});
afterEach(() => {
  detach();
  vi.unstubAllGlobals();
});

describe("coverage", () => {
  it("has exactly the DesktopBridgeApi methods", () => {
    const declared = members(bridgeSource, "DesktopBridgeApi");
    expect(declared.length).toBeGreaterThan(20);
    expect(Object.keys(httpDesktopBridge).sort()).toEqual([...declared].sort());
  });

  it("never asks the installed app for a native clipboard", async () => {
    attach();
    expect(await primeNativeClipboard()).toBe(false);
    expect(nativeClipboardReady()).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe("request shapes", () => {
  type Args = unknown[];
  const BARE: [keyof typeof httpDesktopBridge][] = [
    ["probe"],
    ["clipboard_probe"],
    ["revoke_relink_dir"],
    ["forget_picked_project"],
    ["pack_status"],
    ["pack_cancel"],
    ["pack_reset"],
  ];
  const JSON_BODIES: [keyof typeof httpDesktopBridge, Args, Record<string, unknown>][] = [
    ["pick_files", ["/d", false], { directory: "/d", multiple: false }],
    ["pick_files", [], { directory: "", multiple: true }],
    ["pick_directory", ["/d"], { directory: "/d" }],
    ["pick_relink_directory", [], { directory: "" }],
    ["path_status", ["/p"], { path: "/p" }],
    ["save_file_dialog", ["w.dwk", "/d"], { suggested_name: "w.dwk", directory: "/d" }],
    ["open_project_file", ["/d"], { directory: "/d" }],
    ["open_project_file", ["/d", true], { directory: "/d", append: true }],
    ["open_project_file", ["/d", false, true], { directory: "/d", data: true }],
    ["read_project_file", ["/p"], { path: "/p" }],
    ["open_picked_project", ["/p"], { path: "/p" }],
    ["probe_source", ["/p"], { path: "/p" }],
    ["grant_source_paths", [["/a", "/b"]], { paths: ["/a", "/b"] }],
    ["project_lock_acquire", ["/p"], { path: "/p" }],
    ["project_lock_read", ["/p"], { path: "/p" }],
    ["project_lock_refresh", ["/p", "t"], { path: "/p", token: "t" }],
    ["project_lock_takeover", ["/p", "t"], { path: "/p", expected_token: "t" }],
    ["project_lock_release", ["/p", "t"], { path: "/p", token: "t" }],
    ["pick_pack_destination", [], { directory: "" }],
    ["pick_figure_file", [{ fmt: "pdf", name: "g", graph: "k", project_path: "", source_path: "/d.csv" }], { fmt: "pdf", name: "g", graph: "k", project_path: "", source_path: "/d.csv" }],
  ];
  const MULTIPART: [keyof typeof httpDesktopBridge, Args, Record<string, unknown>][] = [
    ["write_project_file", ["/p.dwk", "{µ}\r\n", "tok", true], { path: "/p.dwk", lock_token: "tok", quick: true }],
    ["pack_preview", ["{µ}\r\n", "proj", "/dest"], { project_name: "proj", destination_parent: "/dest" }],
    ["pack_start", ["tok", "{µ}\r\n", true], { token: "tok", include_flagged: true }],
  ];
  const call = (name: keyof typeof httpDesktopBridge, args: Args) =>
    (httpDesktopBridge[name] as (...a: unknown[]) => Promise<unknown>)(...args);
  const only = (name: string): RequestInit => {
    expect(sent.map((s) => s.url)).toEqual([`/api/desktop/${name}`]);
    expect(sent[0].init.method).toBe("POST");
    return sent[0].init;
  };

  it("copy_figure_clipboard posts the renders as named file parts", async () => {
    await call("copy_figure_clipboard", ["cG5n", ""]);
    const form = only("copy_figure_clipboard").body as FormData;
    expect([...form.keys()]).toEqual(["png", "svg"]);
    expect(await (form.get("png") as File).text()).toBe("cG5n");
    expect((form.get("svg") as File).name).toBe("figure.svg.b64");
  });

  it("write_figure posts its arguments and the figure's bytes, with no destination", async () => {
    const args = { fmt: "pdf", name: "g", graph: "k", project_path: "/p.dwk", source_path: "", picked: false };
    await call("write_figure", [new Blob(["%PDF-"]), args]);
    const form = only("write_figure").body as FormData;
    expect([...form.keys()]).toEqual(["args", "content"]);
    expect(JSON.parse(form.get("args") as string)).toEqual(args);
    expect(await (form.get("content") as File).text()).toBe("%PDF-");
  });

  it("is exercised for every method", () => {
    const listed = [...BARE, ...JSON_BODIES, ...MULTIPART].map(([name]) => name).concat("copy_figure_clipboard", "write_figure");
    expect([...new Set(listed)].sort()).toEqual(Object.keys(httpDesktopBridge).sort());
  });

  it.each(BARE)("%s posts no body", async (name) => {
    await call(name, []);
    expect(only(name).body).toBeUndefined();
  });

  it.each(JSON_BODIES)("%s posts JSON %#", async (name, args, body) => {
    await call(name, args);
    const init = only(name);
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it.each(MULTIPART)("%s posts an args part and a named file part", async (name, args, body) => {
    await call(name, args);
    const init = only(name);
    expect(init.headers).toBeUndefined(); // the browser writes the boundary
    const form = init.body as FormData;
    expect([...form.keys()]).toEqual(["args", "content"]);
    expect(JSON.parse(form.get("args") as string)).toEqual(body);
    const part = form.get("content") as File;
    expect(part.name).toBe("project.dwk");
    expect(part.size).toBe(new TextEncoder().encode("{µ}\r\n").length);
  });
});

const failing = (status: number, detail = "nope") => () =>
  new Response(JSON.stringify({ detail }), { status });

describe.each([
  ["a 500", failing(500)],
  ["a 404 (bridge switched off)", failing(404)],
  ["a 403", failing(403)],
  [
    "a network error",
    (): Response => {
      throw new TypeError("Failed to fetch");
    },
  ],
])("%s reads as a rejected bridge call", (_, failure) => {
  beforeEach(() => {
    attach();
    respond = failure;
  });

  it("to each class of caller", async () => {
    expect(await openFiles()).toBeNull(); // browser picker
    expect(await openProject()).toBeNull(); // browser picker
    // Not "no bridge": that read as a browser tab, downloaded a copy and said "saved".
    expect(await pickSaveDestination("w.dwk")).toBe(DIALOG_FAILED);
    expect(await saveProjectTo("/p.dwk", "{}", "t")).toBeNull(); // save failed
    expect(await pathState("/p")).toBe("unknown");
    expect(await pickNativeDirectory()).toBeNull();
    expect(await pickRelinkDirectory()).toHaveProperty("error");
    expect(await pickPackDestination()).toBeNull();
    expect(await packPreview("{}", "p", "/d")).toBeNull();
    expect(await packStart("t", "{}")).toBeNull();
    expect(await packStatus()).toBeNull();
    expect((await probe()).available).toBe(false);
  });

  it("to the lock: unverifiable, never free", async () => {
    const lock = createDesktopLockProvider();
    expect(await lock.tryAcquire("/p.dwk")).toEqual({ acquired: false, record: null, unverifiable: true });
    expect(await lock.release("/p.dwk", "t")).toBe(false);
  });
});

describe("409: another dialog is already open", () => {
  const busy = "another file dialog is already open - finish or cancel it first";
  beforeEach(() => {
    attach();
    respond = failing(409, busy);
  });
  const toasted = () => useToasts.getState().toasts.map((t) => t.msg);

  it("never opens a browser picker, and says so where the caller cannot", async () => {
    expect(await openFiles()).toEqual([]);
    expect(await openProject()).toBe(CANCELLED);
    expect(await pickNativeDirectory()).toBeNull();
    expect(toasted()).toEqual([busy, busy, busy]);
  });

  it("is a named failure, not a cancel, where the caller shows it", async () => {
    expect(await pickSaveDestination("w.dwk")).toEqual({ refused: busy });
    expect(await pickRelinkDirectory()).toEqual({ error: busy });
    expect(await pickPackDestination()).toEqual({ error: busy });
    expect(toasted()).toEqual([]);
  });
});

describe("shell detection", () => {
  it("has no shell without the cookie", () => {
    expect(api()).toBeNull();
    expect(hasDesktopShell()).toBe(false);
  });

  it("has one, synchronously, with this port's cookie", () => {
    attach();
    expect(hasDesktopShell()).toBe(true);
  });

  it.each([`qz_shell_1=tauri`, `xqz_shell_${location.port || "80"}=tauri`, `${shellCookie()}=other`])(
    "ignores %s",
    (cookie) => {
      attach(cookie);
      expect(hasDesktopShell()).toBe(false);
    },
  );

  it("has one in the qz --desktop window too", () => {
    attach(`${shellCookie()}=pywebview`);
    expect(shellKind()).toBe("pywebview");
    expect(hasDesktopShell()).toBe(true);
  });

  it("ignores window.pywebview: there is one path, over HTTP", () => {
    (globalThis as { pywebview?: unknown }).pywebview = { api: { probe: () => null } };
    try {
      expect(api()).toBeNull();
    } finally {
      delete (globalThis as { pywebview?: unknown }).pywebview;
    }
  });

  it("?bridge=0 turns the shell off whatever the cookie says", () => {
    attach(`${shellCookie()}=pywebview`);
    history.replaceState(null, "", "/?view=calc&bridge=0");
    try {
      expect(shellKind()).toBeNull();
      expect(api()).toBeNull();
    } finally {
      history.replaceState(null, "", "/");
    }
    expect(hasDesktopShell()).toBe(true);
  });

  it("reports the shell's own name from the probe", async () => {
    attach();
    respond = () => new Response(JSON.stringify({ shell: "tauri", canPickFiles: true }));
    expect((await probe()).shell).toBe("tauri");
  });
});
