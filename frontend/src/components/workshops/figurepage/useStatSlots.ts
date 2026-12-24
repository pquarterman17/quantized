// The statistics figures among a Figure Page's slots (`lib/figurePageStatSlots.ts`), re-read whenever a figure, window or
// legacy figure under them changes, or the focused window's own statistics view moves (its document is stale until an edit commits).

import { useMemo } from "react";

import type { FigureDocument } from "../../../lib/figureDocument";
import type { PageSlot } from "../../../lib/figurepageActions";
import { statDocumentOf, statSlotKey } from "../../../lib/figurePageStatSlots";
import { useApp } from "../../../store/useApp";

export interface StatSlotFound {
  key: string;
  doc: FigureDocument;
}

export function useStatSlots(slots: PageSlot[]): StatSlotFound[] {
  const figures = useApp((s) => s.editableFigures);
  const windows = useApp((s) => s.plotWindows);
  const docs = useApp((s) => s.figureDocs);
  const picks = useApp((s) => s.statPicks);
  const marks = useApp((s) => s.statMarks);
  const yFmt = useApp((s) => s.yFmt);
  const title = useApp((s) => s.plotTitle);
  return useMemo(
    () => slots.flatMap((slot, i) => { const d = slot.source ? statDocumentOf(slot.source) : null; return d ? [{ key: statSlotKey(i, d.id), doc: d }] : []; }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- statDocumentOf reads these from the store
    [slots, figures, windows, docs, picks, marks, yFmt, title],
  );
}
