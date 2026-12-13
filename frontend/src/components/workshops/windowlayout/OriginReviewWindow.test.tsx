// The Origin migration review as a window of the window layout (WORKBENCH gap audit 2.3), mounted in the
// real layout host with the real review: a request opens it, a repeat raises it, a restore reopens it
// quietly, resolving an issue updates it, the other windows and bindings are left alone, the Library's
// "Review import" resumes it, and closing returns focus. Every assertion reads the store or the DOM.

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { defaultPlotView, type PlotWindow } from "../../../lib/plotview";
import type { Dataset, OriginFigure } from "../../../lib/types";
import { dock, emptyLayout } from "../../../lib/windowLayout/ops";
import { openOriginMigrationReview } from "../../../lib/workflowWorkspace";
import { checkInvariants } from "../../../test/windowLayoutInvariants";
import { loadOriginApplyLibs } from "../../../store/originApplyLibs";
import {
  originReview,
  resetOriginReviewForTests,
} from "../../../store/originReviewWindow";
import { useApp } from "../../../store/useApp";
import OriginFidelitySection from "../../Library/OriginFidelitySection";
import LayoutHost from "./LayoutHost";

vi.mock("../../Stage/PlotStage", () => ({
  default: () => <div data-testid="plot-stage" />,
}));
vi.mock("../../windows/BackgroundPlotWindow", () => ({
  default: ({ windowId }: { windowId: string }) => (
    <div data-testid={`bg-${windowId}`} />
  ),
}));
vi.mock("../../Inspector/Inspector", () => ({
  default: () => <aside className="qzk-inspector" data-testid="inspector" />,
}));
vi.mock("../../Stage/worksheet/WorksheetPane", () => ({
  default: ({ datasetId }: { datasetId: string }) => (
    <div data-testid={`grid-${datasetId}`} />
  ),
}));
vi.mock("../../windows/useWindowCommands", () => ({
  useWindowCommands: () => {},
}));
vi.mock("../../history/useHistoryCommands", () => ({
  useHistoryCommands: () => {},
}));
vi.mock("../../../commands/recentProjectsCommands", () => ({
  useRecentProjectsCommands: () => {},
}));
vi.mock("../../../commands/relinkCommands", () => ({
  useRelinkCommands: () => {},
}));
vi.mock("../../../commands/workbookTransferCommands", () => ({
  useWorkbookTransferCommands: () => {},
}));
vi.mock("../../../commands/projectLockCommands", () => ({
  useProjectLockCommands: () => {},
}));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
beforeAll(async () => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  await loadOriginApplyLibs();
});
afterAll(() => {
  vi.unstubAllGlobals();
  width(1024);
});

const sheet = (
  id: string,
  name: string,
  book: string,
  pending = false,
): Dataset =>
  ({
    id,
    name,
    data: {
      time: [1, 2],
      values: [[3], [4]],
      labels: ["Y"],
      units: [""],
      metadata: { origin_book: book, origin_column_names: ["B"] },
    },
    ...(pending ? { pending: { rows: 2 } } : {}),
  }) as unknown as Dataset;
const figure = (name: string, book: string): OriginFigure => ({
  name,
  x_from: 0,
  x_to: 2,
  x_log: false,
  y_from: 0,
  y_to: 5,
  y_log: false,
  n_curves: 1,
  annotations: [],
  curves: [{ book, x: "", y: "B" }],
  fidelity: { status: "exact", recovered: [], omissions: [] },
});
const manifest = (stem: string) => ({
  id: stem,
  stem,
  siblingIds: ["d1", "d2"],
  manifest: {
    version: 1,
    container: "opj",
    status: "best_effort",
    graph_records_total: 2,
    graph_records_actionable: 2,
    graph_records_filtered: 0,
    omissions: [],
    filtered_figures: [],
  },
});
// One fixable issue (its book is not imported) and one that is already recovered.
const fixable = () => ({
  id: "bad",
  stem: "proj",
  siblingIds: ["d1"],
  datasetId: null,
  figure: figure("Broken graph", "Missing"),
});
const good = () => ({
  id: "good",
  stem: "proj",
  siblingIds: ["d1"],
  datasetId: "d1",
  figure: figure("Recovered graph", "Book1"),
});

const win = (id: string, datasetId: string, x: number): PlotWindow => ({
  id,
  kind: "plot",
  title: `Graph ${id}`,
  datasetId,
  geometry: { x, y: 40, w: 480, h: 360 },
  z: 1,
  winState: "normal",
  view: defaultPlotView(),
  bg: "theme",
  linkGroup: null,
  pinned: false,
});

