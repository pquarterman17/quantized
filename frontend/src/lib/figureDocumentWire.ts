// The lazy-only half of figureDocument.ts (bundle diet, plans/BUNDLE_HEADROOM.md slice 34):
// the JSON wire form of a figure document. No production module calls it today; the tests do.
// Importers name this file directly: figureDocument.ts no longer re-exports it
// (an `export *` edge from an eager module kept it, and the sanitizer behind it,
// in the entry chunk).

import type { FigureDocument } from "./figureDocument";
import { sanitizeFigureDocument } from "./figureDocumentSanitize";
import { encodePersistedCells } from "./nonFiniteCells";

export function serializeFigureDocument(document: FigureDocument): string {
  return JSON.stringify(document, encodePersistedCells);
}

export function deserializeFigureDocument(raw: string): FigureDocument | null {
  try {
    return sanitizeFigureDocument(JSON.parse(raw));
  } catch {
    return null;
  }
}
