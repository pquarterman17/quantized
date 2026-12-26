// DOM save-to-disk helpers (no fetching — the export routes' fetch +
// error handling live in lib/api's postDownload, on its single ensureOk
// error-extraction path).

import { toast } from "../store/toasts";
import { focusedDoc } from "./focusedDoc";
/** Extract the filename from a Content-Disposition header, or fall back. */
export function filenameFromDisposition(cd: string | null, fallback: string): string {
  if (!cd) return fallback;
  const m = /filename\*?=(?:UTF-8'')?"?([^";\r\n]+)"?/i.exec(cd);
  return m?.[1]?.trim() || fallback;
}

let saves = 0;
let lastSaved = "";

/** The last file `saveBlob` announced, if it has saved one since `mark`. */
export const savedSince = (mark: number): string | null => (saves > mark ? lastSaved : null);
export const saveMark = (): number => saves;

/** Save a Blob to disk via a synthetic anchor click, and say which file it was:
 *  every export ends here, so every export ends with the same toast. A caller
 *  that toasts its own success passes `{ replaces: "file-saved" }` to that
 *  toast (or `quiet` here), so one action never says it twice. */
export function saveBlob(blob: Blob, filename: string, quiet = false): void {
  const url = URL.createObjectURL(blob);
  const doc = focusedDoc(); // a download started in a window of its own is made there
  const a = doc.createElement("a");
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  if (!quiet) noteSaved(`Downloaded ${filename}`); // where it lands is the browser's business
}

/** Say which file an export wrote; `savedSince` answers with the same words. */
export function noteSaved(message: string): void {
  saves += 1;
  lastSaved = message;
  toast(lastSaved, "ok", { replaces: "file-saved" });
}
