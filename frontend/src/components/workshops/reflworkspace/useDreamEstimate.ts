// Reflectometry workspace: how long the uncertainty run (DREAM) would take for the request as it stands. The server sizes the
// run from the request's own cost (POST /dream/estimate), so the number includes every curve and layer the fit will send.
// Asked only while someone is looking at it (`enabled`), after a short pause, and dropped when anything it depends on moves.

import { useEffect, useRef, useState } from "react";

import { reflDreamEstimate, type ReflDreamEstimate, type ReflDreamRequest } from "../../../lib/api/reflectivity";
import type { Dataset } from "../../../lib/types";
import type { Weighting } from "../reflectivity/reflFitData";
import { prepareRunChannels } from "../reflectivity/reflFitRunPrep";
import type { DreamSettings } from "../reflectivity/reflPosterior";
import { setNamesOf, wantsWavelength, wsFitBody } from "./reflWsBody";
import type { ReflWsRunPlan } from "./useReflWsRun";

export interface DreamEstimate {
  /** The server's answer, or null while it is being asked or cannot be. */
  estimate: ReflDreamEstimate | null;
  /** Why it cannot be estimated (a request the run would refuse), or null. */
  why: string | null;
}

export function useDreamEstimate(args: {
  enabled: boolean;
  plan: ReflWsRunPlan | null;
  weighting: Weighting;
  datasets: Dataset[];
  resolve: (id: string) => Promise<Dataset | undefined>;
  settings: DreamSettings;
}): DreamEstimate {
  const { enabled, plan, weighting, datasets, resolve, settings } = args;
  const [out, setOut] = useState<DreamEstimate>({ estimate: null, why: null });
  // The server sizes the run from the points sent, so an edit of a bound sheet (rows left out, a column corrected) is an input too.
  const bound = datasets.filter((d) => plan?.bindings.some((b) => b.datasetId === d.id));
  const boundRef = useRef(bound);
  if (bound.length !== boundRef.current.length || bound.some((d, i) => d !== boundRef.current[i])) boundRef.current = bound;
  const boundNow = boundRef.current;
  const key = enabled && plan && !plan.blocked ? JSON.stringify([plan.request, plan.bindings, plan.settings, weighting, settings]) : "";
  // What the effect reads; it re-runs only on `key` and `boundNow`.
  const live = useRef({ plan, weighting, datasets, resolve, settings });
  live.current = { plan, weighting, datasets, resolve, settings };

  useEffect(() => {
    const { plan, weighting, datasets, resolve, settings } = live.current;
    if (!key || !plan) {
      setOut({ estimate: null, why: null });
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const prepared = await prepareRunChannels(plan.bindings, datasets, resolve, plan.settings, weighting, wantsWavelength(plan.request), setNamesOf(plan.request));
          if (ctl.signal.aborted) return;
          const fit = wsFitBody(plan.request, prepared.built, weighting);
          const body: ReflDreamRequest = {
            parameters: fit.parameters,
            channels: fit.channels,
            weighting,
            samples: settings.samples,
            burn: settings.burn,
            pop: settings.pop,
            ...(settings.seed !== null ? { seed: settings.seed } : {}),
            ...(fit.graded?.length ? { graded: fit.graded } : {}),
            ...(fit.repeats?.length ? { repeats: fit.repeats } : {}),
          };
          const estimate = await reflDreamEstimate(body, ctl.signal);
          if (!ctl.signal.aborted) setOut({ estimate, why: null });
        } catch (e) {
          if (!ctl.signal.aborted) setOut({ estimate: null, why: e instanceof Error ? e.message : "The estimate could not be made." });
        }
      })();
    }, 400);
    return () => {
      ctl.abort();
      clearTimeout(timer);
    };
  }, [key, boundNow]);
  return out;
}
