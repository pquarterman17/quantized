// Type-in-place editing of a free note (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): a double-click on a note types its text
// where it is drawn; Alt+double-click, or "More…", opens the note's popup (font, colour, frame, pin). Shift+Enter breaks a line.
// A note with colour or size runs opens the popup instead, as a plain box would lose them. One undo step per edit.

import { richFor } from "../lib/richSpans";
import { openFigureDialog } from "./figureDialogs";
import { openInPlaceText, type InPlaceBox } from "./inPlaceText";
import { toast } from "./toasts";
import { useApp } from "./useApp";
import { RUNS_NOTICE } from "./inPlaceTitles";

type Conv = { toPage: { x: number; y: number }; toData: { x: number; y: number } };

export function editNote(id: string, conv?: Conv, at?: { box: InPlaceBox; alt: boolean }): void {
  const a = useApp.getState().annotations.find((n) => n.id === id);
  const popup = () => openFigureDialog({ kind: "note", id, ...(conv ? { conv } : {}) });
  if (!a || !at || at.alt) return popup();
  if (richFor(a.look?.rich, a.text)) {
    toast(RUNS_NOTICE, "info");
    return popup();
  }
  const lines = a.text.split("\n").length;
  openInPlaceText({
    box: at.box,
    text: a.text,
    label: "Note text",
    multiline: true,
    font: { size: a.size ?? Math.max(10, Math.round((at.box.height / lines) * 0.75)), family: a.look?.family, weight: a.look?.b ? 700 : 400, italic: !!a.look?.i },
    onCommit: (typed) => { if (typed.trim()) useApp.getState().updateAnnotation(id, { text: typed }); }, // an emptied note is deleted by its menu, not by typing
    onMore: popup,
  });
}
