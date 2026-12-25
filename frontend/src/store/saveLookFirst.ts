// What a quick save asks before it writes: is the drive there, has the window
// that held the lock gone, may this file still be overwritten. Each can wait on
// a slow drive, so "Checking the drive…" stays up from the first to the last.

import { CHECKING_DRIVE, sayWhileSlow, type StatusLine } from "../lib/slowStatus";
import type { ProjectIdentity } from "./project";
import { checkProjectDrive, driveProblem } from "./saveDriveCheck";
import { recheckForeignHolder } from "./saveForeignHolder";

/** `null`: the document was replaced while looking. `access` is null when the drive is the problem. */
export function lookBeforeSave(project: ProjectIdentity, line: () => StatusLine, stillCurrent: () => boolean) {
  const look = async () => {
    const drive = await checkProjectDrive(project.path, line);
    if (!stillCurrent()) return null;
    const problem = driveProblem(project, drive);
    if (problem) return { drive, problem, access: null };
    await recheckForeignHolder(project, stillCurrent);
    if (!stillCurrent()) return null;
    const access = await (await import("../lib/desktopLockBridge")).projectWriteAccess(project.path);
    return stillCurrent() ? { drive, problem, access } : null;
  };
  return sayWhileSlow(look(), CHECKING_DRIVE, line);
}
