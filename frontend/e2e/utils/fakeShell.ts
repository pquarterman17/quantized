// The installed app's native shell, faked: starts its own `qz --shell-channel
// stdio` server and holds the other end of its pipes, as src-tauri does, so a
// spec answers each native dialog with a path of its choosing (the wire format
// is quantized/desktop_shell_channel.py's; tests/shell_fakes.py is its Python
// twin).

import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export interface DialogRequest {
  id: number;
  op: "dialog";
  kind: "open" | "save" | "folder";
  multiple: boolean;
  filename: string;
  directory: string;
}

/** What the page told the shell about closing (src-tauri/src/close_guard.rs). */
export type CloseNotice =
  | { op: "close_guard"; armed: boolean }
  | { op: "close_ack" }
  | { op: "close_decision"; close: boolean; seq: number };

export interface FakeShell {
  /** What the shell does on its close button while the guard is armed: sends
   *  the page a close request with the next number, which it returns. The fake
   *  keeps no guard state: a spec reads the page's answers in `notices`. */
  requestClose: (page: Page) => Promise<number>;
  /** Close-guard notices, in order. */
  notices: CloseNotice[];
  origin: string;
  /** Requests seen so far, answered or not. */
  requests: DialogRequest[];
  /** The next dialog the server asks for. */
  nextDialog: () => Promise<DialogRequest>;
  /** `null` is the user cancelling. */
  reply: (id: number, paths: string[] | null) => void;
  stop: () => Promise<void>;
}

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const address = s.address();
      s.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });

/** `QZ_API_TOKEN` comes from the environment (playwright.config.ts). */
export async function startFakeShell(configDir: string): Promise<FakeShell> {
  const port = await freePort();
  const env = { ...process.env, QZ_CONFIG_DIR: configDir };
  delete (env as Record<string, string | undefined>).QZ_NATIVE_BRIDGE;
  const server = spawn(
    "uv",
    ["run", "--no-sync", "qz", "--no-browser", "--shell-channel", "stdio", "--port", String(port)],
    { cwd: REPO_ROOT, env, stdio: ["pipe", "pipe", "inherit"] },
  );
  const exited = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const requests: DialogRequest[] = [];
  const notices: CloseNotice[] = [];
  let taken = 0;
  let closeRequests = 0;
  let wake: (() => void) | null = null;
  createInterface({ input: server.stdout }).on("line", (line) => {
    const message = JSON.parse(line) as DialogRequest | CloseNotice;
    if (message.op !== "dialog") return void notices.push(message);
    requests.push(message);
    wake?.();
  });

  const origin = `http://127.0.0.1:${port}`;
  const stop = async (): Promise<void> => {
    server.stdin.end(); // what a shell that went away looks like; the server exits
    const timer = setTimeout(() => server.kill(), 15_000);
    await exited;
    clearTimeout(timer);
  };
  const deadline = Date.now() + 90_000;
  for (;;) {
    const up = await fetch(`${origin}/api/health`).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    if (server.exitCode !== null || Date.now() > deadline) {
      await stop();
      throw new Error("the fake shell's server never answered /api/health");
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    origin,
    requests,
    notices,
    requestClose: async (page) => {
      const seq = ++closeRequests;
      // The script close_flow.rs and desktop_pywebview.py evaluate.
      await page.evaluate(
        (n) => void window.dispatchEvent(new CustomEvent("qz:close-requested", { detail: { seq: n } })),
        seq,
      );
      return seq;
    },
    nextDialog: async () => {
      const limit = setTimeout(() => wake?.(), 15_000);
      if (requests.length <= taken) await new Promise<void>((resolve) => (wake = resolve));
      clearTimeout(limit);
      wake = null;
      const request = requests[taken];
      if (!request) throw new Error("no dialog was requested");
      taken += 1;
      return request;
    },
    reply: (id, paths) => void server.stdin.write(`${JSON.stringify({ id, paths })}\n`),
    stop,
  };
}
