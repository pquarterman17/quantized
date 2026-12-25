// Plan 6.4: failed imports are ONE card naming each file and what was wrong with
// it, with the answers that apply -- driven through the real card, waiting on
// rendered/store STATE. (Ported from the failure-toast suite it replaces.)

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ImportProblemsCard from "../components/overlays/import/ImportProblemsCard";
import Toaster from "../components/overlays/Toaster";
import { dropImportProblem, useImportSurfaces } from "../store/importSurfaces";
import { toast, useToasts } from "../store/toasts";
import { useApp } from "../store/useApp";
import { wizardCanRead } from "./importFailureHint";
import { importFailureHeadline, reportImportFailures } from "./importProblems";
import { useWizardHandoff } from "./wizardHandoff";

const NO_PARSER = "garbage.dat: no parser registered for 'garbage.dat' (extension '.dat')";

vi.mock("./api", async (original) => ({
  ...(await original<object>()),
  guessImportSettings: vi.fn(async () => ({})),
  parseImportText: vi.fn(async (text: string) =>
    text.startsWith("comma")
      ? { time: [1], values: [[2.5]], labels: ["b"], units: [""], metadata: { notes: ["Column(s) read with ',' as the decimal separator: a, b."] } }
      : text.startsWith("words")
      ? { time: [NaN], values: [[NaN]], labels: ["a"], units: [""], metadata: {} }
      : { time: [1, 2], values: [[3], [4]], labels: ["y"], units: [""], metadata: {} },
  ),
}));

const card = () => screen.getByRole("region", { name: "Import problems" });
const button = (name: string) => screen.queryByRole("button", { name });
const report = (name: string, technical: string, file?: File) =>
  act(() => reportImportFailures([{ item: file ?? `/d/${name}`, name, technical }], { added: 0, total: 1 }));

beforeEach(() => {
  useImportSurfaces.setState({ problems: [], landed: "", paste: null });
  useToasts.setState({ toasts: [] });
  useWizardHandoff.setState({ file: null });
  useApp.setState({ importWizardOpen: false, status: "", datasets: [] });
});
afterEach(cleanup);

describe("importFailureHeadline for a JPK force map", () => {
  it("names the format in plain words, with no quoted file name or parser jargon", () => {
    const technical = "map.jpk: 'map.jpk': a JPK force-map file (JPK / Bruker NanoWizard). Quantized does not read this format yet.";
    expect(importFailureHeadline("map.jpk", technical)).toBe("Couldn't read map.jpk — a JPK force-map file (JPK / Bruker NanoWizard). Quantized does not read this format yet.");
  });
});

describe("importFailureHeadline", () => {
  it("is plain language, with no parser jargon", () => {
    const h = importFailureHeadline("garbage.dat", NO_PARSER);
    expect(h).toBe("Couldn't read garbage.dat — the format wasn't recognised.");
    expect(h).not.toMatch(/parser|registered/);
  });
  it.each([
    ["empty.csv", "empty.csv: file empty or only comments: empty.csv", "Couldn't read empty.csv — the file is empty."],
    ["h.csv", "h.csv: no data rows: the file holds only a header (h.csv)", "Couldn't read h.csv — it has a header but no data rows."],
    [
      "eu.csv",
      "eu.csv: Column 'T' in eu.csv writes numbers like '2,000', where the comma could be a decimal or a thousands separator ('1,500' is 1.5 or 1500); pick the decimal separator (Point or Comma) in the Import Wizard.",
      "Couldn't read eu.csv — its commas could be decimals or thousands separators — pick the decimal separator under Import with options.",
    ],
  ])("names the backend's reason for %s in plain words (UX audit 8 #7)", (name, technical, headline) => {
    expect(importFailureHeadline(name, technical)).toBe(headline);
  });
  it("names a down server as the cause, not the file", () => {
    expect(importFailureHeadline("a.csv", "a.csv: Failed to fetch")).toMatch(/not responding/);
  });
});

