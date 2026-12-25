import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ContextMenu, { type ContextMenuItem } from "./ContextMenu";
import HelpDialog from "./HelpDialog";
import { useHelp } from "../../store/help";

describe("ContextMenu", () => {
  beforeEach(() => {
    useHelp.setState({ open: false, section: "search", query: "", whatIsThis: false });
  });

  it("adds one contextual Help footer that closes the menu BEFORE seeding Help search", async () => {
    const user = userEvent.setup();
    // Record Help's state at the moment the menu is told to close.
    const helpOpenAtClose: boolean[] = [];
    const onClose = vi.fn(() => helpOpenAtClose.push(useHelp.getState().open));
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Rename", run: vi.fn() }]}
        help={{ label: "datasets", query: "dataset" }}
        onClose={onClose}
      />,
    );

    const help = screen.getByRole("menuitem", { name: "Help with datasets…" });
    expect(screen.getAllByRole("separator")).toHaveLength(1);
    await user.click(help);

    expect(helpOpenAtClose).toEqual([false]);
    expect(useHelp.getState()).toMatchObject({ open: true, section: "search", query: "dataset" });
  });

  it("the Help footer is keyboard-reachable: End, type-ahead H, and Enter", async () => {
    const user = userEvent.setup();
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Rename", run: vi.fn() }, { label: "Remove", run: vi.fn() }]}
        help={{ label: "datasets", query: "dataset" }}
        onClose={vi.fn()}
      />,
    );
    const menu = screen.getByRole("menu");
    const help = screen.getByRole("menuitem", { name: "Help with datasets…" });

    fireEvent.keyDown(menu, { key: "End" });
    expect(help).toHaveFocus();
    fireEvent.keyDown(menu, { key: "Home" });
    // Type-ahead matches a label's FIRST character — a leading "?" glyph
    // made the footer unreachable this way.
    fireEvent.keyDown(menu, { key: "h" });
    expect(help).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(useHelp.getState()).toMatchObject({ open: true, query: "dataset" });
  });

  it("closing Help returns focus to the element the menu was opened from", async () => {
    const user = userEvent.setup();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Dataset row</button>
          {open && (
            <ContextMenu
              x={0}
              y={0}
              items={[{ label: "Rename", run: vi.fn() }]}
              help={{ label: "datasets", query: "dataset" }}
              onClose={() => setOpen(false)}
            />
          )}
          <HelpDialog />
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByRole("button", { name: "Dataset row" });

    await user.click(opener);
    await user.click(screen.getByRole("menuitem", { name: "Help with datasets…" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
  });

  const items: ContextMenuItem[] = [
    { label: "Rename", run: vi.fn() },
    { separator: true },
    { label: "Disabled", run: vi.fn(), disabled: true },
    { label: "Remove", run: vi.fn(), danger: true },
  ];

  it("renders labels, a separator, and a danger item", () => {
    render(<ContextMenu x={10} y={10} items={items} onClose={vi.fn()} />);
    expect(screen.getByText("Rename")).toBeInTheDocument();
    expect(screen.getByText("Remove").closest("button")).toHaveClass("danger");
    expect(document.querySelector(".qzk-ctx-sep")).toBeInTheDocument();
  });

  it("runs an item then closes", () => {
    const run = vi.fn();
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={[{ label: "Go", run }]} onClose={onClose} />);
    fireEvent.click(screen.getByText("Go"));
    expect(run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("a disabled item does not fire its action", () => {
    const run = vi.fn();
    render(<ContextMenu x={0} y={0} items={[{ label: "Nope", run, disabled: true }]} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText("Nope"));
    expect(run).not.toHaveBeenCalled();
  });

  it("closes on Escape and on an outside mousedown", () => {
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={items} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  // GUI_INTERACTION #9: an open menu owns Escape — it must not also reach a
  // window-level consumer underneath (e.g. the plot-tool Esc handler), or
  // closing this menu would have an unrelated side effect on the plot tool.
  it("stops Escape from propagating past the menu", () => {
    const onClose = vi.fn();
    const windowListener = vi.fn();
    window.addEventListener("keydown", windowListener);
    render(<ContextMenu x={0} y={0} items={items} onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    window.removeEventListener("keydown", windowListener);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(windowListener).not.toHaveBeenCalled();
  });

  // A portaled child's synthetic click still bubbles through the REACT tree
  // (not the DOM tree) to whatever rendered <ContextMenu> — e.g. a Library
  // row's own onClick. Without stopPropagation, clicking a menu item would
  // ALSO fire the host's click handler (WORKSHEET_PLAN item 15 surfaced this
  // via "Plot (make active)" spuriously re-triggering the row's own click
  // routing right after).
  it("an item click does not bubble to an ancestor's onClick (React-tree portal bubbling)", () => {
    const run = vi.fn();
    const hostClick = vi.fn();
    render(
      <div onClick={hostClick}>
        <ContextMenu x={0} y={0} items={[{ label: "Go", run }]} onClose={vi.fn()} />
      </div>,
    );
    fireEvent.click(screen.getByText("Go"));
    expect(run).toHaveBeenCalledOnce();
    expect(hostClick).not.toHaveBeenCalled();
  });

  it("portals to document.body (escapes overflow-clipped panels)", () => {
    const { container } = render(<ContextMenu x={0} y={0} items={items} onClose={vi.fn()} />);
    // The menu is not a descendant of the render container — it lives on body.
    expect(container.querySelector(".qzk-ctx")).toBeNull();
    expect(document.body.querySelector(".qzk-ctx")).toBeInTheDocument();
  });

  it("clamps a large popup into a small scaled viewport", () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 320 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 240 });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 300,
      bottom: 300,
      width: 300,
      height: 300,
      toJSON: () => ({}),
    });
    render(<ContextMenu x={310} y={230} items={items} onClose={vi.fn()} />);
    const popup = document.body.querySelector<HTMLElement>(".qzk-ctx");
    expect(popup).toHaveClass("fit");
    expect(popup).toHaveStyle({ left: "12px", top: "8px" });
    rect.mockRestore();
    Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
  });

  it("renders a shortcut hint without adding it to the accessible item name", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        items={[{ label: "Save", shortcutLabel: "CtrlS", run: vi.fn() }]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("menuitem", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByText("CtrlS")).toHaveClass("qz-shortcut");
  });

  it("renders a header, a checked action, and a swatch row", () => {
    const pick = vi.fn();
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[
          { header: "Series A" },
          { label: "Grid", run: vi.fn(), checked: true },
          { swatches: [{ key: "s1", title: "Series 1", css: "var(--series-1)", active: true, run: pick }] },
        ]}
      />,
    );
    expect(screen.getByText("Series A")).toHaveClass("qzk-ctx-header");
    expect(screen.getByRole("menuitemcheckbox", { name: "Grid" })).toHaveAttribute("aria-checked", "true");
    const sw = screen.getByTitle("Series 1");
    expect(sw).toHaveClass("active");
    fireEvent.click(sw);
    expect(pick).toHaveBeenCalledOnce();
  });

  it("opens a submenu flyout on hover and runs a nested leaf (then closes)", async () => {
    const leaf = vi.fn();
    const onClose = vi.fn();
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={onClose}
        items={[{ label: "More", submenu: [{ label: "Deep", run: leaf }] }]}
      />,
    );
    expect(screen.queryByText("Deep")).toBeNull(); // closed until hovered
    fireEvent.mouseEnter(screen.getByText("More").closest(".qzk-ctx-subwrap")!);
    fireEvent.click(await screen.findByText("Deep"));
    expect(leaf).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("clicking a hover-opened submenu parent keeps the flyout open", () => {
    // Origin-replacement live check: the click toggled the flyout shut, so
    // "Set As" (and every other submenu) closed under the pointer.
    render(<ContextMenu x={0} y={0} onClose={vi.fn()} items={[{ label: "More", submenu: [{ label: "Deep", run: vi.fn() }] }]} />);
    const parent = screen.getByText("More").closest("button")!;
    fireEvent.mouseEnter(parent.closest(".qzk-ctx-subwrap")!);
    fireEvent.click(parent);
    expect(screen.getByText("Deep")).toBeInTheDocument();
    fireEvent.click(parent); // and a second click still does not close it
    expect(screen.getByText("Deep")).toBeInTheDocument();
    expect(parent).toHaveAttribute("aria-expanded", "true");
  });

  it("a click (or Enter) on a closed submenu parent opens it and focuses its first item", () => {
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} onClose={onClose} items={[{ label: "More", submenu: [{ label: "Deep", run: vi.fn() }] }]} />);
    fireEvent.click(screen.getByText("More").closest("button")!); // no hover first: touch, or Enter's native click
    expect(document.activeElement).toBe(screen.getByText("Deep").closest("button"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(screen.queryByText("Deep")).toBeNull();
  });

  // Stacking order regression (2026-08-02): an OPEN context menu must paint
  // over every other overlay layer, or its "Got it" button / dwell tooltip
  // can visually occlude — or, worse, intercept clicks on — the menu. The
  // two layers that previously beat it: InteractionHints.tsx's first-run
  // card (zIndex 1200) and platform.css's `.qz-tip` dwell tooltip
  // (z-index: 2000). If this test starts failing after a deliberate zIndex
  // change elsewhere, raise ContextMenu's root/flyout zIndex to stay above
  // both — never lower this assertion.
  it("stacks above the InteractionHints card (1200) and the .qz-tip layer (2000)", async () => {
    const INTERACTION_HINTS_Z = 1200;
    const QZ_TIP_Z = 2000;
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[{ label: "More", submenu: [{ label: "Deep", run: vi.fn() }] }]}
      />,
    );
    const root = document.body.querySelector(".qzk-ctx") as HTMLElement;
    const rootZ = Number(root.style.zIndex);
    expect(rootZ).toBeGreaterThan(INTERACTION_HINTS_Z);
    expect(rootZ).toBeGreaterThan(QZ_TIP_Z);

    fireEvent.mouseEnter(screen.getByText("More").closest(".qzk-ctx-subwrap")!);
    const flyout = (await screen.findByText("Deep")).closest(".qzk-ctx") as HTMLElement;
    const flyoutZ = Number(flyout.style.zIndex);
    expect(flyoutZ).toBeGreaterThan(INTERACTION_HINTS_Z);
    expect(flyoutZ).toBeGreaterThan(QZ_TIP_Z);
  });

  it("carries ARIA menu roles: menu / menuitem / menuitemcheckbox + aria-disabled", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[
          { label: "Rename", run: vi.fn() },
          { label: "Grid", run: vi.fn(), checked: true },
          { label: "Nope", run: vi.fn(), disabled: true },
        ]}
      />,
    );
    expect(document.querySelector('[role="menu"]')).toBeInTheDocument();
    expect(screen.getByText("Rename").closest("button")).toHaveAttribute("role", "menuitem");
    const grid = screen.getByText("Grid").closest("button")!;
    expect(grid).toHaveAttribute("role", "menuitemcheckbox");
    expect(grid).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Nope").closest("button")).toHaveAttribute("aria-disabled", "true");
  });
});

