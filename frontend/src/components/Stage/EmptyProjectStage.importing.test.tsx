// While a file is being imported into an empty project, the stage says so (with the import's own stage text) instead of
// "No data loaded / Drop a data file here"; once the import ends the prompt is back.
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { beginOp, endOp, updateOp, usePendingOps } from "../../store/pendingOps";
import EmptyProjectStage from "./EmptyProjectStage";

afterEach(() => usePendingOps.setState({ ops: [] }));

describe("the empty stage during an import", () => {
  it("shows the import's stage in place of the drop prompt, after the busy gate, and returns to it when done", async () => {
    const op = beginOp("Importing Hc2 data.opju · uploading 40%");
    usePendingOps.setState({ ops: usePendingOps.getState().ops.map((o) => ({ ...o, startedAt: Date.now() - 1000 })) });
    render(<EmptyProjectStage />);
    expect(screen.getByRole("heading", { name: "Importing…" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Hc2 data.opju · uploading 40%");
    expect(screen.queryByRole("heading", { name: "No data loaded" })).not.toBeInTheDocument();

    act(() => updateOp(op, "Importing Hc2 data.opju · Reading figures 12 of 49 · 45%"));
    expect(screen.getByRole("status")).toHaveTextContent("Hc2 data.opju · Reading figures 12 of 49 · 45%");

    act(() => endOp(op));
    expect(screen.getByRole("heading", { name: "No data loaded" })).toBeInTheDocument();
  });

  it("ignores a fast import (under the busy gate) and any other kind of operation", () => {
    beginOp("Importing a.csv · parsing…");
    beginOp("Exporting page…");
    usePendingOps.setState({ ops: usePendingOps.getState().ops.filter((o) => o.label.startsWith("Exporting")).map((o) => ({ ...o, startedAt: Date.now() - 1000 })) });
    render(<EmptyProjectStage />);
    expect(screen.getByRole("heading", { name: "No data loaded" })).toBeInTheDocument();
  });
});
