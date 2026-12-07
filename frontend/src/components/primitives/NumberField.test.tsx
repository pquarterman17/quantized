// A field bound straight to a store number writes on each valid keystroke. What is typed in between ("1.", "-", a "1" on the way to "12"
// in a field that starts at 4) has to stay in the box, or 1.5, -30 and 12 cannot be typed at all.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { NumberField } from "./NumberField";

function Bound({ start, min, seen }: { start?: number; min: number; seen: (n: number | undefined) => void }) {
  const [v, setV] = useState<number | undefined>(start);
  const put = (n: number | undefined) => { setV(n); seen(n); };
  return (
    <>
      <NumberField
        aria-label="field" value={v === undefined ? "" : String(v)}
        onChange={(t) => { if (t.trim() === "") put(undefined); else if (Number.isFinite(Number(t)) && Number(t) >= min) put(Number(t)); }}
      />
      <button onClick={() => put(7)}>preset</button>
    </>
  );
}

/** Key by key, as a person types: each key is appended to what the box shows. */
function type(text: string) {
  const box = screen.getByLabelText<HTMLInputElement>("field");
  act(() => box.focus());
  for (const key of text) fireEvent.change(box, { target: { value: box.value + key } });
  return box;
}

describe("NumberField bound to a number", () => {
  it.each([["1.5", -90, 1.5], ["-30", -90, -30], ["12", 4, 12], ["0.05", 0, 0.05], ["1e-3", 0, 0.001]])("takes %s typed key by key (from %s)", (text, min, value) => {
    const seen = vi.fn();
    render(<Bound min={min} seen={seen} />);
    const box = type(text);
    expect(box.value).toBe(text);
    expect(seen).toHaveBeenLastCalledWith(value);
    act(() => box.blur());
    expect(box.value).toBe(String(value));
  });

  it("shows the number again after a blur of something it did not take", () => {
    const seen = vi.fn();
    render(<Bound start={6} min={4} seen={seen} />);
    const box = screen.getByLabelText<HTMLInputElement>("field");
    act(() => box.focus());
    fireEvent.change(box, { target: { value: "1" } });
    expect(box.value).toBe("1");
    expect(seen).not.toHaveBeenCalled();
    act(() => box.blur());
    expect(box.value).toBe("6");
  });

  it("follows a value that is set from outside while it has the focus", () => {
    render(<Bound start={6} min={4} seen={vi.fn()} />);
    const box = type("5");
    expect(box.value).toBe("65");
    fireEvent.click(screen.getByText("preset"));
    expect(box.value).toBe("7");
  });
});
