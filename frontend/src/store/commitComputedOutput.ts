// A tool whose output is computed in one go (a magnetometry normalization, a
// spin asymmetry) and written straight to a worksheet commits through the
// shared contract here (lane RL4). The commit key carries a digest of the
// output itself (`dataFingerprint`), so it encodes exactly what would be
// written: the same run on the same data finds the existing worksheet (a repeat
// Apply creates nothing), and any change to the table commits normally. The
// first source is the primary one; further sources ride along as `alsoFrom`, so
// a change to ANY of them marks the output stale per the recalc mode.

import type { AnalysisResultProducer } from "../lib/analysisResult";
import type { CommitSettings } from "../lib/committedOutput";
import { dataFingerprint } from "../lib/dataFingerprint";
import type { InputX, InputXSpec, XWindow } from "../lib/resultInputsRecord";
import type { Dataset, DataStruct } from "../lib/types";
import { commitAnalysisOutput, type AnalysisCommitOutcome } from "./analysisOutputCommit";
import { replaceRequestFor } from "./toolReopen";
import { useApp } from "./useApp";

export function commitComputedOutput(args: {
  producer: AnalysisResultProducer;
  /** Source worksheet ids with their analysis-view fingerprint as computed. */
  sources: readonly { id: string; computedOn: string }[];
  settings: CommitSettings;
  name: string;
  data: DataStruct;
  errorRoles?: Dataset["errorRoles"];
  derivedFrom?: Dataset["derivedFrom"];
  /** Further fields of a new output worksheet (its book / folder, column designations). */
  patch?: Partial<Dataset>;
  status?: string;
  /** Add beside the source without activating the output or touching the plot. */
  quiet?: boolean;
  /** Unkeyed tool state "Open in <tool>" restores beside the settings. */
  reopenExtra?: CommitSettings;
  /** The X column the tool read (channel index; null = time axis); omitted = no X range recorded. */
  xKey?: InputXSpec;
  /** The inclusive X window the tool read (an optional X range); recorded with the inputs. */
  xWindow?: XWindow;
  /** The exact rows each source was computed on (see RecordedInputsOptions.views); sources that de-duplicate keep their order. */
  views?: readonly (DataStruct | undefined)[];
  /** A signal column the tool needed finite (see RecordedInputsOptions.yChannel). */
  yChannel?: number;
}): AnalysisCommitOutcome {
  // The same worksheet twice (two channels of one file) is one source.
  const kept = args.sources.map((s, i, all) => all.findIndex((o) => o.id === s.id) === i);
  const [primary, ...rest] = args.sources.filter((_s, i) => kept[i]);
  // A per-source list of X columns follows its source through the de-duplication (a map by id needs no help).
  const xKey: InputXSpec | undefined = Array.isArray(args.xKey) ? (args.xKey as readonly InputX[]).filter((_x, i) => kept[i]) : args.xKey;
  if (!primary) {
    useApp.getState().setStatus(`${args.producer.label}: no source worksheet to add the output from; nothing was added`, "danger");
    return { kind: "refused", reason: "no source" };
  }
  return commitAnalysisOutput({
    producer: args.producer,
    sourceId: primary.id,
    computedOn: primary.computedOn,
    alsoFrom: rest,
    // Opened from this tool's committed result with Replace chosen: commit INTO it
    // (read at commit time, so a late switch to Add as new is honoured).
    ...replaceRequestFor(args.producer.id, primary.id),
    settings: { ...args.settings, output: dataFingerprint(args.data) },
    output: () => ({
      name: args.name, data: args.data,
      ...(args.errorRoles ? { errorRoles: args.errorRoles } : {}),
      ...(args.derivedFrom ? { derivedFrom: args.derivedFrom } : {}),
      ...(args.patch ? { patch: args.patch } : {}),
    }),
    ...(args.status ? { status: args.status } : {}),
    ...(args.quiet ? { quiet: true } : {}),
    ...(args.reopenExtra ? { reopenExtra: args.reopenExtra } : {}),
    ...(xKey !== undefined ? { xKey } : {}),
    ...(args.xWindow ? { xWindow: args.xWindow } : {}),
    ...(args.views ? { views: args.views } : {}),
    ...(args.yChannel !== undefined ? { yChannel: args.yChannel } : {}),
  });
}
