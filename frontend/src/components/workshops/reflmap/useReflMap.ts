// "Detector map to reflectivity": the live extraction. One request at a time,
// and the newest settings next when it returns, so the curve still moves while
// an edge is dragged on a big map and a late reply can never replace a newer
// one. While dragging the self checks are skipped (`quick`); the release asks
// for the full result. Saving needs a full result of exactly the current map
// and settings.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { extractReflMap, type ReflMapDetails, type ReflMapOptions, type ReflMapResponse } from "../../../lib/api/reflMap";
import type { DataStruct } from "../../../lib/types";
import { useReopenSeed } from "../resultcommit/useReopenSession";
import { PRODUCER, restoreForm, toOptions, type Form } from "./reflMapModel";

interface Want { data: DataStruct; options: ReflMapOptions; key: string; quick: boolean }
export type Result = ReflMapResponse & { data: DataStruct; key: string; quick: boolean };

export function useReflMap(mapId: string, data: DataStruct | undefined) {
  const seed = useReopenSeed(PRODUCER.id, mapId);
  const [form, setForm] = useState<Form>(() => restoreForm(seed?.settings["form"]));
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [checked, setChecked] = useState<ReflMapDetails | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => toOptions(form), [form]);
  const key = useMemo(() => JSON.stringify(options), [options]);

  const want = useRef<Want | null>(null);
  const running = useRef<{ ctl: AbortController; want: Want } | null>(null);
  const done = useRef<Want | null>(null);
  const alive = useRef(true);

  const pump = useCallback(function next(): void {
    const w = want.current;
    const last = done.current;
    if (!alive.current || running.current || !w) return;
    // A full result also answers a quick want of the same settings.
    if (last && last.data === w.data && last.key === w.key && (!last.quick || w.quick)) return;
    const ctl = new AbortController();
    running.current = { ctl, want: w };
    setBusy(true);
    void extractReflMap({ dataset: w.data, options: w.options, quick: w.quick }, ctl.signal)
      .then((r) => {
        if (ctl.signal.aborted || want.current?.data !== w.data) return;
        done.current = w;
        setResult({ ...r, data: w.data, key: w.key, quick: w.quick });
        if (r.details.checks) setChecked(r.details);
        setError(null);
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted || want.current?.data !== w.data) return;
        done.current = w;
        setError({ key: w.key, text: e instanceof Error ? e.message : "could not extract" });
      })
      .finally(() => {
        if (running.current?.ctl !== ctl) return;
        running.current = null;
        if (!alive.current) return;
        setBusy(false);
        if (want.current !== w) next();
      });
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      running.current?.ctl.abort();
      running.current = null;
    };
  }, []);

  useEffect(() => {
    if (!data) {
      want.current = null;
      running.current?.ctl.abort();
      running.current = null;
      setBusy(false);
      return;
    }
    want.current = { data, options, key, quick: dragging };
    const run = running.current;
    // Typed settings replace a request that is out of date; a drag lets it finish.
    if (run && !dragging && (run.want.key !== key || run.want.data !== data)) {
      run.ctl.abort();
      running.current = null;
    }
    const timer = setTimeout(pump, dragging ? 0 : 200);
    return () => clearTimeout(timer);
    // `key` stands for `options`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, key, dragging, pump]);

  const patch = useCallback((p: Partial<Form>) => setForm((f) => ({ ...f, ...p })), []);
  const current = result && result.data === data ? result : null;
  const failed = error && error.key === key ? error.text : null;
  return {
    form, patch, setDragging,
    result: current,
    /** The last checked result's details (the checks stay up while a newer one is on its way). */
    checked: current ? checked : null,
    error: failed,
    fresh: !!current && current.key === key && !current.quick && !failed,
    updating: !!data && !failed && (busy || !current || current.key !== key || current.quick),
  };
}