// GUI_INTERACTION #8: keyboard-complete navigation. The first menuitem grabs
// DOM focus on mount (the `role=menu` container is `display: contents`, which
// a real browser cannot focus), so keys fired at `document.activeElement`
// always land on a menuitem.
describe("ContextMenu — keyboard navigation (GUI_INTERACTION #8)", () => {
  const nav: ContextMenuItem[] = [
    { label: "Alpha", run: vi.fn() },
    { separator: true },
    { label: "Beta", run: vi.fn(), disabled: true },
    { label: "Gamma", run: vi.fn() },
  ];

  it("opening focuses the first menuitem, and focus is on a real box (not display: contents)", () => {
    render(<ContextMenu x={0} y={0} items={nav} onClose={vi.fn()} />);
    const active = document.activeElement as HTMLElement;
    expect(active).toHaveAttribute("role", "menuitem");
    expect(active).toBe(screen.getByText("Alpha").closest("button"));
    // jsdom ignores `display: contents`; Chrome cannot focus such an element.
    expect(active.style.display).not.toBe("contents");
    // The role=menu container itself is never the keyboard target.
    expect(screen.getByRole("menu")).not.toBe(active);
  });

  it("Enter on the focused first item runs it; Escape closes", async () => {
    const run = vi.fn();
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={[{ label: "Only", run }]} onClose={onClose} />);
    await userEvent.keyboard("{Enter}");
    expect(run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("ArrowDown from the first item lands on a disabled one, which is focusable but inert (UX menus N2)", () => {
    // Deliberate change: disabled rows used to be skipped. They are `aria-disabled` now so keyboard and
    // screen-reader users can reach the reason (ARIA authoring practices for menus).
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={nav} onClose={onClose} />);
    expect(document.activeElement).toBe(screen.getByText("Alpha").closest("button"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    const beta = screen.getByText("Beta").closest("button")!;
    expect(document.activeElement).toBe(beta);
    expect(beta).toHaveAttribute("aria-disabled", "true");
    expect(beta).not.toHaveAttribute("disabled"); // natively enabled, so it can hold focus
    fireEvent.click(beta);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByText("Gamma").closest("button"));
  });

  it("a disabled row exposes its reason to assistive tech and the menu has an accessible name (N2, N13)", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        ariaLabel="Edit"
        items={[{ label: "Undo", run: vi.fn(), disabled: true, title: "Nothing to undo", shortcutLabel: "Ctrl+Z" }]}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("menu", { name: "Edit" })).toBeInTheDocument();
    const undo = screen.getByRole("menuitem", { name: "Undo" });
    expect(undo).toHaveAccessibleDescription("Nothing to undo");
    expect(undo).toHaveAttribute("aria-keyshortcuts", "Control+Z");
  });

  it("an unnamed root menu falls back to 'Context menu', a submenu is named after its parent", () => {
    render(<ContextMenu x={0} y={0} items={[{ label: "More", submenu: [{ label: "Inner", run: vi.fn() }] }]} onClose={vi.fn()} />);
    expect(screen.getByRole("menu", { name: "Context menu" })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(screen.getByRole("menu", { name: "More" })).toBeInTheDocument();
  });

  it("ArrowUp wraps from the first item to the last", () => {
    render(<ContextMenu x={0} y={0} items={nav} onClose={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByText("Alpha").closest("button"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" }); // wraps -> Gamma
    expect(document.activeElement).toBe(screen.getByText("Gamma").closest("button"));
  });

  it("Home/End jump to the first/last focusable item", () => {
    render(<ContextMenu x={0} y={0} items={nav} onClose={vi.fn()} />);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(screen.getByText("Gamma").closest("button"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(screen.getByText("Alpha").closest("button"));
  });

  it("a letter key type-ahead-jumps to the next matching item", () => {
    render(<ContextMenu x={0} y={0} items={nav} onClose={vi.fn()} />);
    fireEvent.keyDown(document.activeElement!, { key: "g" });
    expect(document.activeElement).toBe(screen.getByText("Gamma").closest("button"));
  });

  it("Esc closes AND returns focus to the element that was focused before the menu opened", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "trigger";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} items={nav} onClose={onClose} />);
    expect(document.activeElement).not.toBe(trigger); // the menu grabbed focus on open

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(trigger);
    document.body.removeChild(trigger);
  });

  it("ArrowRight opens a submenu and focuses its first item; ArrowLeft collapses back to the trigger", () => {
    const leaf = vi.fn();
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[{ label: "More", submenu: [{ label: "Deep", run: leaf }] }]}
      />,
    );
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }); // -> "More"
    expect(document.activeElement).toBe(screen.getByText("More").closest("button"));

    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(screen.getByText("Deep")).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByText("Deep").closest("button"));

    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(screen.queryByText("Deep")).toBeNull(); // flyout collapsed
    expect(document.activeElement).toBe(screen.getByText("More").closest("button"));
  });

  it("arrow keys, Home/End and type-ahead rove inside an open submenu and never leave it for the parent list (UX pass 5 m2)", () => {
    render(
      <ContextMenu
        x={0}
        y={0}
        onClose={vi.fn()}
        items={[
          { label: "Alpha", run: vi.fn() },
          { label: "Arrange", submenu: [{ label: "Dock all", run: vi.fn() }, { label: "Float all", run: vi.fn() }, { label: "Tile all", run: vi.fn() }] },
          { label: "Zulu", run: vi.fn() },
        ]}
      />,
    );
    const at = (name: string) => screen.getByText(name).closest("button");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }); // Alpha was focused on open: now Arrange
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" }); // Dock all
    expect(document.activeElement).toBe(at("Dock all"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(at("Float all"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(at("Tile all"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(at("Float all"));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(at("Tile all"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(at("Dock all"));
    fireEvent.keyDown(document.activeElement!, { key: "t" }); // type-ahead stays in the submenu, not "Zulu"/"Alpha"
    expect(document.activeElement).toBe(at("Tile all"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(at("Arrange"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" }); // the root list still roves
    expect(document.activeElement).toBe(at("Zulu"));
  });

  it("Enter activates the focused item via the button's native click-on-Enter behaviour", () => {
    const run = vi.fn();
    const onClose = vi.fn();
    render(<ContextMenu x={0} y={0} onClose={onClose} items={[{ label: "Go", run }]} />);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    const btn = screen.getByText("Go").closest("button")!;
    expect(document.activeElement).toBe(btn);
    // jsdom doesn't synthesize the native Enter-triggers-click behaviour real
    // browsers give a focused <button> — exercise the click it would fire.
    fireEvent.click(btn);
    expect(run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("ContextMenu: opening a submenu the pointer already previewed", () => {
  const items: ContextMenuItem[] = [{ label: "More", submenu: [{ label: "Deep", run: vi.fn() }] }];
  const previewed = async () => {
    render(<ContextMenu x={0} y={0} items={items} onClose={vi.fn()} />);
    const parent = screen.getByRole("menuitem", { name: "More" });
    fireEvent.mouseEnter(parent.closest(".qzk-ctx-subwrap")!);
    await screen.findByRole("menuitem", { name: "Deep" }); // the hover opens after its delay
    expect(parent).toHaveFocus(); // a hover preview does not take focus
    return parent;
  };

  it("ArrowRight moves focus into it", async () => {
    fireEvent.keyDown(await previewed(), { key: "ArrowRight" });
    expect(screen.getByRole("menuitem", { name: "Deep" })).toHaveFocus();
  });

  it("Enter (the button's native click) moves focus into it", async () => {
    fireEvent.click(await previewed());
    expect(screen.getByRole("menuitem", { name: "Deep" })).toHaveFocus();
  });
});
