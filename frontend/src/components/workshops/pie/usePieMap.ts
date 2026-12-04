// The Pie window's preview: the PNG of exactly the body Export sends (only the
// format and a screen dpi differ) AND where every wedge stands in it, from the
// same matplotlib draw (`/api/export/pie-figure-map`, calc/figure_pie.py). The
// wedges are the click target of the slice popup: a double-click on the image
// is turned into a slice by `lib/pieOptions.wedgeAt`, never by a second layout
// computed here, so the picture and the target cannot disagree.

import { useEffect } from "react";

import { postJSON } from "../../../lib/api/http";
import type { PieWedge } from "../../../lib/pieOptions";
import { tokenOf } from "../../../lib/previewKey";
import { previewBody, type FigurePreview } from "../ternary/auxFigurePreview";
import { useWorkbenchPreview } from "../workbench/useWorkbenchPreview";

interface PieMap {
  url: string;
  wedges: PieWedge[];
}

export function usePieMap(body: object | null): FigurePreview & { wedges: PieWedge[] } {
  const shell = useWorkbenchPreview<PieMap>({
    key: body ? `pie#${tokenOf(body)}` : "",
    delayMs: 300,
    fallbackError: "preview failed",
    run: async (signal) => {
      if (!body) throw new Error("nothing to preview");
      const r = await postJSON<{ image: string; wedges: PieWedge[] }>("/api/export/pie-figure-map", previewBody(body), signal);
      return { url: `data:image/png;base64,${r.image}`, wedges: r.wedges };
    },
  });
  const { discard } = shell;
  useEffect(() => {
    if (!body) discard();
  }, [body, discard]);
  const shown = body ? shell.latest?.value : undefined;
  return { preview: shown?.url ?? null, wedges: shown?.wedges ?? [], error: shell.error || null, busy: shell.loading };
}
