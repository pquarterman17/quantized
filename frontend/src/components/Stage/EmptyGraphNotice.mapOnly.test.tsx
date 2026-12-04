// The Plot view of a picture or a matrix says what it is and offers the map, instead of an empty frame; an ordinary empty graph keeps its reason.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import EmptyGraphNotice from "./EmptyGraphNotice";

const opened: string[] = [];
vi.mock("../../store/windowLayoutMap", () => ({ openMapWindowFor: (id: string) => { opened.push(id); return Promise.resolve({}); } }));

const ds = (mapOnly?: string): Dataset => ({ id: "d1", name: "d", data: { time: [0], values: [[0]], labels: ["Z"], units: [""], metadata: mapOnly ? { map_only: mapOnly } : {} } });

beforeEach(() => {
  opened.length = 0;
  useApp.setState({ activeId: null, stageTab: "plot", layoutMode: "classic" });
});

describe("EmptyGraphNotice for a map-only dataset", () => {
  it("says it is a picture / a matrix and shows the map on the Map tab", () => {
    useApp.setState({ datasets: [ds("picture")] });
    render(<EmptyGraphNotice datasetId="d1" />);
    expect(screen.getByText(/This is a true-colour picture/)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing to draw/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show the map" }));
    expect(useApp.getState().stageTab).toBe("map");
    expect(useApp.getState().activeId).toBe("d1");
  });

  it("a matrix says so", () => {
    useApp.setState({ datasets: [ds("matrix")] });
    render(<EmptyGraphNotice datasetId="d1" />);
    expect(screen.getByText(/This is a matrix\./)).toBeInTheDocument();
  });

  it("in the window layout it opens the dataset's map window", async () => {
    useApp.setState({ datasets: [ds("picture")], layoutMode: "windows" });
    render(<EmptyGraphNotice datasetId="d1" />);
    fireEvent.click(screen.getByRole("button", { name: "Show the map" }));
    await waitFor(() => expect(opened).toEqual(["d1"]));
  });

  it("an ordinary empty graph keeps its own reason and has no map button", () => {
    useApp.setState({ datasets: [ds()] });
    render(<EmptyGraphNotice datasetId="d1" />);
    expect(screen.getByText(/Nothing to draw: no row has both/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show the map" })).toBeNull();
  });
});