const s = () => useApp.getState();
const L = () => s().windowLayout!;
const REF = "tool:origin-review" as const;
const live = () => screen.getByTestId("wl-live").textContent ?? "";
const reviewFrame = () =>
  document.querySelector(
    `[data-wl-window="${REF}"], [data-tool-window="origin-review"]`,
  );
const width = (px: number) =>
  void ((window as { innerWidth: number }).innerWidth = px);

function seed(over: Partial<ReturnType<typeof s>> = {}) {
  localStorage.clear();
  width(1440); // docks (under 1280 px a new tool window floats)
  resetOriginReviewForTests();
  let l = dock(dock(emptyLayout(), "plot:w1", "centre"), "data", "right");
  l = {
    ...l,
    data: { pinned: "d1", follow: "plot" },
    pins: { analysis: "d1" },
  };
  useApp.setState({
    datasets: [
      sheet("d1", "Book1", "Book1"),
      sheet("d2", "Other", "Other", true),
    ],
    activeId: "d1",
    selectedIds: ["d1"],
    worksheetId: "d1",
    plotWindows: [win("w1", "d1", 40)],
    focusedWindowId: "w1",
    layoutMode: "windows",
    windowLayout: l,
    leftCollapsed: false,
    stageTab: "plot",
    originFidelity: [manifest("proj")],
    originFigures: [fixable(), good()],
    ...over,
  } as never);
  useApp.setState({ originFidelitySectionExpanded: true } as never);
}
beforeEach(() => seed());

const request = (id = "proj") =>
  act(() => {
    openOriginMigrationReview(id);
    s().setStageTab("technique");
  });
// Opening a tool window focuses its title bar from an animation frame (ToolWindowsSync): that is the state
// to wait for before a test moves focus itself.
const openFocusSettled = () =>
  waitFor(() =>
    expect(
      (document.activeElement as HTMLElement).closest(
        ".qzk-wl-title, .qzk-win-title",
      ),
    ).not.toBeNull(),
  );
const heading = () => screen.findByRole("heading", { name: "proj" });

