// Plan item 50 (OG23, E11): who edits an axis, a curve and the legend.
//
// "panel" -- live controls (GUI redesign 5.3, owner decision 5, which revisits
//            OG23, E1 and E2): the right panel edits the selection on the plot
//            as its controls are used, one undo step per completed edit. The
//            double-click popup stays as "Format <object>…".
// "popup" -- the popup is the only editor: the panel names the selection and
//            offers Format…; the per-object fields are hidden.
//
// One switch, read through `objectEditorIsPopup()` so a test can mock it.

export type ObjectEditorMode = "popup" | "panel";

export const OBJECT_EDITOR: ObjectEditorMode = "panel";

/** True when the popup is the only editor (the panel's per-object fields are hidden). */
export function objectEditorIsPopup(): boolean {
  return OBJECT_EDITOR === "popup";
}
