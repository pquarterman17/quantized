import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HelpDialog from "./HelpDialog";
import { useHelp } from "../../store/help";
import { useCommands } from "../../store/commands";
import { useRelinkCommands } from "../../commands/relinkCommands";
import { useWorkbookTransferCommands } from "../../commands/workbookTransferCommands";
import { useProjectLockCommands } from "../../commands/projectLockCommands";
import { renderHook } from "@testing-library/react";

/** Match a help row by its title's FULL text — a highlighted title is split
 *  into per-character <mark> nodes, so getByText("full string") can't see it. */
function titleShown(name: string): boolean {
  return [...document.querySelectorAll(".qzk-help-title")].some((el) => el.textContent === name);
}

beforeEach(() => {
  useHelp.setState({ open: false, section: "search", query: "" });
  useCommands.setState({ menuCommands: [] });
});
afterEach(() => act(() => useHelp.getState().closeHelp()));

describe("HelpDialog", () => {
  it("renders nothing until opened", () => {
    const { container } = render(<HelpDialog />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens on the Topics tab and lists tools", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    expect(screen.getByRole("dialog", { name: "Help" })).toBeInTheDocument();
    expect(screen.getByText("Curve fit")).toBeInTheDocument();
    // The menu path is shown so the user knows where to find it.
    expect(screen.getAllByText(/^Analyze ▸ /)[0]).toBeInTheDocument();
  });

  it("filters the list as the user types", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "hyster" } });
    expect(titleShown("Hysteresis analysis")).toBe(true);
    expect(titleShown("Curve fit")).toBe(false);
  });

  it("finds a tool by a keyword that isn't in its title", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "coercivity" } });
    expect(titleShown("Hysteresis analysis")).toBe(true);
  });

  it("searches Plot commands by their plain-language descriptions", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "discontinuous" },
    });
    expect(titleShown("Break x-axis at gaps")).toBe(true);
    // The Y break (an Axis-dialog property, listed with it under Plot ▸ Axes)
    // is discontinuous as well, so both answer.
    expect(titleShown("Break y-axis")).toBe(true);
    expect(screen.getAllByText("Plot ▸ Axes")).toHaveLength(2);
  });

  it("searches File and Data commands by outcomes rather than menu labels", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "recovery snapshot" },
    });
    expect(titleShown("Delete recovery copy")).toBe(true);

    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "matching values" },
    });
    expect(titleShown("Join by key")).toBe(true);
  });

  it("shows an empty state for no matches", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "zzxqwv" } });
    expect(screen.getByText("No matching topics")).toBeInTheDocument();
  });

  it("switches to the Keyboard & mouse tab and shows shortcut rows", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.click(screen.getByRole("tab", { name: "Keyboard & mouse" }));
    expect(screen.getByText("Open the command palette")).toBeInTheDocument();
    // No search box on that tab.
    expect(screen.queryByLabelText("Search help")).not.toBeInTheDocument();
  });

  it("can be opened directly to a section", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp("shortcuts"));
    expect(screen.getByRole("tab", { name: "Keyboard & mouse" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("opens from contextual help with the relevant topic already filtered", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openTopic("axis scale"));
    expect(screen.getByLabelText("Search help")).toHaveValue("axis scale");
    expect(titleShown("Cycle Y axis scale")).toBe(true);
  });

  it("closes on the backdrop, the Close button, and Escape", async () => {
    const { container } = render(<HelpDialog />);

    act(() => useHelp.getState().openHelp());
    fireEvent.mouseDown(container.querySelector(".qz-overlay-backdrop")!);
    expect(useHelp.getState().open).toBe(false);

    act(() => useHelp.getState().openHelp());
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(useHelp.getState().open).toBe(false);

    act(() => useHelp.getState().openHelp());
    fireEvent.keyDown(window, { key: "Escape" });
    // Escape now goes through the ordered registry (`lib/escapeStack.ts`,
    // BUG-018), whose walk is deferred one macrotask, so wait on the STATE the
    // close produces rather than reading it in the same tick.
    await waitFor(() => expect(useHelp.getState().open).toBe(false));
  });

  it("resets the query between opens", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "hyster" } });
    act(() => useHelp.getState().closeHelp());
    act(() => useHelp.getState().openHelp());
    expect(screen.getByLabelText("Search help")).toHaveValue("");
  });
  it("search covers import formats, not just tools", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "xrdml" } });
    expect(titleShown("PANalytical XRDML")).toBe(true);
  });

  it("the Importing data tab lists formats grouped by category", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp("importing"));
    expect(screen.getByRole("tab", { name: "Importing data" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("OriginLab project")).toBeInTheDocument();
    expect(screen.getByText("X-ray & diffraction")).toBeInTheDocument();
    // The extension chip is shown so the user knows what to pick.
    expect(screen.getByText(".xrdml")).toBeInTheDocument();
    // No search box on a browse tab.
    expect(screen.queryByLabelText("Search help")).not.toBeInTheDocument();
  });
  it("the From Origin tab maps Origin workflows to quantized", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp("origin"));
    expect(screen.getByRole("tab", { name: "From Origin" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Analysis ▸ Fitting (linear / nonlinear)")).toBeInTheDocument();
  });

  it("search covers Origin migration tips too", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "fitting" } });
    expect(titleShown("Analysis ▸ Fitting (linear / nonlinear)")).toBe(true);
  });

  it("search covers JMP migration tips too", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: "jsl script" } });
    expect(titleShown("File > Save / Run Script (JSL scripts save and replay an analysis sequence)")).toBe(true);
  });

  it("the From JMP tab maps JMP workflows to quantized", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp("jmp"));
    expect(screen.getByRole("tab", { name: "From JMP" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Data > New column from formula (computed column)")).toBeInTheDocument();
  });
});

