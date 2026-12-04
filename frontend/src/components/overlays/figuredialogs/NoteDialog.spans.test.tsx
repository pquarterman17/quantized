// Colour, size, font and underline for the selected part of a note's text, through the real note popup (plan item P47): the plain
// `text` never holds a tag (release v0.46.0 would print it), the tagged source rides in `look.rich`, one undo step.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { viewOverrides } from "../../../lib/figureViewOverrides";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";
import { draftFromNote, notePatch, type NoteDraft } from "./note/noteDraft";

vi.mock("../../../lib/api/figureRenderInfo", () => ({
  fetchFigureFonts: () => Promise.resolve({ families: ["Arial", "DejaVu Serif"], aliases: {} }),
}));

const st = () => useApp.getState();
const note = () => st().annotations.find((a) => a.id === "n1")!;

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ annotations: [{ id: "n1", x: 1, y: 2, text: "peak value", dot: false }], shapes: [], history: [], future: [], selectedAnnotationId: null, statMode: false });
});

const open = () => {
  openFigureDialog({ kind: "note", id: "n1" });
  render(<FigureDialogs />);
};
const field = () => screen.getByRole("textbox", { name: "Text" }) as HTMLInputElement;
const select = (a: number, b: number) => {
  field().focus();
  field().setSelectionRange(a, b);
};

describe("Note popup: spans in the text", () => {
  it("underlines and colours a part: the plain text is unchanged, the source rides in look.rich, one undo step", () => {
    open();
    select(0, 4);
    fireEvent.click(screen.getByRole("button", { name: "Note text underline selected text" }));
    expect(field().value).toBe("<u>peak</u> value");
    select(11, 11 + 0);
    fireEvent.change(screen.getByLabelText("Note text selected text color"), { target: { value: "#cc0000" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(note().text).toBe("peak value"); // no tag in the plain key
    expect(note().look?.rich).toContain("<u>peak</u>");
    expect(st().history).toHaveLength(1);
    const wire = (viewOverrides(st() as never, (() => st()) as never) as { annotations: { text: string; rich?: string }[] }).annotations[0];
    expect(wire.text).toBe("peak value");
    expect(wire.rich).toBe(note().look?.rich);
  });

  it("a text with lines keeps its lines: each line's tags close in that line, and the source is read back", () => {
    const a = { id: "n1", x: 1, y: 2, text: "one\ntwo", corner: true as const, dot: false, look: { rich: "<u>one</u>\ntwo" } };
    expect(draftFromNote(a).text).toBe("<u>one</u>\\ntwo");
    const d: NoteDraft = { ...draftFromNote(a), text: "<u>one</u>\\n<size=14>two</size>" };
    const patch = notePatch(a, d, new Set(["text"]));
    expect(patch.text).toBe("one\ntwo");
    expect(patch.look?.rich).toBe("<u>one</u>\n<size=14>two</size>");
    // back to plain: the source is dropped, the look is gone with it
    expect(notePatch(a, { ...d, text: "one\\ntwo" }, new Set(["text"]))).toEqual({ text: "one\ntwo", look: undefined });
  });

  it("a note whose text is edited elsewhere keeps no stale source in the popup", () => {
    const a = { id: "n1", x: 1, y: 2, text: "changed", dot: false, look: { rich: "<u>peak</u>" } };
    expect(draftFromNote(a).text).toBe("changed");
  });

  it("an untouched popup writes nothing", () => {
    useApp.setState({ annotations: [{ id: "n1", x: 1, y: 2, text: "peak value", dot: false, look: { rich: "<u>peak</u> value" } }] });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0);
  });

  it("is greyed out with the reason on a statistics plot", () => {
    useApp.setState({ statMode: true });
    open();
    expect(screen.getByRole("button", { name: "Note text underline selected text" })).toBeDisabled();
  });
});
