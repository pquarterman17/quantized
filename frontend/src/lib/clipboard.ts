// Copy the currently displayed plot to the clipboard as TSV — the fastest way to
// drop exactly what's on screen into Origin / Excel / a notebook. Reads the
// display payload, so it honors the x-axis source, plotted-channel selection,
// waterfall offsets, and any overlays (fit / baseline / peaks). The TSV builder
// is pure + tested; the clipboard write is a thin, capability-guarded wrapper.

import { clipboardHere } from "./focusedDoc";

/** Write a PNG blob to the clipboard as an image; resolves false when the async
 *  Clipboard image API is unavailable (e.g. Firefox, insecure context) so callers
 *  can fall back to a toast. */
export async function copyImage(blob: Blob): Promise<boolean> {
  try {
    if (clipboardHere()?.write && typeof ClipboardItem !== "undefined") {
      await clipboardHere().write([new ClipboardItem({ "image/png": blob })]);
      return true;
    }
  } catch {
    /* permission denied / unsupported — fall through to false */
  }
  return false;
}

/** Synchronous capability check for the async Clipboard image API — the exact
 *  condition copyImage gates on above, exposed so the plot toolbar (#7) can
 *  disable its "Copy Figure" button with a reason instead of clicking through
 *  to a failure toast on browsers that never support it (Firefox, insecure
 *  contexts). Not a substitute for copyImage's own try/catch: a runtime
 *  permission denial can still happen even when this returns true. */
export function clipboardImageSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof clipboardHere()?.write === "function" &&
    typeof ClipboardItem !== "undefined"
  );
}

/** MIME for a vector clipboard copy (MAIN_PLAN #35). */
export const SVG_MIME = "image/svg+xml";

/** Will this browser accept an SVG on the clipboard?
 *
 *  Browsers do NOT allow arbitrary MIME types through `clipboard.write` — the
 *  set is sanctioned, and `image/svg+xml` is outside it almost everywhere
 *  today. `ClipboardItem.supports()` is the standard probe for exactly this
 *  question, so we ask instead of assuming, and offer the option only where the
 *  answer is yes.
 *
 *  Deliberately NOT falling back to writing the markup as text/plain: that
 *  pastes a wall of XML into Word rather than a figure, which is worse than the
 *  option simply not appearing. The PNG copy already covers everyone; a user
 *  who needs vector has "Export figure…". */
export function clipboardSvgSupported(): boolean {
  if (typeof ClipboardItem === "undefined") return false;
  const supports = (ClipboardItem as unknown as { supports?: (t: string) => boolean }).supports;
  // No `supports` at all means an older implementation with a fixed, narrow
  // allowlist that never included SVG — treat that as "no", not "unknown".
  if (typeof supports !== "function") return false;
  try {
    return supports(SVG_MIME) === true;
  } catch {
    return false;
  }
}

// `tableToTSV` (the worksheet "Copy rows") and the pending-render image/SVG
// writes `copyImageAsync` / `copySvgAsync` live in lib/clipboardExtras.ts:
// only lazy modules call them (bundle diet slice 15). Re-exported so no
// importer or test mock of "lib/clipboard" changed.
export * from "./clipboardExtras";

export * from "./clipboardCopy";
