// Reading a dataset's own recorded source by path (re-import). In a desktop
// shell the server may only read a file outside the home folder after the
// person chose it in a dialog; a source that the opened project file names is
// covered, but only once it is asked for (`grant_source_paths`, which refuses
// anything the server did not see declared: docs/api_auth.md). Without that
// ask, a file on another drive or a network share could not be re-imported
// after its project was reopened.
//
// Lazy: only an explicit re-import reaches it.

import { importFile } from "./api";
import { grantSourceReadPaths, hasDesktopShell } from "./desktopBridge";
import type { DataStruct } from "./types";

const NO_ACCESS =
  "Quantized has not been given access to this file since it started — open the project file or import the file again";

export async function importSource(path: string): Promise<DataStruct> {
  if (!hasDesktopShell()) return importFile(path);
  await grantSourceReadPaths([path]);
  try {
    return await importFile(path);
  } catch (e) {
    // The server's own wording names an environment variable.
    if (e instanceof Error && e.message.includes("outside the allowed roots")) throw new Error(NO_ACCESS);
    throw e;
  }
}
