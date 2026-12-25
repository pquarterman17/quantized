// Reflectometry workspace: one value of the selected layer as a line: its name, the lower limit, a slider between the limits, the
// upper limit, the value and what the last fit said of it. The slider's ends ARE the limits the fit uses (typed ones, else the
// grey defaults shown in the empty boxes), and its range holds still while it is used and is worked out again on release. The
// number in the table row stays the place to type. Presentation only: the owner writes the value and the limits.

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import BufferedNumberField from "../../primitives/BufferedNumberField";
import "./reflWsSliders.css";

export interface SliderLineProps {
  /** "SLD", "thickness": the column's name. */
  label: string;
  /** "Nickel SLD": what a screen reader says, with the layer. */
  name: string;
  /** The value as the table shows it, the limits the fit uses and the typed ones (null: none), all in the table's unit. */
  value: number;
  lo: number;
  hi: number;
  typedLo: number | null;
  typedHi: number | null;
  /** The value outside its limits: the sentence that says what the fit does. */
  outsideNote: string | null;
  /** Why the value cannot be moved, or null. The limits stay editable. */
  lockedWhy: string | null;
  /** A box and a number that stand in the name's place on the line (the domain's rows: one line for the value and its slider). */
  lead?: ReactNode;
  /** The limits boxes and slider are shown (a fitted value); without them the line is its lead alone. */
  open?: boolean;
  /** The limit boxes are shown (a fitted value); a fixed one has a slider alone, bounded by the same range. */
  showLimits?: boolean;
  /** The sharing choice (two or more data sets on), and the row of group letters under the line. */
  sharing?: ReactNode;
  groups?: ReactNode;
  /** What the last fit said, to sit at the line's end ("± 0.03", "at limit 300"), with an optional one-click widening. */
  fit?: ReactNode;
  /** A value in the table's unit from the slider. */
  onSlide: (shown: number) => void;
  /** The pointer went down on the slider (a gesture begins). */
  onSlideStart: (el: Element) => void;
  /** A limit typed (null: cleared). Returns the sentence that refuses it, or null. */
  onLimit: (side: "lo" | "hi", shown: number | null) => string | null;
  /** The keys' fine step in the table's unit: the slider's own step is a 200th of its range. */
  decimals?: number;
}

const STEPS = 400;

export default function SliderLine(p: SliderLineProps) {
  const showLimits = p.showLimits ?? true;
  // The range holds still while the slider is used (the defaults follow the value) and is taken again on release.
  const [held, setHeld] = useState<[number, number] | null>(null);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [lo, hi] = held ?? [p.lo, p.hi];
  const step = (hi - lo) / STEPS;
  const hold = (): void => {
    setHeld((h) => h ?? [p.lo, p.hi]);
    if (release.current) clearTimeout(release.current);
    release.current = null;
  };
  const letGo = (delay = 0): void => {
    if (release.current) clearTimeout(release.current);
    release.current = setTimeout(() => setHeld(null), delay);
  };
  const clamp = (v: number): number => Math.min(hi, Math.max(lo, v));
  const key = (e: KeyboardEvent<HTMLInputElement>): void => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!dir || !e.shiftKey) return;
    e.preventDefault(); // Shift: ten steps at once (Page up and down are the browser's 10 %)
    hold();
    p.onSlide(clamp(p.value + dir * 10 * step));
    letGo(900);
  };
  if (p.open === false) {
    return (
      <div className="qzk-wsl qzk-wsl-bare" data-lead="true" title={p.name}>
        <span className="qzk-wsl-lead">{p.lead}</span>
      </div>
    );
  }
  const edge = (side: "lo" | "hi", v: number | null): void => {
    const why = p.onLimit(side, v);
    setMessage(why);
  };
  return (
    <>
    <div className="qzk-wsl" role="group" aria-label={`${p.name} slider`} data-outside={p.outsideNote ? "true" : undefined} data-shared={p.sharing ? "true" : undefined} data-limits={showLimits ? "true" : "false"} data-lead={p.lead ? "true" : undefined}>
      {p.lead ? <span className="qzk-wsl-lead" title={p.name}>{p.lead}</span> : <span className="qzk-wsl-name" title={p.name}>{p.label}</span>}
      {showLimits ? <BufferedNumberField
        className="qzk-ws-num qzk-wsl-lim"
        aria-label={`${p.name} lower limit`}
        placeholder={String(Number(p.lo.toPrecision(5)))}
        width={62}
        value={p.typedLo === null ? undefined : p.typedLo}
        onValue={(v) => edge("lo", v === undefined ? null : v)}
      /> : <span />}
      <input
        type="range"
        className="qzk-wsl-range"
        aria-label={`${p.name} slider`}
        aria-valuetext={`${p.value}${p.outsideNote ? ", outside its limits" : ""}`}
        min={lo}
        max={hi}
        step={step}
        value={Math.min(hi, Math.max(lo, p.value))}
        disabled={p.lockedWhy !== null}
        title={p.lockedWhy ?? undefined}
        onPointerDown={(e) => {
          hold();
          // The main button only: a context menu can swallow the release, and the gesture's step stays open until it.
          if (e.button === 0) p.onSlideStart(e.currentTarget);
        }}
        onPointerUp={() => letGo()}
        onPointerCancel={() => letGo()}
        onBlur={() => letGo()}
        onChange={(e) => {
          hold();
          p.onSlide(Number(e.currentTarget.value));
          letGo(900);
        }}
        onKeyDown={key}
      />
      {showLimits ? <BufferedNumberField
        className="qzk-ws-num qzk-wsl-lim"
        aria-label={`${p.name} upper limit`}
        placeholder={String(Number(p.hi.toPrecision(5)))}
        width={62}
        value={p.typedHi === null ? undefined : p.typedHi}
        onValue={(v) => edge("hi", v === undefined ? null : v)}
      /> : <span />}
      {p.sharing ?? null}
      <span className="qzk-wsl-note">
        {message ? (
          <span role="alert">{message}</span>
        ) : p.outsideNote ? (
          <span title={p.outsideNote}>outside its limits</span>
        ) : (
          p.fit
        )}
      </span>
    </div>
    {p.groups ?? null}
    </>
  );
}
