// The start folder for a native dialog. The dialog call itself looks at that
// folder on the backend, which on a share that stopped answering takes most of
// a minute with nothing shown. So the drive is asked first, with the same
// "Checking the drive…" note as a save.

import { checkProjectDrive } from "./saveDriveCheck";
import { useApp } from "./useApp";
import { useWorkingPaths } from "./workingPaths";

export { useWorkingPaths };

/** `folder` (the working folder when none is given), or none while its drive
 *  does not answer. */
export async function dialogStartFolder(folder = useWorkingPaths.getState().current): Promise<string | undefined> {
  if (!folder) return undefined;
  return (await checkProjectDrive(folder, useApp.getState)).state === "offline" ? undefined : folder;
}
