// The fit-model picker: recents then categories, search over name, category,
// formula and aliases, keyboard-first, and focus back to its button.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ModelCombobox from "./ModelCombobox";
import { groupFitModels } from "../../../lib/fitModelCatalog";
import { pushRecent, readRecents, recordRecentModel } from "../../../lib/fitModelPicker";
import { searchModels } from "../../../lib/fitModelSearch";
import type { FitModel } from "../../../lib/types";
import { pickModel } from "../../../test/pickModel";

const m = (name: string, category: string, formula = "", nParams = 3): FitModel => ({ name, category, formula, paramNames: [], nParams, p0: [], lb: [], ub: [] });
const MODELS = [
  m("Linear", "Linear", "m*x + b", 2),
  m("Exponential Decay", "Decay", "A*exp(-x/τ) + C"),
  m("ExpDec1", "Exponential", "y0 + A1*exp(-x/t1)"),
  m("Gaussian", "Peak", "A*exp(-(x-μ)^2/(2*σ^2))"),
  m("Lorentz", "Peak Functions", "y0 + 2*A/pi*w/(4*(x-xc)^2 + w^2)", 4),
  m("Arrhenius", "Thermal", "A*exp(-(Eₐ/kB)/x)", 2),
  m("Langevin", "Magnetic", "A*(coth(x/B) - B/x)", 2),
  m("Sine", "Waveform", "y0 + A*sin(pi*(x - xc)/w)", 4),
];
const GROUPS = groupFitModels(MODELS);
const names = (q: string) => searchModels(GROUPS, q).flatMap((g) => g.options.map((o) => o.value));

beforeEach(() => localStorage.clear());

describe("model search ranking table", () => {
  it.each([
    ["gauss", "Gaussian"],
    ["lorentz", "Lorentz"],
    ["cauchy", "Lorentz"],
    ["exp decay", "Exponential Decay"],
    ["arrhenius", "Arrhenius"],
    ["activation energy", "Arrhenius"],
    ["langevin", "Langevin"],
    ["superparamagnet", "Langevin"],
    ["coth", "Langevin"], // formula text
    ["m*x+b", "Linear"], // formula typed without spaces
    ["waveform", "Sine"], // category
    ["expdec1", "ExpDec1"],
  ])("%s -> %s", (query, first) => expect(names(query)[0]).toBe(first));

  it("every word must match, and nothing matches nothing", () => {
    expect(names("gauss decay")).toEqual([]);
    expect(names("zzzz")).toEqual([]);
  });
});

describe("recents", () => {
  it("keeps the last three fitted models, newest first, never a custom equation", () => {
    let r = pushRecent("Linear", []);
    for (const v of ["ExpDec1", "Gaussian", "Lorentz", "custom:mine"]) r = pushRecent(v, r);
    expect(r).toEqual(["Lorentz", "Gaussian", "ExpDec1"]);
    expect(readRecents()).toEqual([]);
  });
});

function picker(value = "Linear") {
  const onChange = vi.fn();
  render(<ModelCombobox label="Model" groups={GROUPS} value={value} onChange={onChange} />);
  const button = screen.getByRole("combobox", { name: "Model" });
  return { onChange, button };
}
const search = () => screen.getByRole("combobox", { name: "Search models" });
const active = () => document.getElementById(search().getAttribute("aria-activedescendant") ?? "")?.getAttribute("data-value");

describe("ModelCombobox", () => {
  it("shows each model's name, formula and parameter count under its category", () => {
    const { button } = picker();
    expect(button).toHaveTextContent("Linear");
    fireEvent.click(button);
    const row = within(screen.getByRole("group", { name: "Peak Functions" })).getByRole("option", { name: "Lorentz (area form)" });
    expect(row).toHaveTextContent("4 par.");
    expect(row.querySelector(".qz-model-formula")?.textContent).toContain("y");
    expect(search()).toHaveFocus();
    expect(active()).toBe("Linear"); // opens on the chosen model
  });

  it("follows its button when the window is resized, and is a modal layer", () => {
    const { button } = picker();
    const at = (left: number) => vi.spyOn(button, "getBoundingClientRect").mockReturnValue({ left, right: left + 100, top: 40, bottom: 60 } as DOMRect);
    at(30);
    fireEvent.click(button);
    const pop = screen.getByRole("listbox").parentElement!;
    expect(pop).toHaveAttribute("data-modal-layer");
    expect(pop.style.left).toBe("30px");
    at(200);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(pop.style.left).toBe("200px");
  });

  it("lists recently fitted models first, each model once", () => {
    act(() => recordRecentModel("Gaussian"));
    const { button } = picker();
    fireEvent.click(button);
    expect(screen.getAllByRole("group")[0]).toHaveAccessibleName("Recent");
    expect(screen.getAllByRole("option", { name: /^Gaussian/ })).toHaveLength(1);
  });

  it("is keyboard-first: typing on the button searches, arrows move, Enter picks", () => {
    const { button, onChange } = picker();
    button.focus();
    fireEvent.keyDown(button, { key: "e" });
    expect(search()).toHaveValue("e");
    fireEvent.change(search(), { target: { value: "exp" } });
    const first = active();
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    expect(active()).not.toBe(first);
    fireEvent.keyDown(search(), { key: "Home" });
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(first);
    expect(button).toHaveFocus();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("Escape closes, keeps the model and returns focus, without reaching the window behind", () => {
    const { button, onChange } = picker();
    const outer = vi.fn();
    window.addEventListener("keydown", outer);
    fireEvent.keyDown(button, { key: "ArrowDown" });
    outer.mockClear();
    fireEvent.keyDown(search(), { key: "Escape" });
    window.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on a press outside, and says when nothing matches", () => {
    const { button } = picker();
    fireEvent.click(button);
    fireEvent.change(search(), { target: { value: "zzzz" } });
    expect(screen.getByRole("status")).toHaveTextContent('No model matches "zzzz"');
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("a click picks", () => {
    const { onChange } = picker();
    pickModel("Sine");
    expect(onChange).toHaveBeenCalledWith("Sine");
  });
});

describe("no recent models", () => {
  it('keeps an empty-valued option under its own heading, with no "Recent" group', () => {
    const groups = [{ group: "This fit", options: [{ value: "", label: "Same model (Linear)" }] }, ...GROUPS];
    render(<ModelCombobox label="Model for series" groups={groups} value="" onChange={() => {}} />);
    fireEvent.click(screen.getByLabelText("Model for series"));
    expect(screen.queryByText("Recent")).toBeNull();
    expect(screen.getByText("This fit")).toBeInTheDocument();
  });
});
