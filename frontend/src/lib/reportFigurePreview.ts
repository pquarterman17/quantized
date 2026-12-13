// The preview picture of a spec figure block in a report. A figure block carrying a `spec` is drawn by the backend on
// export (vector); the panel itself cannot draw it, so "Add to report" renders the spec ONCE through the same route the
// export uses (`/api/export/figure`, as a PNG) and keeps the picture on the block as `image`. The export still reads the
// spec, never the picture (a spec wins over an attached image), so the file stays vector. Lazy only (the send actions).

import type { FigureSpec } from "./api/figures";
import { renderFigureBlob } from "./api/figures";
import { blobBase64 } from "./reportFigureSource";

/** Screen preview resolution: sharp in the panel, small in the `.dwk`. */
export const PREVIEW_DPI = 150;

/** Base64 PNG of `spec` as the export route renders it. Throws with the route's reason on failure. */
export async function renderSpecPreview(spec: FigureSpec, signal?: AbortSignal): Promise<string> {
  return blobBase64(await renderFigureBlob({ ...spec, fmt: "png", dpi: PREVIEW_DPI }, signal));
}