describe("the Origin review window", () => {
  it("a request opens the existing review in a window, not the classic fallback", async () => {
    render(<LayoutHost />);
    request();
    expect(await heading()).toBeTruthy();
    expect(screen.queryByText(/not in the window layout yet/)).toBeNull();
    expect(s().stageTab).toBe("plot");
    expect(L().placements[REF]).toMatchObject({ open: true });
    expect(
      reviewFrame()?.contains(
        screen.getByRole("heading", { name: "Broken graph" }),
      ),
    ).toBe(true);
    expect(live()).toContain("Origin import review docked"); // the layout's own sentence for a new window
    // A pending (lazy) workbook is visible in the review itself.
    expect(
      within(reviewFrame() as HTMLElement).getByText("1 load on first use"),
    ).toBeTruthy();
    checkInvariants(L());
  });

  it("a repeat request raises the same window and keeps the user's place in it", async () => {
    render(<LayoutHost />);
    request();
    await heading();
    fireEvent.click(screen.getByRole("button", { name: /^All graphs/ }));
    expect(
      await screen.findByRole("heading", { name: "Recovered graph" }),
    ).toBeTruthy();
    const node = reviewFrame();
    request();
    await waitFor(() => expect(live()).toContain("brought forward"));
    expect(
      document.querySelectorAll(
        `[data-wl-window="${REF}"], [data-tool-window="origin-review"]`,
      ),
    ).toHaveLength(1);
    expect(reviewFrame()).toBe(node); // not remounted
    expect(
      screen.getByRole("heading", { name: "Recovered graph" }),
    ).toBeTruthy(); // the filter survived
  });

  it("a restore (the host mounting with the request in force) reopens it without an announcement", async () => {
    act(() => {
      openOriginMigrationReview("proj");
      s().setStageTab("technique");
    });
    render(<LayoutHost />);
    expect(await heading()).toBeTruthy();
    expect(L().placements[REF]?.open).toBe(true);
    expect(live()).not.toContain("opened in a window");
    expect(live()).not.toContain("brought forward");
  });

  it("resolving an issue updates the review, and the other windows and bindings are untouched", async () => {
    render(<LayoutHost />);
    const before = {
      geometry: s().plotWindows.map((w) => w.geometry),
      data: L().data,
      pins: L().pins,
      placementsOther: Object.fromEntries(
        Object.entries(L().placements).filter(([r]) => r !== REF),
      ),
      active: [s().activeId, s().worksheetId, s().focusedWindowId],
    };
    request();
    await heading();
    // "Review later" is the review's own decision on an issue, shown on the row and kept in the session.
    fireEvent.click(screen.getByRole("button", { name: "Review later" }));
    expect(
      screen.getByRole("button", { name: "Return to review" }),
    ).toBeTruthy();
    // The fix lands (the figure is bound to a workbook): the review counts it as done and says it is complete.
    act(() =>
      useApp.setState({
        originFigures: [
          {
            ...fixable(),
            datasetId: "d1",
            figure: figure("Broken graph", "Book1"),
          },
          good(),
        ],
      }),
    );
    expect(
      await screen.findByText("Review complete: no graph windows need review."),
    ).toBeTruthy();
    expect(s().plotWindows.map((w) => w.geometry)).toEqual(before.geometry);
    expect(L().data).toEqual(before.data);
    expect(L().pins).toEqual(before.pins);
    expect(
      Object.fromEntries(
        Object.entries(L().placements).filter(([r]) => r !== REF),
      ),
    ).toEqual(before.placementsOther);
    expect([s().activeId, s().worksheetId, s().focusedWindowId]).toEqual(
      before.active,
    );
  });

  it("closing with the keyboard closes the window and returns focus to the control that opened it", async () => {
    const user = userEvent.setup();
    render(
      <>
        <OriginFidelitySection />
        <LayoutHost />
      </>,
    );
    const resume = screen.getByRole("button", { name: "Review import…" });
    resume.focus();
    await user.keyboard("{Enter}");
    await heading();
    expect(L().placements[REF]?.open).toBe(true);
    const close = within(reviewFrame() as HTMLElement).getByRole("button", {
      name: "Close review",
    });
    // Opening moves focus to the window's title bar from an animation frame; wait for that STATE before
    // taking focus, or the late frame steals it back and Enter goes to the title bar (CI flake).
    await openFocusSettled();
    close.focus();
    expect(document.activeElement).toBe(close);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(reviewFrame()).toBeNull(), { timeout: 5000 });
    expect(L().placements[REF]?.open).toBe(false);
    await waitFor(
      () =>
        expect(document.activeElement).toBe(
          screen.getByRole("button", { name: "Review import…" }),
        ),
      {
        timeout: 5000,
      },
    );
  });

  it("a late open-focus frame does not swallow a keyboard close once the test waits for it", async () => {
    // Forced race. Opening a tool window moves focus to its title bar from a requestAnimationFrame
    // (ToolWindowsSync). On a loaded CI shard the review's content is already cached and the frame lands AFTER
    // the test has focused Close, so Enter went to the title bar and the window stayed open. Hold every frame
    // back, let the content appear, focus Close, THEN release the frame: that is the losing interleaving.
    const frames: FrameRequestCallback[] = [];
    const raf = vi
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((cb) => frames.push(cb));
    try {
      const user = userEvent.setup();
      render(<LayoutHost />);
      request();
      await heading();
      const close = within(reviewFrame() as HTMLElement).getByRole("button", {
        name: "Close review",
      });
      close.focus();
      act(() => frames.splice(0).forEach((cb) => cb(0))); // the late frame
      expect(document.activeElement).not.toBe(close); // focus was taken to the title bar
      await openFocusSettled();
      close.focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(reviewFrame()).toBeNull());
      expect(L().placements[REF]?.open).toBe(false);
    } finally {
      raf.mockRestore();
    }
  });

  it("resumes on the same project and issue group from the Library's Review import", async () => {
    useApp.setState({
      originFidelity: [
        manifest("proj"),
        { ...manifest("two"), siblingIds: ["d1"] },
      ],
    } as never);
    render(
      <>
        <OriginFidelitySection />
        <LayoutHost />
      </>,
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Review import…" })[0],
    );
    await heading();
    fireEvent.click(
      screen.getByRole("button", { name: /Missing · book not imported/ }),
    );
    expect(screen.getByText("Resolve repeated source together")).toBeTruthy();
    expect(originReview()).toMatchObject({
      fidelityId: "proj",
      issueGroupId: expect.any(String),
    });
    fireEvent.click(
      within(reviewFrame() as HTMLElement).getByRole("button", {
        name: "Close review",
      }),
    );
    await waitFor(() => expect(reviewFrame()).toBeNull());
    // Resume (a fresh request from the Library status entry): same project, same group.
    fireEvent.click(
      screen.getAllByRole("button", { name: "Review import…" })[0],
    );
    expect(
      await screen.findByText("Resolve repeated source together"),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "proj" })).toBeTruthy();
  });

  it("with nothing left to review it says the review is complete", async () => {
    seed({ originFigures: [good()] } as never);
    render(<LayoutHost />);
    request();
    expect(
      await screen.findByText("Review complete: no graph windows need review."),
    ).toBeTruthy();
  });
});
