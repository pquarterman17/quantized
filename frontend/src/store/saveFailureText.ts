// What a desktop save says when it did not happen. One place, so the cause the
// bridge names (quantized/desktop_save_errors.py, desktop_file_identity.py) is
// the cause the person reads: a read-only file is not "could not write", a file
// another program holds open was not "changed", and a folder that takes no new
// files is not "open in another instance".

import { baseName, parentDirectory } from "../lib/importEntry";
import type { LockStatus } from "../lib/lockState";

/** A write that failed. `cause` is the bridge's, or null when it gave none.
 *  `asked`: the file was just chosen in the Save dialog. */
export function writeFailedMessage(path: string, cause: string | null, asked: boolean): string {
  const saveAs = asked ? "Save As to another folder" : "Save As";
  // The reason first, then the file's name (the full path is the line's tooltip):
  // a long path in front cut the reason and the advice off.
  const file = baseName(path);
  switch (cause) {
    case "read only":
      return `save failed — read-only file: ${file}. Clear the mark or use ${saveAs}; the file on disk is unchanged`;
    case "no access":
      return `save failed — open in another program, or a locked folder: ${file}. Try ${saveAs}; the file on disk is unchanged`;
    case "in use":
      return `save failed — another program has it open: ${file}. Close it there, or use ${saveAs}; the file on disk is unchanged`;
    case "disk full":
      return `save failed — drive full: ${file}. Free some space, or use Save As to another drive; the file on disk is unchanged`;
    case "path too long":
      return `save failed — path too long: ${file}. Use Save As with a shorter name or folder; nothing was written`;
    case "folder missing":
      return `save failed — folder gone: ${file}. Use Save As; nothing was written`;
    default:
      return `save failed — could not write ${file}. Try ${saveAs}; the file on disk is unchanged`;
  }
}

/** Save As could not take the destination's lock. `cannotCreate`: no lock file
 *  is there and none could be made, so nobody holds it: the folder is the cause.
 *  `unverifiable`: the lock could not be read, so no other window is claimed. */
export function destinationLockMessage(destination: string, status: LockStatus, cannotCreate: boolean, unverifiable = false): string {
  if (cannotCreate) {
    const folder = baseName(parentDirectory(destination));
    const named = folder ? `the folder ${folder}` : "that folder";
    return `save failed — files cannot be created in ${named} (it may be read-only). Choose another folder.`;
  }
  if (unverifiable) {
    return `save refused — could not read the lock file ${baseName(destination)}.lock. If no other window has this project open, delete that file and save again, or choose another name.`;
  }
  return status === "held-by-other-live"
    ? `save refused — "${baseName(destination)}" is open for editing in another instance`
    : `save refused — "${baseName(destination)}" is currently locked by another instance`;
}

/** Why Ctrl+S goes to the Save dialog instead of writing, when that needs saying. */
export function askWhereMessage(name: string, reason: string | undefined): string | null {
  if (reason === "changed on disk") {
    return `${name} was changed by another window or program since this window opened or saved it. Choose where to save.`;
  }
  if (reason === "cannot write") {
    return `${name} cannot be saved where it is: the file or its folder is read-only. Choose where to save.`;
  }
  if (reason === "cannot be read") {
    return `${name} cannot be read right now: another program may have it open. Choose where to save, or close it there and save again.`;
  }
  return null;
}
