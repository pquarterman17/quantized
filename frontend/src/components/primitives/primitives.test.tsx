import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Badge, Button } from "./index";
import Card from "./Card";
import { MetaRow } from "./MetaRow";
import { Pill } from "./Pill";
import { RangeSlider } from "./RangeSlider";
import { Switch } from "./Switch";
import { useHelp } from "../../store/help";

describe("primitives", () => {
  it("Button applies the primary variant class", () => {
    render(<Button variant="primary">Run fit</Button>);
    const btn = screen.getByRole("button", { name: "Run fit" });
    expect(btn).toHaveClass("qz-btn", "qz-primary");
  });

  it("Card renders a collapsible details with its title", () => {
    render(<Card title="CORRECTIONS">body</Card>);
    expect(screen.getByText("CORRECTIONS")).toBeInTheDocument();
    expect(screen.getByText("body")).toBeInTheDocument();
  });

  it("Card contextual help opens a popover on its topic without toggling the card", async () => {
    useHelp.setState({ open: false, query: "" });
    const { container } = render(
      <Card title="Axes" defaultOpen={false} helpTopic="axis scale">
        body
      </Card>,
    );
    const details = container.querySelector("details")!;
    expect(details).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: "Help for Axes" }));
    expect(details).not.toHaveAttribute("open");
    // The "?" now opens beside itself (redesign 6.6); the Help dialog stays shut.
    expect(await screen.findByRole("dialog", { name: "Help: axis scale" })).toBeInTheDocument();
    expect(useHelp.getState().open).toBe(false);
  });

  // Regression: the `?` action used to be a bare sibling of a bare title text
  // node, so the summary's own text content became "Axes?" and an e2e locator
  // querying the title by EXACT text stopped matching. The title must stay an
  // isolated node no matter what else the header carries.
  it("Card keeps the title queryable by exact text alongside header actions", () => {
    render(
      <Card title="Axes" count={3} defaultOpen={false} helpTopic="axis scale">
        body
      </Card>,
    );
    // Exact-text lookup must resolve to one node whose text is only the title.
    expect(screen.getByText("Axes", { selector: "*" }).textContent).toBe("Axes");
    // ...and the decorative glyph must not contribute an accessible name.
    expect(screen.getByRole("button", { name: "Help for Axes" })).toBeInTheDocument();
  });

  it("MetaRow shows label and value", () => {
    render(<MetaRow label="Points" value={201} />);
    expect(screen.getByText("Points")).toBeInTheDocument();
    expect(screen.getByText("201")).toBeInTheDocument();
  });

  it("Badge carries its tone class", () => {
    render(<Badge tone="accent">3ch</Badge>);
    expect(screen.getByText("3ch")).toHaveClass("qz-badge", "qz-accent");
  });

  it("Switch reflects checked state via aria + qz-on", () => {
    render(<Switch checked />);
    const sw = screen.getByRole("switch");
    expect(sw).toHaveClass("qz-switch", "qz-on");
    expect(sw).toHaveAttribute("aria-checked", "true");
  });

  it("Pill toggles aria-pressed from active", () => {
    render(<Pill active>field</Pill>);
    expect(screen.getByRole("button", { name: "field" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  describe("RangeSlider", () => {
    it("renders two labelled thumbs at their given values", () => {
      render(<RangeSlider min={0} max={10} lo={2} hi={8} onChange={vi.fn()} />);
      expect(screen.getByLabelText("minimum")).toHaveValue("2");
      expect(screen.getByLabelText("maximum")).toHaveValue("8");
    });

    it("moving the low thumb reports the clamped [lo, hi] pair", () => {
      const onChange = vi.fn();
      render(<RangeSlider min={0} max={10} lo={2} hi={8} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText("minimum"), { target: { value: "5" } });
      expect(onChange).toHaveBeenCalledWith(5, 8);
    });

    it("the low thumb never crosses the current high value", () => {
      const onChange = vi.fn();
      render(<RangeSlider min={0} max={10} lo={2} hi={8} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText("minimum"), { target: { value: "20" } });
      expect(onChange).toHaveBeenCalledWith(8, 8);
    });

    it("moving the high thumb reports the clamped pair and never crosses lo", () => {
      const onChange = vi.fn();
      render(<RangeSlider min={0} max={10} lo={2} hi={8} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText("maximum"), { target: { value: "1" } });
      expect(onChange).toHaveBeenCalledWith(2, 2);
    });

    it("uses caller-supplied thumb labels", () => {
      render(
        <RangeSlider min={0} max={10} lo={2} hi={8} onChange={vi.fn()} loLabel="A min" hiLabel="A max" />,
      );
      expect(screen.getByLabelText("A min")).toBeInTheDocument();
      expect(screen.getByLabelText("A max")).toBeInTheDocument();
    });
  });
});
