import { beforeEach, describe, expect, it } from "vitest";

import { useFigureDialog } from "./figureDialogs";
import { closeInPlaceText, useInPlaceText } from "./inPlaceText";
import { editNote } from "./inPlaceNote";
import { useApp } from "./useApp";

const box = { left: 10, top: 10, width: 80, height: 30 };
beforeEach(() => {
  closeInPlaceText();
  useFigureDialog.setState({ open: null });
  useApp.setState({ annotations: [{ id: "n1", x: 0, y: 0, text: "Tc = 9 K" }], history: [], future: [] });
});

describe("editNote", () => {
  it("types the note in place, multi-line, as one undo step", () => {
    editNote("n1", undefined, { box, alt: false });
    const s = useInPlaceText.getState().spec!;
    expect(s).toMatchObject({ text: "Tc = 9 K", multiline: true });
    s.onCommit("Tc = 9.2 K");
    expect(useApp.getState().annotations[0].text).toBe("Tc = 9.2 K");
    expect(useApp.getState().history).toHaveLength(1);
  });
  it("Alt opens the popup and no box", () => {
    editNote("n1", undefined, { box, alt: true });
    expect(useInPlaceText.getState().spec).toBeNull();
    expect(useFigureDialog.getState().open).toEqual({ kind: "note", id: "n1" });
  });
  it("an emptied note is not committed", () => {
    editNote("n1", undefined, { box, alt: false });
    useInPlaceText.getState().spec!.onCommit("  ");
    expect(useApp.getState().annotations[0].text).toBe("Tc = 9 K");
  });
});
