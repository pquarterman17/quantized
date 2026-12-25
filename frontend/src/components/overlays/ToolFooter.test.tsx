import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ToolFooter, { type ToolPrimary } from "./ToolFooter";
import { SurfaceDoc } from "../../lib/surfaceDoc";
import BufferedNumberField from "../primitives/BufferedNumberField";
import { escapeRunIn } from "./toolFooterRegistry";

function Tool({ primary, reset }: { primary: ToolPrimary; reset?: () => void }) {
  return (
    <div data-tool-window="t">
      <input aria-label="field" />
      <textarea aria-label="notes" />
      <button type="button">other</button>
      <ToolFooter primary={primary} reset={reset && { run: reset }} />
    </div>
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const enter = (label: string, init: Record<string, unknown> = {}) => {
  fireEvent.keyDown(screen.getByLabelText(label), { key: "Enter", ...init });
  vi.runOnlyPendingTimers();
};

describe("ToolFooter", () => {
  it("runs the primary on click, on Enter in a field and on Ctrl+Enter in a multi-line field", () => {
    const run = vi.fn();
    render(<Tool primary={{ label: "Fit", run }} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    enter("field");
    enter("notes");
    expect(run).toHaveBeenCalledTimes(2);
    enter("notes", { ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("does not run on a plain Enter from a checkbox, or after a field refused its draft", () => {
    const run = vi.fn();
    render(
      <div data-tool-window="t">
        <input type="checkbox" aria-label="weight" />
        <BufferedNumberField aria-label="start" value={1} min={0} required onValue={() => {}} />
        <ToolFooter primary={{ label: "Fit", run }} />
      </div>,
    );
    enter("weight");
    const start = screen.getByLabelText("start");
    fireEvent.focus(start);
    fireEvent.change(start, { target: { value: "-3" } });
    enter("start");
    expect(run).not.toHaveBeenCalled();
    enter("start"); // the reverted value is a good one: a second Enter runs
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("leaves a plain Enter on a button to that button", () => {
    const run = vi.fn();
    render(<Tool primary={{ label: "Fit", run }} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "other" }), { key: "Enter" });
    vi.runOnlyPendingTimers();
    expect(run).not.toHaveBeenCalled();
  });

  it("leaves a plain Enter to a field with its own Enter action (data-enter=own)", () => {
    const run = vi.fn();
    const save = vi.fn();
    render(
      <div data-tool-window="t">
        <div data-enter="own">
          <input aria-label="name" onKeyDown={(e) => e.key === "Enter" && save()} />
        </div>
        <ToolFooter primary={{ label: "Fit", run }} />
      </div>,
    );
    enter("name");
    expect(save).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("prints why the primary is off, and Enter does not run it", () => {
    const run = vi.fn();
    render(<Tool primary={{ label: "Fit", run, disabledReason: "Select a dataset first." }} />);
    expect(screen.getByRole("button", { name: "Fit" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Select a dataset first.");
    enter("field");
    expect(run).not.toHaveBeenCalled();
  });

  it("cannot be submitted twice while busy, and offers Cancel only for cancellable work", () => {
    const run = vi.fn();
    const cancel = vi.fn();
    const { container, rerender } = render(<Tool primary={{ label: "Fit", run, busy: true }} />);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(escapeRunIn(container)).toBe("running");
    rerender(<Tool primary={{ label: "Fit", run, busy: true, cancel }} />);
    expect(screen.getByRole("button", { name: /Fit…/ })).toBeDisabled();
    enter("field");
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(escapeRunIn(container)).toBe("cancelled");
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it("keeps running on Enter after its window moves to another document and back", () => {
    const run = vi.fn();
    const frame = document.body.appendChild(document.createElement("iframe"));
    const other = frame.contentDocument!;
    const view = (doc: Document | null) => (
      <SurfaceDoc.Provider value={doc}>
        <Tool primary={{ label: "Fit", run }} />
      </SurfaceDoc.Provider>
    );
    const { container, rerender } = render(view(null));
    const tool = container.firstElementChild as HTMLElement;
    const input = tool.querySelector("input")!;
    const press = (init: Record<string, unknown> = {}) => {
      fireEvent.keyDown(input, { key: "Enter", ...init });
      vi.runOnlyPendingTimers();
    };
    other.body.appendChild(tool); // the pop-out adopts the same node
    rerender(view(other));
    press();
    press({ ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(2);
    rerender(view(null)); // coming back: the node is still in the other document for this commit
    container.appendChild(tool);
    press();
    expect(run).toHaveBeenCalledTimes(3);
    frame.remove();
  });

  it("says a tool with no primary updates as you edit, and offers nothing to press", () => {
    render(<ToolFooter live />);
    expect(screen.getByText("Updates as you edit")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("puts Reset first and the primary last", () => {
    render(<Tool primary={{ label: "Fit", run: () => {} }} reset={() => {}} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["other", "Reset to defaults", "Fit"]);
  });
});
