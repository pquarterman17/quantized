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
  switch (cause) {
    case "read only":
      return `save failed — ${path} is marked read-only; the file on disk is unchanged (clear the mark, or use ${saveAs})`;
    case "no access":
      return `save failed — ${path} is open in another program, or its folder allows no changes; the file on disk is unchanged (try ${saveAs})`;
    case "in use":
      return `save failed — another program has ${path} open; the file on disk is unchanged (close it there and save again, or use ${saveAs})`;
    case "disk full":
      return `save failed — the drive holding ${path} is full; the file on disk is unchanged (free some space, or use Save As to another drive)`;
    case "path too long":
      return `save failed — the path is too long for this system: ${path}. Nothing was written (use Save As with a shorter name or folder)`;
    case "folder missing":
      return `save failed — the folder for ${path} is gone. Nothing was written (use Save As)`;
    default:
      return `save failed — could not write to ${path}; the file on disk is unchanged (try ${saveAs})`;
  }
}

/** Save As could not take the destination's lock. `cannotCreate`: no lock file
 *  is there and none could be made, so nobody holds it: the folder is the cause. */
export function destinationLockMessage(destination: string, status: LockStatus, cannotCreate: boolean): string {
  if (cannotCreate) {
    const folder = parentDirectory(destination) || "that folder";
    return `save failed — files cannot be created in ${folder} (it may be read-only). Choose another folder.`;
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
