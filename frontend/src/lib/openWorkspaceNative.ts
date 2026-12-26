// The desktop-shell branch of lib/openWorkspaceCommand.ts, loaded on the first
// Open / Append workspace click inside the desktop app (bundle diet,
// plans/BUNDLE_HEADROOM.md slice 34). A browser tab never reaches it: the
// command checks the synchronous `hasDesktopShell()` and runs the picker
// fallback in the click's own task, exactly as before. The branch was already
// asynchronous (it loaded the working-folder store before the native dialog),
// so the order is unchanged: working folders, then the native dialog, then
// the parse. Open… gets a picked project back unread, so the question about
// unsaved work (`guarded`) comes before the read; a pick that is declined is
// dropped from the bridge. A `CANCELLED` dialog is a no-op (never a picker
// fallback). A missing bridge (`null`) falls back to the picker, and so does a
// picked project that cannot be read, saying why when the dialog or the read
// failed.

import type { StoreGet } from "./exportActive";
import { CANCELLED, forgetPickedProject, openProject, readPickedProject } from "./desktopBridge";
import { declineProjectRead } from "./desktopLockBridge";
import { baseName } from "./importEntry";
import { currentViewport } from "./currentViewport";
import type { Ticket } from "./saveGuard";
import type { LoadedWorkspace } from "./workspace";
import { beginOp, endOp } from "../store/pendingOps";
import type { ProjectIdentity } from "../store/project";
import { dialogStartFolder } from "../store/dialogStartFolder";
import { toast } from "../store/toasts";
import { useWorkingPaths } from "../store/workingPaths";

// Native Open dialogs shown: only the latest one's pick is still the bridge's to drop.
let dialogs = 0;

export async function openNativeWorkspace(
  s: StoreGet,
  verb: string,
  label: string,
  dispatch: (ws: LoadedWorkspace, native?: ProjectIdentity, accepted?: Ticket) => void | Promise<void>,
  viaPicker: () => void,
  guarded: (open: (accepted?: Ticket) => void, declined?: () => void) => void = (open) => open(),
): Promise<void> {
  const say = (unreadable?: string, why?: string | null): void => {
    const what = unreadable ? `${baseName(unreadable)} could not be read${why ? ` (${why})` : ""}` : "The Open dialog could not open";
    const msg = `${what}. Choose the file with the basic file picker instead.`;
    s().setStatus(msg, "danger");
    toast(msg, "danger");
  };
  const folder = await dialogStartFolder(useWorkingPaths.getState().current);
  const dialog = ++dialogs;
  const native = await openProject(folder, say, verb === "append", verb === "open");
  if (native === CANCELLED) return; // the user backed out — never fall back
  if (native === null) {
    viaPicker();
    return;
  }
  if ("dataPath" in native) {
    void s().importPaths([native.dataPath]);
    return;
  }
  const failed = (path: string, op: ReturnType<typeof beginOp>, why: string): void => {
    endOp(op);
    declineProjectRead(path);
    s().setStatus(`${verb} failed: ${why}`, "danger");
  };
  const load = (read: { path: string; content: string }, op: ReturnType<typeof beginOp>, accepted?: Ticket): void => {
    void import("./openWorkspaceRun")
      .then((run) => run.openNativeContent(op, label, verb, s().setStatus, read, currentViewport()))
      .then((ws) => (ws ? dispatch(ws, { name: baseName(read.path), path: read.path }, accepted) : declineProjectRead(read.path)))
      .catch((e: unknown) => failed(read.path, op, e instanceof Error ? e.message : "error"));
  };
  if (!("projectPath" in native)) return load(native, beginOp(label));
  const path = native.projectPath;
  const forget = (): void => {
    if (dialog === dialogs) void forgetPickedProject();
  };
  guarded((accepted) => {
    const op = beginOp(label);
    void readPickedProject(path).then((read) => {
      if ("content" in read) return load(read, op, accepted);
      endOp(op);
      declineProjectRead(path);
      forget(); // the call may never have reached the bridge
      say(path, read.error);
      viaPicker();
    });
  }, forget);
}