describe("HelpDialog search includes registry-published commands (P3.1 gap)", () => {
  // relinkCommands.ts, workbookTransferCommands.ts, and projectLockCommands.ts
  // publish through the runtime registry (store/commands.ts's useCommands),
  // not buildAppActions — the same pattern CommandPalette already merges on
  // open. Help must merge it too, or these commands are real but unfindable.

  it("finds 'Relink sources…' once its command hook has mounted", () => {
    renderHook(() => useRelinkCommands());
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "relink" },
    });
    expect(titleShown("Relink sources")).toBe(true);
  });

  it("finds 'Paste workbook' once its command hook has mounted", () => {
    renderHook(() => useWorkbookTransferCommands());
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "cross-instance" },
    });
    expect(titleShown("Paste workbook")).toBe(true);
  });

  it("finds 'Take over editing' and 'Open as copy' once their command hook has mounted", () => {
    renderHook(() => useProjectLockCommands());
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "stale" },
    });
    expect(titleShown("Take over editing")).toBe(true);

    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "read-only" },
    });
    expect(titleShown("Open as copy")).toBe(true);
  });

  it("merges the registry only on open (snapshot discipline, matching CommandPalette)", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "relink" },
    });
    expect(titleShown("Relink sources")).toBe(false);

    // Published only after Help is already open — a later re-open should pick it up.
    renderHook(() => useRelinkCommands());
    act(() => useHelp.getState().closeHelp());
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "relink" },
    });
    expect(titleShown("Relink sources")).toBe(true);
  });

  // Regression guard (Part A instruction): any FUTURE command published
  // through the registry with a description must reach Help automatically,
  // without a code change here — this is what actually prevents a repeat of
  // the P3.1 gap (a hand-listed catalog silently missing a new command).
  it("guard: an arbitrary described registry command becomes searchable with no HelpDialog change", () => {
    useCommands.getState().setMenuCommands("test-guard", [
      {
        id: "future-registry-command",
        group: "File",
        label: "Frobnicate the widget",
        description: "A hypothetical future command published only through the registry.",
        run: vi.fn(),
      },
    ]);
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "frobnicate" },
    });
    expect(titleShown("Frobnicate the widget")).toBe(true);
  });

  // Safety: a registry command with no description must not crash Help
  // (actionToHelpItem throws on a missing description) or otherwise appear.
  it("a registry command with no description is silently skipped, not thrown", () => {
    useCommands.getState().setMenuCommands("test-guard", [
      {
        id: "no-desc",
        group: "File",
        label: "Undocumented registry command",
        run: vi.fn(),
      },
    ]);
    render(<HelpDialog />);
    expect(() => act(() => useHelp.getState().openHelp())).not.toThrow();
    fireEvent.change(screen.getByLabelText("Search help"), {
      target: { value: "Undocumented registry command" },
    });
    expect(titleShown("Undocumented registry command")).toBe(false);
  });
});

