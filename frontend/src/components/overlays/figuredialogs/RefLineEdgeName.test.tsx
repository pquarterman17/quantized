// A frame-edge line (an Origin axis begin / end) is named as such on every surface, never by the number stored at import.

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RefLine } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import RefLinePropertiesPanel from "../../workshops/figurebuilder/RefLinePropertiesPanel";
import RefLineDialog from "./RefLineDialog";

const line: RefLine = { id: "figref-k-0-0", axis: "x", value: 0.4124876131171775, edge: "to" };

beforeEach(() => { useApp.setState({ refLines: [line] }); });

describe("a frame line's name", () => {
  it("heads the Format popup", () => {
    render(<RefLineDialog id={line.id} onClose={() => undefined} />);
    expect(screen.getByText("X axis end")).toBeTruthy();
    expect(document.body.textContent).not.toContain("0.41248");
  });

  it("names the Figure Builder's row, whose value field is empty", () => {
    render(<RefLinePropertiesPanel refLines={[line]} onValue={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} />);
    expect(screen.getByText("X axis end")).toBeTruthy();
    expect((screen.getByLabelText("X axis end value") as HTMLInputElement).value).toBe("");
  });
});
