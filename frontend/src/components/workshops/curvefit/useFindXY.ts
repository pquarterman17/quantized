// Find X from Y / Y from X (MAIN #15) — state hook for FindXYSection. Thin
// wrapper over POST /api/fitting/find-xy: X -> the fitted model's Y, or
// Y -> every X where the fitted curve crosses it within the fitted data
// range. Works for either a registry model or a saved custom equation (the
// route resolves both the same way) — the caller passes whichever it has.

import { useEffect, useState } from "react";

import { findXY } from "../../../lib/api/curvefit";
import { useLatestRun } from "../workbench/useLatestRun";

/** The fit this section inverse-evaluates: exactly one of model / equation,
 *  its fitted params, and the x-range the fit was run over. */
export interface FindXYTarget {
  model?: string;
  equation?: string;
  params: number[];
  xMin: number;
  xMax: number;
}

/** One answered query, newest first in `history`: "y" = Y at an X,
 *  "x" = every X crossing at a Y (possibly none). */
export interface FindXYEntry {
  id: number;
  find: "x" | "y";
  input: number;
  results: number[];
}

/** Queries kept per fit — enough for a calibration table, bounded. */
export const FIND_XY_HISTORY_MAX = 100;

export interface FindXYState {
  xInput: string;
  setXInput: (v: string) => void;
  yInput: string;
  setYInput: (v: string) => void;
  yResult: number | null;
  xResults: number[] | null;
  busy: boolean;
  error: string | null;
  findY: () => Promise<void>;
  findX: () => Promise<void>;
  /** Every answered query for THIS fit, newest first; a new fit (model,
   *  equation or params) starts a new list, so no row describes another fit. */
  history: FindXYEntry[];
  clearHistory: () => void;
}

let entrySeq = 0;

export function useFindXY(target: FindXYTarget | null): FindXYState {
  const [xInput, setXInput] = useState("");
  const [yInput, setYInput] = useState("");
  const [yResult, setYResult] = useState<number | null>(null);
  const [xResults, setXResults] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<FindXYEntry[]>([]);
  const fitKey = target ? JSON.stringify([target.model, target.equation, target.params, target.xMin, target.xMax]) : "";
  // A question is answered only for the fit it was asked of (a dataset switch changes the fit).
  const beginRun = useLatestRun(fitKey);
  useEffect(() => {
    setHistory([]);
    setYResult(null);
    setXResults(null);
    setError(null);
  }, [fitKey]);
  const remember = (find: "x" | "y", input: number, results: number[]) =>
    setHistory((h) => [{ id: ++entrySeq, find, input, results }, ...h].slice(0, FIND_XY_HISTORY_MAX));

  async function findY(): Promise<void> {
    if (!target) return;
    const x = Number(xInput);
    if (xInput.trim() === "" || !Number.isFinite(x)) {
      setError("enter a numeric X");
      return;
    }
    const current = beginRun();
    setBusy(true);
    setError(null);
    try {
      const r = await findXY({
        model: target.model,
        equation: target.equation,
        params: target.params,
        x_min: target.xMin,
        x_max: target.xMax,
        x,
      });
      if (!current()) return;
      setYResult(r.y ?? null);
      setXResults(null);
      // null = the model is not finite there (a log of a negative X, a pole): say so.
      if (r.y != null) remember("y", x, [r.y]);
      else setError(`the fitted curve has no finite value at X = ${x}`);
    } catch (e) {
      if (!current()) return;
      setError(e instanceof Error ? e.message : "find Y failed");
    } finally {
      setBusy(false);
    }
  }

  async function findX(): Promise<void> {
    if (!target) return;
    const y = Number(yInput);
    if (yInput.trim() === "" || !Number.isFinite(y)) {
      setError("enter a numeric Y");
      return;
    }
    const current = beginRun();
    setBusy(true);
    setError(null);
    try {
      const r = await findXY({
        model: target.model,
        equation: target.equation,
        params: target.params,
        x_min: target.xMin,
        x_max: target.xMax,
        y,
      });
      if (!current()) return;
      setXResults(r.x ?? []);
      setYResult(null);
      remember("x", y, r.x ?? []);
    } catch (e) {
      if (!current()) return;
      setError(e instanceof Error ? e.message : "find X failed");
    } finally {
      setBusy(false);
    }
  }

  return {
    xInput, setXInput, yInput, setYInput, yResult, xResults, busy, error, findY, findX,
    history, clearHistory: () => setHistory([]),
  };
}
