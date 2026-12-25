// Before a save: is the project's drive there, and its folder? The look can
// take most of a minute on a network address that does not answer, so it says
// "Checking the drive…" after a second, and one save looks once: a second
// Ctrl+S, or the Save dialog that follows, uses the answer already asked for.

import { pathCheck, type PathCheck } from "../lib/desktopBridge";
import { parentDirectory } from "../lib/importEntry";
import { CHECKING_DRIVE, sayWhileSlow, type StatusLine } from "../lib/slowStatus";
import type { ProjectIdentity } from "./project";
import { useProjectLock } from "./projectLock";

const running = new Map<string, Promise<PathCheck>>();

/** Where `path` stands. Asked once at a time per path. */
export function checkProjectDrive(path: string, line: () => StatusLine): Promise<PathCheck> {
  let check = running.get(path);
  if (!check) {
    check = sayWhileSlow(pathCheck(path), CHECKING_DRIVE, line).finally(() => running.delete(path));
    running.set(path, check);
  }
  return check;
}

/** Why a quick save cannot write `project` where it was. `askWhere`: the Save
 *  dialog is the way on (the folder is gone for good); otherwise wait for the
 *  drive. `null`: nothing in the way. */
export function driveProblem(project: ProjectIdentity, drive: PathCheck): { msg: string; askWhere: boolean; path: string } | null {
  // An unmounted share is offline, not a write target: writing "through" an
  // absent mount point would land a stray local file at the mount path.
  if (drive.state === "offline") {
    return {
      msg: `${project.name}: the drive or share holding this project is not available right now — reconnect and save again, or use Save As to save a copy elsewhere`,
      askWhere: false,
      path: project.path,
    };
  }
  if (!drive.folderGone) return null; // a file deleted from a folder that is there is written anew
  return {
    msg: `The folder that held ${project.name} is gone. Choose where to save.`,
    askWhere: true,
    path: parentDirectory(project.path) || project.path,
  };
}

/** The project's folder is gone, and this window's lock file with it: forget
 *  the lock, so a save back into a folder of the same name takes a new one
 *  instead of offering a token that no longer matches anything. */
export function forgetLockOfGoneFolder(project: ProjectIdentity): void {
  if (useProjectLock.getState().path !== project.path) return;
  useProjectLock.setState({ status: "unlocked", record: null, needsSaveDialog: true, unverifiableHeartbeats: 0 });
}

/** Where the Save dialog opens: next to the open project, else the working
 *  folder. Nowhere in particular while the project's drive does not answer:
 *  opening a dialog there would wait on the drive again, with nothing shown. */
export function saveDialogFolder(project: ProjectIdentity | null, drive: PathCheck | null, working: string): string | undefined {
  if (drive?.state === "offline") return undefined;
  return (project ? parentDirectory(project.path) : "") || working || undefined;
}