describe("the import problems card", () => {
  it("Import with options… hands the uploaded file to the wizard", async () => {
    const file = new File(["\x00\x01"], "garbage.dat");
    render(<ImportProblemsCard />);
    report("garbage.dat", NO_PARSER, file);
    expect(card()).toHaveTextContent("Couldn't read garbage.dat — the format wasn't recognised.");
    fireEvent.click(screen.getByRole("button", { name: "Import with options…" }));
    await waitFor(() => expect(useApp.getState().importWizardOpen).toBe(true));
    expect(useWizardHandoff.getState().file).toBe(file);
  });

  it("Details holds the technical text and Copy details copies every file's", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<ImportProblemsCard />);
    report("garbage.dat", NO_PARSER);
    report("a.csv", "a.csv: file empty or only comments: a.csv");
    expect(within(screen.getByRole("listitem", { name: "garbage.dat" })).getByText(NO_PARSER)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy details" }));
    await waitFor(() => expect(useApp.getState().status).toBe("copied import details"));
    expect(writeText).toHaveBeenCalledWith(`${NO_PARSER}\na.csv: file empty or only comments: a.csv`);
    vi.unstubAllGlobals();
  });

  it("is one card for several files and several batches; Skip and Skip all answer them", () => {
    render(<ImportProblemsCard />);
    act(() =>
      reportImportFailures(
        ["a.csv", "b.csv"].map((n) => ({ item: `/d/${n}`, name: n, technical: `${n}: file empty or only comments: ${n}` })),
        { added: 3, total: 5 },
      ),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("2 files couldn't be imported");
    expect(card()).toHaveTextContent("Imported 3 of 5 files.");
    report("c.dat", "c.dat: no parser registered for 'c.dat'");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(screen.getByRole("listitem", { name: "a.csv" })).getByRole("button", { name: "Skip" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Skip all" }));
    expect(useImportSurfaces.getState().problems).toEqual([]);
  });

  it("a second failure of the same file replaces its row, and a later import drops it", () => {
    report("a.csv", "a.csv: file empty or only comments");
    report("b.csv", "b.csv: file empty or only comments");
    report("a.csv", "a.csv: file empty or only comments");
    expect(useImportSurfaces.getState().problems).toHaveLength(2);
    act(() => dropImportProblem("/d/a.csv"));
    expect(useImportSurfaces.getState().problems.map((p) => p.name)).toEqual(["b.csv"]);
  });

  it.each([
    ["not found", "gone.dat: file not found", /wasn't found/],
    ["permission", "a.dat: permission denied", /permission was denied/],
    ["server error", "a.dat: 500 internal server error", /server hit an error/],
  ])("a %s failure is not blamed on parsing and offers only Skip", (_n, msg, headline) => {
    render(<ImportProblemsCard />);
    report(msg.split(":")[0], msg, new File(["1"], msg.split(":")[0]));
    expect(card().textContent).toMatch(headline);
    expect(button("Import with options…")).toBeNull();
    expect(button("Try as text")).toBeNull();
    expect(button("Skip")).toBeInTheDocument();
  });

  it("classifies the message, not the file name, and a parser's own 'not found' is still a parse failure", () => {
    render(<ImportProblemsCard />);
    report("permission_slip.dat", "permission_slip.dat: no parser registered for 'permission_slip.dat'");
    expect(card()).toHaveTextContent("the format wasn't recognised");
    report("x.csv", "x.csv: bad numeric value at line 404");
    expect(screen.getByRole("listitem", { name: "x.csv" })).toHaveTextContent("couldn't be parsed");
    report("x.csv", "x.csv: header row not found");
    expect(screen.getAllByRole("button", { name: "Import with options…" })).toHaveLength(2);
  });

  it("keeps a binary container's own advice visible and offers no reading answers", () => {
    render(<ImportProblemsCard />);
    report("broken.opju", "broken.opju: file is truncated — re-save it from Origin", new File(["x"], "broken.opju"));
    expect(card()).toHaveTextContent("file is truncated — re-save it from Origin");
    expect(button("Import with options…")).toBeNull();
    expect(button("Try as text")).toBeNull();
  });

  it("offers no Try as text for a desktop path (there is no uploaded file to read)", () => {
    render(<ImportProblemsCard />);
    report("garbage.dat", NO_PARSER);
    expect(button("Import with options…")).toBeInTheDocument();
    expect(button("Try as text")).toBeNull();
  });

  it("Try as text imports a numeric table as one dataset and says what it read", async () => {
    render(<ImportProblemsCard />);
    report("garbage.dat", NO_PARSER, new File(["1 3\n2 4"], "garbage.dat"));
    fireEvent.click(screen.getByRole("button", { name: "Try as text" }));
    await waitFor(() => expect(useImportSurfaces.getState().problems).toEqual([]));
    expect(useApp.getState().datasets.map((d) => d.name)).toEqual(["garbage.dat"]);
    expect(useApp.getState().status).toBe("Read garbage.dat as text: 2 rows, 1 data column");
  });

  it.each([
    ["words only\n", /holds no numbers/],
    ["\x00\x00\x01\x02", /not a text file/],
  ])("Try as text adds nothing for %j, and the row says why", async (content, why) => {
    render(<ImportProblemsCard />);
    report("garbage.dat", NO_PARSER, new File([content], "garbage.dat"));
    fireEvent.click(screen.getByRole("button", { name: "Try as text" }));
    expect(await screen.findByText(why)).toBeInTheDocument();
    expect(useApp.getState().datasets).toEqual([]);
    expect(useImportSurfaces.getState().problems).toHaveLength(1);
  });

  it("Try as text says what the reader noted, as Paste and the sheet do", async () => {
    render(<ImportProblemsCard />);
    report("sp.lab", "sp.lab: no parser registered for 'sp.lab'", new File(["comma"], "sp.lab"));
    fireEvent.click(screen.getByRole("button", { name: "Try as text" }));
    const said = "Read sp.lab as text: 1 row, 1 data column. Column(s) read with ',' as the decimal separator: a, b.";
    await waitFor(() => expect(useApp.getState().status).toBe(said));
    expect(useToasts.getState().toasts.map((t) => [t.msg, t.kind])).toEqual([[said, "info"]]);
  });
});

describe("the problems card from the keyboard", () => {
  const rowButtons = (name: string) => within(screen.getByRole("listitem", { name })).getAllByRole("button");
  const two = () => {
    report("a.csv", "a.csv: file empty or only comments");
    report("b.csv", "b.csv: file empty or only comments");
  };
  const skip = (name: string) => {
    const b = within(screen.getByRole("listitem", { name })).getByRole("button", { name: "Skip" });
    act(() => b.focus());
    fireEvent.click(b);
  };

  it("takes focus when it appears and nothing else holds it", () => {
    render(<ImportProblemsCard />);
    two();
    expect(document.activeElement).toBe(rowButtons("a.csv")[0]);
  });

  it("leaves focus where the user is working", () => {
    render(<><input aria-label="elsewhere" /><ImportProblemsCard /></>);
    act(() => screen.getByLabelText("elsewhere").focus());
    two();
    expect(document.activeElement).toBe(screen.getByLabelText("elsewhere"));
  });

  it("answering a row moves focus to the next one, or the previous at the end", () => {
    render(<ImportProblemsCard />);
    two();
    report("c.csv", "c.csv: file empty or only comments");
    skip("b.csv");
    expect(document.activeElement).toBe(rowButtons("c.csv")[0]);
    skip("c.csv");
    expect(document.activeElement).toBe(rowButtons("a.csv")[0]);
  });

  it.each(["Skip", "Skip all"])("%s on the last rows hands focus back where it came from, not to <body>", (name) => {
    const Host = () => {
      const open = useImportSurfaces((s) => s.problems.length > 0);
      return (
        <>
          <input aria-label="elsewhere" />
          {open && <ImportProblemsCard />}
        </>
      );
    };
    render(<Host />);
    act(() => screen.getByLabelText("elsewhere").focus());
    report("a.csv", "a.csv: file empty or only comments");
    if (name === "Skip all") report("b.csv", "b.csv: file empty or only comments");
    const b = screen.getByRole("button", { name });
    act(() => b.focus()); // Tab from the field
    fireEvent.focus(b, { relatedTarget: screen.getByLabelText("elsewhere") });
    fireEvent.click(b);
    expect(screen.queryByRole("region", { name: "Import problems" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("elsewhere"));
  });

  it("Hide collapses it without answering; Show and a new failure open it again", () => {
    render(<ImportProblemsCard />);
    two();
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(screen.queryByRole("listitem")).toBeNull();
    expect(card()).toHaveTextContent("2 files couldn't be imported");
    expect(useImportSurfaces.getState().problems).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Hide" }));
    report("c.csv", "c.csv: file empty or only comments");
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("Escape from the card or from an unfocused page collapses it; from a field it does not", async () => {
    render(<><input aria-label="elsewhere" /><ImportProblemsCard /></>);
    two();
    const field = screen.getByLabelText("elsewhere");
    act(() => field.focus());
    fireEvent.keyDown(field, { key: "Escape" });
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    act(() => rowButtons("a.csv")[0].focus());
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listitem")).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Show" }));
  });
});

// The Toaster's grouping was first written for failure toasts; it stays covered here.
describe("grouped toasts (UX audit 8 #9)", () => {
  const group = { key: "g", summary: (n: number) => `${n} files couldn't be read` };
  const fail = (name: string) => toast(`Couldn't read ${name} — the file is empty.`, "danger", { group, actions: [{ label: "Copy", onClick: () => {} }] });

  // GROUP_AFTER is 1 (UX10 P2-7): the stack stays short, so a second failure already folds.
  it("one failure stays a rectangle with a × button; two fold into one grouped toast", () => {
    render(<Toaster />);
    act(() => fail("a.csv"));
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveClass("rect");
    expect(screen.getAllByRole("button", { name: "Dismiss notification" })).toHaveLength(1);
    act(() => fail("b.csv"));
    expect(screen.getByRole("alert")).toHaveTextContent("2 files couldn't be read");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss notification" })[0]);
    expect(useToasts.getState().toasts).toHaveLength(1);
  });

  it("three failures render as one grouped toast; Show lists them, × dismisses them all", () => {
    render(<Toaster />);
    act(() => ["a.csv", "b.csv", "c.csv"].forEach(fail));
    const grouped = screen.getByRole("alert");
    expect(grouped).toHaveTextContent("3 files couldn't be read");
    expect(screen.queryByText(/Couldn't read a\.csv/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getAllByRole("alert")).toHaveLength(3);
    expect(screen.getByText(/Couldn't read a\.csv — the file is empty/)).toBeInTheDocument();
    cleanup();
    useToasts.setState({ toasts: [] });
    render(<Toaster />);
    act(() => ["d.csv", "e.csv", "f.csv"].forEach(fail));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(useToasts.getState().toasts).toHaveLength(0);
  });

  it("Show from a hovered, focused group lifts its holds (the toasts still time out) and parks focus on the stack", () => {
    vi.useFakeTimers();
    try {
      render(<Toaster />);
      act(() => ["a.csv", "b.csv", "c.csv"].forEach(fail));
      const grouped = screen.getByRole("alert");
      fireEvent.mouseEnter(grouped);
      const show = screen.getByRole("button", { name: "Show" });
      act(() => show.focus());
      fireEvent.click(show);
      expect(screen.getAllByRole("alert")).toHaveLength(3);
      // Not stranded on <body>, where Delete removes the active dataset.
      expect(document.activeElement).not.toBe(document.body);
      act(() => void vi.advanceTimersByTime(60_000));
      expect(useToasts.getState().toasts).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a file Quantized knows and sends elsewhere", () => {
  it("shows that advice, and does not offer the wizard", () => {
    const why = "a Gatan DigitalMicrograph file. Quantized does not read electron-microscopy files; open it in FermiViewer.";
    const message = `scan.dm4: 'scan.dm4': ${why}`;
    expect(importFailureHeadline("scan.dm4", message)).toBe(`Couldn't read scan.dm4 — ${why}`);
    expect(wizardCanRead("scan.dm4", message)).toBe(false);
    expect(wizardCanRead("data.zip", "data.zip: 'data.zip': a ZIP archive. Unpack it first, then import the data files inside.")).toBe(false);
    expect(wizardCanRead("scan.dat", "scan.dat: no numbers")).toBe(true);
  });
});
