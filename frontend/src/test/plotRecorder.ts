// What a mock uPlot records. An on-demand plot part that lands after the first
// build (Stage/useLazyPlotParts.ts) makes the app destroy every plot and build
// them again, so HOW MANY were ever built depends on machine load: a test that
// waits for "2 plots built" passes only when its first poll beats the rebuild.
// Count and read the LIVE plots instead.
//
// A mock uPlot calls `add(this, record)` in its constructor and `drop(this)` in
// `destroy()`. Import it where the mock is made:
//   const { created } = await vi.hoisted(async () => {
//     const { livePlots } = await import("../../test/plotRecorder");
//     const plots = livePlots<Made>(); ... return { created: plots.live };
//   });

export interface LivePlots<T> {
  /** One record per live plot, in build order. Changed in place. */
  readonly live: T[];
  /** One record per build so far, destroyed ones included: for "no rebuild"
   *  and "what was built" checks. Compare with a count taken after the first
   *  render, never with a fixed number. */
  readonly all: T[];
  add(plot: object, record: T): void;
  drop(plot: object): void;
}

export function livePlots<T>(): LivePlots<T> {
  const live: T[] = [];
  const records = new Map<object, T>();
  const all: T[] = [];
  return {
    live,
    all,
    add(plot, record) {
      all.push(record);
      records.set(plot, record);
      live.push(record);
    },
    drop(plot) {
      const record = records.get(plot);
      if (record === undefined) return;
      records.delete(plot);
      const at = live.indexOf(record);
      if (at >= 0) live.splice(at, 1);
    },
  };
}
