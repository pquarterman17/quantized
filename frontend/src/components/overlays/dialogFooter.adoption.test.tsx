// Plan 2.4: the confirm and parameter dialogs share one footer.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { askConfirm } from "../../store/confirmDialog";
import { askParams } from "../../store/paramDialog";
import ConfirmDialogBody from "./ConfirmDialogBody";
import ParamDialogBody from "./ParamDialogBody";

describe("dialog footer adoption", () => {
  it("ends the confirm dialog with Cancel, then the action, focusing Cancel", async () => {
    render(<ConfirmDialogBody />);
    let answer: Promise<boolean> | undefined;
    act(() => void (answer = askConfirm("Delete it?", "No undo.", "Delete", true)));
    const footer = document.querySelector(".qz-dialog-footer")!;
    expect([...footer.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cancel", "Delete"]);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await answer).toBe(false);
  });

  it("does not confirm a parameter dialog with Enter on Cancel", () => {
    render(<ParamDialogBody />);
    act(() => void askParams("Rename", [{ key: "name", label: "Name", type: "text", default: "a" }], { confirmLabel: "Rename" }));
    expect(document.querySelector(".qz-dialog-footer .qz-primary")).toHaveTextContent("Rename");
    fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
