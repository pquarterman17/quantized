import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import DialogSubject from "./DialogSubject";
import { SubjectSlot } from "./DialogSubject";

afterEach(cleanup);

describe("DialogSubject", () => {
  it("goes into the title row's slot, labelled by its kind, with the full name as its tooltip", () => {
    const slot = document.createElement("span");
    document.body.appendChild(slot);
    render(<SubjectSlot.Provider value={slot}><DialogSubject kind="Curve" name="a very long curve name" /></SubjectSlot.Provider>);
    const el = slot.querySelector(".qz-dialog-subject-in")!;
    expect(el.textContent).toBe("Curve: a very long curve name");
    expect(el.getAttribute("title")).toBe("Curve: a very long curve name");
    slot.remove();
  });
  it("is a plain line where a dialog is mounted without a host", () => {
    render(<DialogSubject name="Y = 3" />);
    expect(screen.getByText("Y = 3")).toBeInTheDocument();
  });
});
