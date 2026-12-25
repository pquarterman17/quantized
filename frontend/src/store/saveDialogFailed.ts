// The desktop Save dialog could not be opened at all (the call failed; not a
// cancel). The work must not be lost, so a copy is downloaded; but that copy
// is not the project: nothing is marked saved, named, or added to Recent.

import { defaultSaveName } from "../lib/browserFileHandle";
import { saveBlob } from "../lib/download";
import { toast } from "./toasts";

export function dialogFailedMessage(file: string): string {
  return `The Save dialog could not open, so the project is not saved. A copy was downloaded as ${file} (normally into your Downloads folder). Try Save As again.`;
}

/** Download `content` as a copy and say what happened. Returns the file name. */
export function downloadCopyAfterDialogFailure(
  content: string,
  projectName: string | null,
  setStatus: (status: string, tone?: "ok" | "danger" | "warn") => void,
): string {
  const file = defaultSaveName(projectName);
  saveBlob(new Blob([content], { type: "application/json" }), file, true); // quiet: said below, as a failure
  const msg = dialogFailedMessage(file);
  setStatus(msg, "danger");
  toast(msg, "danger", { replaces: "file-saved" });
  return file;
}
