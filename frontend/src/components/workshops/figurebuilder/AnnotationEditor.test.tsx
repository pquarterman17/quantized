import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import AnnotationEditor from "./AnnotationEditor";

const ANNOTATIONS = [
  { text: "Peak A", x: 1, y: 2 },
  { text: "Peak B", x: 3, y: 4 },
];

const FIELDS = ["text", "x", "y", "font size", "anchor", "frame fill", "frame stroke", "frame opacity", "frame padding"];

describe("AnnotationEditor — label de-densification (item 9)", () => {
  it("keeps aria-label fully unique per annotation while dropping the repeated prefix from the VISIBLE label", () => {
    const { container } = render(<AnnotationEditor annotations={ANNOTATIONS} onChange={vi.fn()} />);

    // The unique, full strings must still resolve as accessible names —
    // getByLabelText / screen readers are unaffected by the density fix.
    for (const n of [1, 2]) {
      for (const field of FIELDS) {
        expect(screen.getByLabelText(`annotation ${n} ${field}`)).toBeInTheDocument();
      }
    }

    // The visible <label> text next to each field drops the "annotation N "
    // prefix entirely — one short word/phrase per field, for BOTH rows (the
    // "Annotation N" group header above each row already carries the ordinal).
    const visibleLabels = Array.from(container.querySelectorAll("label.qzk-field-lbl")).map(
      (el) => el.textContent,
    );
    // The font size is a POINT value on the export wire, so its visible label says so.
    const visible = [...FIELDS.map((f) => (f === "font size" ? "font size (pt)" : f)), "text colour", "font", "rotation (deg)"];
    expect(visibleLabels).toEqual([...visible, ...visible]);
  });
});

describe("AnnotationEditor — color field hints (item 10)", () => {
  it("gives frame fill/stroke a CSS-or-matplotlib-color tooltip", () => {
    render(<AnnotationEditor annotations={ANNOTATIONS} onChange={vi.fn()} />);
    const hint = 'CSS or matplotlib color: a name ("red") or hex ("#d33")';
    expect(screen.getByLabelText("annotation 1 frame fill")).toHaveAttribute("title", hint);
    expect(screen.getByLabelText("annotation 1 frame stroke")).toHaveAttribute("title", hint);
    expect(screen.getByLabelText("annotation 2 frame fill")).toHaveAttribute("title", hint);
    expect(screen.getByLabelText("annotation 2 frame stroke")).toHaveAttribute("title", hint);
  });
});

describe("AnnotationEditor — font size floor (item 8)", () => {
  it("uses a sane positivity floor (1) instead of Number.MIN_VALUE", () => {
    render(<AnnotationEditor annotations={ANNOTATIONS} onChange={vi.fn()} />);
    expect(screen.getByLabelText("annotation 1 font size")).toHaveAttribute("min", "1");
  });
});

// Data-loss class bug (lib/focusGuard): "Remove" unmounts its own row on
// click; without a focus handoff the browser drops focus to <body>, which
// useGlobalShortcuts.ts's Delete handler treats as "nothing is being edited"
// and removes the ACTIVE DATASET instead.
describe("AnnotationEditor — remove focus safety", () => {
  it("focus never lands on <body> after removing an annotation", () => {
    render(<AnnotationEditor annotations={ANNOTATIONS} onChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Remove annotation 1"));
    expect(document.activeElement).not.toBe(document.body);
  });

  // Focus alone is NOT sufficient — see Inspector/RegionShadesCard's test of
  // the same name for the full explanation.
  it("a Delete keystroke on the post-removal focus anchor is prevented, not left to bubble", () => {
    render(<AnnotationEditor annotations={ANNOTATIONS} onChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Remove annotation 1"));
    const event = new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe("AnnotationEditor: the note's own look (plan item 56)", () => {
  it("writes colour, family, bold, italic, rotation and the frame line width into the export keys, and clears them", () => {
    const onChange = vi.fn();
    const { rerender } = render(<AnnotationEditor annotations={[{ text: "A", x: 1, y: 2, frame: { fill: "#fff" } }]} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("annotation 1 text colour"), { target: { value: "#ff0000" } });
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ color: "#ff0000" })]);
    fireEvent.change(screen.getByLabelText("annotation 1 font family"), { target: { value: "Georgia" } });
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ family: "Georgia" })]);
    fireEvent.click(screen.getByLabelText("annotation 1 bold"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ bold: true })]);
    fireEvent.click(screen.getByLabelText("annotation 1 italic"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ italic: true })]);
    fireEvent.change(screen.getByLabelText("annotation 1 rotation"), { target: { value: "30" } });
    fireEvent.blur(screen.getByLabelText("annotation 1 rotation"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ rotate: 30 })]);
    fireEvent.change(screen.getByLabelText("annotation 1 frame line width"), { target: { value: "2" } });
    fireEvent.blur(screen.getByLabelText("annotation 1 frame line width"));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ frame: { fill: "#fff", width: 2 } })]);
    rerender(<AnnotationEditor annotations={[{ text: "A", x: 1, y: 2, color: "#ff0000", bold: true }]} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText("annotation 1 bold"));
    expect(onChange.mock.lastCall![0][0]).not.toHaveProperty("bold", true);
    expect(screen.queryByLabelText("annotation 1 frame line width")).toBeNull(); // no text box: no line to size
  });
});
