// Button v2 (plan 2.3) and the dialog footer (plan 2.4).
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import TooltipLayer, { loadTooltips } from "../overlays/TooltipLayer";
import { Button } from "./ButtonSelect";
import { DialogFooter } from "./DialogFooter";
import { IconButton } from "./IconButton";
import { MenuButton } from "./MenuButton";
import { SplitButton } from "./SplitButton";

// The delegate is its own chunk: fetched first, a layer attaches as it mounts.
beforeAll(() => loadTooltips());

describe("Button loading", () => {
  it("is busy, ignores clicks and keeps its label and name", () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Run fit</Button>);
    const button = screen.getByRole("button", { name: "Run fit" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(button.querySelector(".qz-spinner")).not.toBeNull();
  });
});

describe("Button disabledReason", () => {
  it("stays focusable, describes itself with the reason and does not act", () => {
    const onClick = vi.fn();
    render(<Button disabledReason="Select a dataset first" onClick={onClick}>Fit</Button>);
    const button = screen.getByRole("button", { name: "Fit" });
    expect(button).not.toHaveAttribute("disabled"); // focusable
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription("Select a dataset first");
    expect(button).toHaveAttribute("data-tip-desc", "Select a dataset first");
    button.focus();
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("shows the reason in the tooltip layer at once when clicked", async () => {
    render(
      <>
        <TooltipLayer />
        <Button disabledReason="Select a dataset first">Fit</Button>
      </>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Fit" })));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Select a dataset first");
  });

  it.each([{ disabledReason: "why" }, { loading: true }])("runs no activation handler while blocked (%o)", (how) => {
    const fired: string[] = [];
    const log = (name: string) => () => void fired.push(name);
    render(
      <Button {...how} onClick={log("click")} onMouseDown={log("down")} onPointerDown={log("pointer")} onDoubleClick={log("double")}
        onContextMenu={log("menu")} onKeyDown={(e) => void fired.push(`key ${e.key}`)} onKeyUp={log("keyup")} onFocus={log("focus")}>
        Go
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Go" });
    for (const fire of [fireEvent.mouseDown, fireEvent.pointerDown, fireEvent.doubleClick, fireEvent.contextMenu, fireEvent.click]) fire(button);
    for (const key of ["Enter", " ", "ArrowDown", "Escape"]) fireEvent.keyDown(button, { key });
    fireEvent.keyUp(button, { key: " " });
    fireEvent.focus(button);
    expect(fired).toEqual(["key Escape", "focus"]);
  });

  it("lets no mousedown, double-click or context menu reach an ancestor while blocked", () => {
    const outer = vi.fn();
    render(
      <div onMouseDown={outer} onClick={outer} onDoubleClick={outer} onContextMenu={outer}>
        <Button disabledReason="why">Go</Button>
      </div>,
    );
    const button = screen.getByRole("button", { name: "Go" });
    for (const fire of [fireEvent.mouseDown, fireEvent.click, fireEvent.doubleClick, fireEvent.contextMenu]) fire(button);
    expect(outer).not.toHaveBeenCalled();
  });

  it("does nothing while disabled is explicitly false", () => {
    const onClick = vi.fn();
    render(<Button disabled={false} disabledReason="why" onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("uses the native attribute when there is no reason", () => {
    render(<Button disabled>Go</Button>);
    expect(screen.getByRole("button", { name: "Go" })).toBeDisabled();
  });
});

describe("Button tooltips", () => {
  it("shows a title through the app tooltip layer, not the native bubble, and gives it back", async () => {
    render(
      <>
        <TooltipLayer />
        <Button title="Writes the table to the Library">Save</Button>
      </>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    fireEvent.mouseOver(button);
    expect(button).toHaveAttribute("title", "");
    expect(button).toHaveAccessibleDescription("Writes the table to the Library");
    expect(await screen.findByRole("tooltip")).toHaveTextContent("SaveWrites the table to the Library");
    fireEvent.mouseOut(button);
    expect(button).toHaveAttribute("title", "Writes the table to the Library");
  });
});

describe("Button tooltips while the button changes under the pointer", () => {
  const Busy = ({ busy, title }: { busy: boolean; title?: string }) => (
    <>
      <TooltipLayer />
      <Button disabled={busy} disabledReason={busy && "Still working."} title={title}>Calculate</Button>
    </>
  );

  it("does not write a stale reason back once the button is enabled", async () => {
    const { rerender } = render(<Busy busy />);
    const button = screen.getByRole("button", { name: "Calculate" });
    fireEvent.mouseOver(button);
    rerender(<Busy busy={false} />);
    await act(async () => {});
    expect(button).not.toHaveAttribute("aria-description");
    fireEvent.mouseOut(button);
    expect(button).not.toHaveAttribute("title");
    expect(button).not.toHaveAccessibleDescription();
  });

  it("does not write it back when the pointer leaves before the change is observed", () => {
    const { rerender } = render(<Busy busy />);
    const button = screen.getByRole("button", { name: "Calculate" });
    fireEvent.mouseOver(button);
    rerender(<Busy busy={false} />);
    fireEvent.mouseOut(button);
    expect(button).not.toHaveAttribute("title");
  });

  it("takes a title that replaces the reason, and gives that one back", async () => {
    const { rerender } = render(<Busy busy title="Run it." />);
    const button = screen.getByRole("button", { name: "Calculate" });
    fireEvent.mouseOver(button);
    rerender(<Busy busy={false} title="Run it." />);
    await act(async () => {});
    expect(button).toHaveAttribute("title", "");
    expect(button).toHaveAccessibleDescription("Run it.");
    fireEvent.mouseOut(button);
    expect(button).toHaveAttribute("title", "Run it.");
  });

  it("keeps a titled container's bubble off a hovered button", () => {
    render(
      <>
        <TooltipLayer />
        <div title="Drag to move"><button title="Close" aria-label="Close panel"><span>x</span></button></div>
      </>,
    );
    const button = screen.getByRole("button", { name: "Close panel" });
    fireEvent.mouseOver(button);
    expect(button.getAttribute("title")).toBe(""); // empty masks the ancestor's title; a removed one would not
    fireEvent.mouseOut(button);
    expect(button).toHaveAttribute("title", "Close");
  });
});

describe("Button tooltip for a mixed label", () => {
  it("heads the tip with the button's words and says the reason once", async () => {
    const fmt = "png";
    render(
      <>
        <TooltipLayer />
        <Button disabledReason="Not ready to export.">Export {fmt.toUpperCase()}…</Button>
      </>,
    );
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Export PNG…" })));
    expect((await screen.findByRole("tooltip")).textContent).toBe("Export PNG…Not ready to export.");
  });
});

describe("IconButton", () => {
  it("uses one label for the name and the tooltip, and reports pressed", () => {
    render(<IconButton label="Pin window" pressed>⚲</IconButton>);
    const button = screen.getByRole("button", { name: "Pin window" });
    expect(button).toHaveAttribute("data-tip", "Pin window");
    expect(button).toHaveAttribute("aria-pressed", "true");
  });
});

describe("MenuButton and SplitButton", () => {
  it("opens the app menu with its items", async () => {
    const run = vi.fn();
    render(<MenuButton items={[{ label: "Log", run }]}>Scale</MenuButton>);
    const button = screen.getByRole("button", { name: "Scale" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Log" }));
    expect(run).toHaveBeenCalledOnce();
  });

  it("closes on a second click of its button, and opens with the arrow keys", async () => {
    render(<MenuButton items={[{ label: "Log", run: vi.fn() }]}>Scale</MenuButton>);
    const button = screen.getByRole("button", { name: "Scale" });
    const press = () => {
      fireEvent.mouseDown(button);
      fireEvent.mouseUp(button);
      fireEvent.click(button);
    };
    press();
    await screen.findByRole("menu");
    press();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(button, { key: "ArrowDown" });
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });

  it("does not open from the arrow keys while blocked", () => {
    render(<MenuButton disabledReason="why" items={[{ label: "Log", run: vi.fn() }]}>Scale</MenuButton>);
    fireEvent.keyDown(screen.getByRole("button", { name: "Scale" }), { key: "ArrowDown" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("runs the main action and offers the alternatives beside it", async () => {
    const main = vi.fn();
    render(<SplitButton onClick={main} menuLabel="Export options" items={[{ label: "As SVG", run: vi.fn() }]}>Export</SplitButton>);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(main).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Export options" }));
    expect(await screen.findByRole("menu", { name: "Export options" })).toBeInTheDocument();
  });
});

describe("DialogFooter", () => {
  it("puts tertiary first, then Cancel, then the one primary last", () => {
    const { container } = render(
      <DialogFooter tertiary={<Button variant="ghost">Help</Button>} onCancel={() => {}} onConfirm={() => {}} confirmLabel="Apply" />,
    );
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Help", "Cancel", "Apply"]);
    expect(container.querySelectorAll(".qz-primary")).toHaveLength(1);
    expect(buttons[2]).toHaveClass("qz-primary");
  });

  it("uses the destructive variant and no primary for a destructive confirm", () => {
    const { container } = render(<DialogFooter destructive onCancel={() => {}} onConfirm={() => {}} confirmLabel="Delete" />);
    expect(screen.getByRole("button", { name: "Delete" })).toHaveClass("qz-danger");
    expect(container.querySelector(".qz-primary")).toBeNull();
  });
});

describe("toBeDisabled (test/setup.ts)", () => {
  it("counts a blocked primitive, not a merely aria-disabled element that still acts", () => {
    render(
      <>
        <Button disabledReason="why">Blocked</Button>
        <button type="button" aria-disabled="true" onClick={() => {}}>Hand-written</button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Blocked" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hand-written" })).not.toBeDisabled();
  });
});