describe("HelpDialog startup boundary", () => {
  const overlaysSrc = Object.values(
    import.meta.glob("../../AppOverlayPanels.tsx", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] as string;

  it("loads the catalog only after the standalone Help store opens", () => {
    // UX-003: lazyPanel() now also takes a distinguishable label (review
    // finding #6 — every panel used to share "Panel"), so the exact call
    // text gained a second argument; the seam itself is unchanged.
    expect(overlaysSrc).toContain(
      'const HelpDialog = lazyPanel(() => import("./components/overlays/HelpDialog"), "HelpDialog")',
    );
    expect(overlaysSrc).toContain("{helpOpen && <HelpDialog />}");
  });
});

// REVIEW ROUND. The registry merge is deliberately open-ended so a FUTURE
// capability command reaches Help with no edit here — which also means a future
// PER-ENTITY publisher would silently pour one row per object into Help, with
// whatever it uses as `description` (Recent Projects uses the absolute path).
// That is exactly what the first cut did. Enforce the rule rather than trusting
// the next author to remember it.
describe("Help search excludes per-entity commands (review round)", () => {
  function searchFor(term: string): void {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    fireEvent.change(screen.getByLabelText("Search help"), { target: { value: term } });
  }

  it("does not list a per-entity command, even though it has a description", () => {
    act(() =>
      useCommands.getState().setMenuCommands("perEntityGuard", [
        {
          id: "recent-project-/Users/x/proj/Anneal.dwk",
          group: "File",
          label: "Open recent project: Anneal",
          description: "/Users/x/proj/Anneal.dwk",
          perEntity: true,
          run: () => {},
        },
      ]),
    );
    searchFor("Anneal");
    expect(titleShown("Open recent project: Anneal")).toBe(false);
  });

  // POSITIVE CONTROL — without this, the exclusion above would also pass if the
  // registry merge were broken outright, which is the failure mode this whole
  // slice exists to prevent.
  it("still lists a described CAPABILITY command from the same registry", () => {
    act(() =>
      useCommands.getState().setMenuCommands("perEntityGuard", [
        {
          id: "guard-capability",
          group: "File",
          label: "Do a guarded thing",
          description: "Does the guarded thing to the current dataset.",
          run: () => {},
        },
      ]),
    );
    searchFor("guarded");
    expect(titleShown("Do a guarded thing")).toBe(true);
  });
});

// R1 (P3.3): focus-in/Escape/restore driven via userEvent at
// document.activeElement (not fireEvent.keyDown on the box) — the bug class
// here is "the handler exists but the key never reaches it".
describe("HelpDialog focus-in / Escape / restore (P3.3 R1)", () => {
  it("moves focus into the Search box when the Topics tab is showing (pre-existing behaviour, now composed with the shared trap/restore)", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    expect(screen.getByLabelText("Search help")).toHaveFocus();
  });

  it("falls back to the shared hook's default — the first Tab stop, the SELECTED tab (roving tabindex) — on any OTHER tab", () => {
    useHelp.setState({ open: false, section: "shortcuts", query: "" });
    render(<HelpDialog />);
    act(() => useHelp.setState({ open: true }));
    expect(screen.getByRole("tab", { name: "Keyboard & mouse" })).toHaveFocus();
  });

  it("Escape (via the keyboard) closes it and gives focus back to the opener", async () => {
    const user = userEvent.setup();
    render(
      <>
        <button type="button">opener</button>
        <HelpDialog />
      </>,
    );
    const opener = screen.getByRole("button", { name: "opener" });
    opener.focus();

    act(() => useHelp.getState().openHelp());
    expect(opener).not.toHaveFocus();

    await user.keyboard("{Escape}");
    expect(useHelp.getState().open).toBe(false);
    expect(opener).toHaveFocus();
  });

  // BUG-018 acceptance criterion, stated on its own rather than as a side
  // effect of the restore case above: the Search tab's landing spot IS the
  // search `<input>`, and `escapeStack`'s `isEditingTarget` bail would make
  // Escape from there dead (measured on the reverted `window`-layer attempt —
  // nothing happened, twice). The `modal` layer suspends that bail.
  it("Escape from the search box — the landing spot — still closes it", async () => {
    const user = userEvent.setup();
    render(<HelpDialog />);
    act(() => useHelp.getState().openHelp());
    const box = screen.getByLabelText("Search help");
    expect(box).toHaveFocus();
    expect(box.tagName).toBe("INPUT"); // the exact shape `isEditingTarget` bails on

    await user.keyboard("{Escape}");
    await waitFor(() => expect(useHelp.getState().open).toBe(false));
  });
});

describe("What moved", () => {
  it("lists old places with new ones when asked for by name", () => {
    render(<HelpDialog />);
    act(() => useHelp.getState().openTopic("What moved"));
    expect(titleShown("What moved: Tools ▸ Calculators")).toBe(true);
    expect(screen.getByText("Now: Analyze ▸ Utilities ▸ Calculators…")).toBeInTheDocument();
  });
});
