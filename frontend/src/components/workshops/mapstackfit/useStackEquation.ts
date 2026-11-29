// Map stack fit: the user-defined model. The equation text is validated by the same
// route as Curve Fit's equation mode (the safe parser; nothing is evaluated here), and
// its parameters become the rows of the form. While the text is invalid or being
// checked, `model` is undefined, so nothing can run.

import { useEffect, useMemo, useState } from "react";

import { validateEquation } from "../../../lib/api/curvefit";
import type { FitModel } from "../../../lib/types";

export const EQUATION_MODEL = "__equation__";

export function useStackEquation(
  on: boolean,
  text: string,
): { model: FitModel | undefined; error: string | null } {
  const [checked, setChecked] = useState<{ text: string; params: string[]; error: string | null } | null>(null);
  const trimmed = text.trim();
  useEffect(() => {
    if (!on || trimmed === "") return;
    let alive = true;
    const t = setTimeout(() => {
      validateEquation(trimmed).then((r) => {
        if (alive) setChecked({ text: trimmed, params: r.ok ? [...(r.params ?? [])] : [], error: r.ok ? (r.params?.length ? null : "The equation has no free parameters to fit.") : (r.error ?? "The equation is not valid.") });
      }).catch((e: unknown) => {
        if (alive) setChecked({ text: trimmed, params: [], error: e instanceof Error ? e.message : "could not check the equation" });
      });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [on, trimmed]);
  const current = on && checked?.text === trimmed ? checked : null;
  const paramKey = current && !current.error ? current.params.join("\u0000") : null;
  const model = useMemo<FitModel | undefined>(() => {
    if (paramKey === null) return undefined;
    const names = paramKey === "" ? [] : paramKey.split("\u0000");
    return { name: "Custom equation", category: "Custom", paramNames: names, nParams: names.length, p0: names.map(() => 1), lb: names.map(() => null), ub: names.map(() => null) };
  }, [paramKey]);
  return { model, error: on && trimmed !== "" ? (current?.error ?? null) : null };
}
