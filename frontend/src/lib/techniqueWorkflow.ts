import type { Dataset, Technique } from "./types";

export type TechniqueActionId =
  | "quick-plot"
  | "configure-figure"
  | "sims-process"
  | "sims-compare"
  | "sims-region"
  | "curvefit"
  | "hysteresis"
  | "magtools"
  | "reflectivity"
  | "reflview"
  | "baseline"
  | "rsm"
  | "roi-cuts"
  | "reductions-wh"
  | "reductions-pawley"
  | "reductions-identify"
  | "reductions-reference"
  | "reductions-fft"
  | "reductions-reflfft"
  | "stats-chooser"
  | "data-filter"
  | "graph-builder"
  | "pipeline"
  | "plot-recipe-manager"
  | "peak-wizard"
  | "signal-processing";

/** The status-bar chip's short names. */
export const SHORT_LABEL: Readonly<Record<Technique, string>> = {
  "xrd.powder": "XRD",
  "xrd.rsm": "XRD map",
  reflectometry: "Reflectivity",
  sans: "SANS",
  sims: "SIMS",
  "magnetometry.mvsh": "Magnetometry",
  "magnetometry.mvst": "Magnetometry",
  transport: "Transport",
  spectroscopy: "Spectroscopy",
  generic: "General",
};

/** Tools that work on any data: listed whatever the technique. */
export const GENERAL_TOOLS: readonly TechniqueActionId[] = [
  "configure-figure", "graph-builder", "signal-processing", "data-filter", "curvefit", "stats-chooser",
];

export interface TechniqueWorkflowStage {
  title: string;
  description: string;
  actions: readonly TechniqueActionId[];
}

export interface TechniqueWorkflow {
  label: string;
  summary: string;
  stages: readonly TechniqueWorkflowStage[];
}

const finish = (): TechniqueWorkflowStage => ({
  title: "Build and reuse",
  description: "Polish the result, then preserve a repeatable workflow.",
  actions: ["graph-builder", "pipeline", "plot-recipe-manager"],
});

const inspect = (): TechniqueWorkflowStage => ({
  title: "Inspect and prepare",
  description: "Verify the imported columns, create a safe first figure, or preview a non-destructive signal transform.",
  actions: ["quick-plot", "configure-figure", "signal-processing"],
});

export const TECHNIQUE_WORKFLOWS: Record<Technique, TechniqueWorkflow> = {
  sims: {
    label: "SIMS depth profile",
    summary: "Calibrate depth, process species signals, compare profiles, and measure regions.",
    stages: [
      inspect(),
      { title: "Process", description: "Calibrate depth and apply traceable signal corrections.", actions: ["sims-process"] },
      { title: "Compare and measure", description: "Compare species or quantify a selected depth region.", actions: ["sims-compare", "sims-region"] },
      finish(),
    ],
  },
  sans: {
    label: "Small-angle scattering",
    summary: "Inspect I(Q) with its errors on log-log axes, fit a model, and keep the resolution with the curve.",
    stages: [
      inspect(),
      { title: "Prepare", description: "Narrow the Q range without deleting source rows.", actions: ["data-filter"] },
      { title: "Fit", description: "Fit a model to I(Q); the imported error column weights the fit.", actions: ["curvefit"] },
      finish(),
    ],
  },
  "xrd.powder": {
    label: "Powder XRD",
    summary: "Prepare a diffraction pattern, fit peaks, and derive structure or broadening results.",
    stages: [
      inspect(),
      { title: "Prepare and fit peaks", description: "Remove background and use the guided peak workflow.", actions: ["baseline", "peak-wizard"] },
      { title: "Identify and reduce", description: "Identify the phases, compare a reference pattern, estimate crystallite size, or refine the unit cell.", actions: ["reductions-identify", "reductions-reference", "reductions-wh", "reductions-pawley"] },
      finish(),
    ],
  },
  "xrd.rsm": {
    label: "XRD reciprocal-space map",
    summary: "Extract defensible cuts and quantify strain or relaxation from a 2-D map.",
    stages: [
      inspect(),
      { title: "Extract", description: "Turn a chosen map region into a quantitative 1-D cut.", actions: ["roi-cuts"] },
      { title: "Analyze", description: "Locate film and substrate peaks and calculate strain and relaxation.", actions: ["rsm"] },
      finish(),
    ],
  },
  reflectometry: {
    label: "Reflectometry",
    summary: "Inspect reflectivity, model the layer stack, and extract thickness information.",
    stages: [
      inspect(),
      { title: "Model", description: "Fit a layer model and inspect measured, modeled, and SLD views.", actions: ["reflectivity", "reflview"] },
      { title: "Estimate thickness", description: "Use reflectivity-aware or general fringe-frequency analysis.", actions: ["reductions-reflfft", "reductions-fft"] },
      finish(),
    ],
  },
  "magnetometry.mvsh": {
    label: "Magnetization vs field",
    summary: "Correct units and background, then extract hysteresis-loop properties.",
    stages: [
      inspect(),
      { title: "Prepare", description: "Convert magnetic units or subtract a linear background.", actions: ["magtools"] },
      { title: "Analyze", description: "Extract coercivity, remanence, saturation, and loop metrics.", actions: ["hysteresis", "curvefit"] },
      finish(),
    ],
  },
  "magnetometry.mvst": {
    label: "Magnetization vs temperature",
    summary: "Standardize magnetic units, inspect temperature dependence, and fit a model.",
    stages: [
      inspect(),
      { title: "Prepare", description: "Convert units or fit molar susceptibility in the Curie–Weiss regime with explicit sample context.", actions: ["magtools"] },
      { title: "Analyze", description: "Fit the temperature-dependent response with a general model when Curie–Weiss is not appropriate.", actions: ["curvefit"] },
      finish(),
    ],
  },
  transport: {
    label: "Transport",
    summary: "Select the relevant rows, fit transport behavior, and preserve a reusable result.",
    stages: [
      inspect(),
      { title: "Prepare", description: "Narrow the analysis view without deleting source rows.", actions: ["data-filter"] },
      { title: "Analyze", description: "Fit the selected response or use the guided test chooser.", actions: ["curvefit", "stats-chooser"] },
      finish(),
    ],
  },
  spectroscopy: {
    label: "Spectroscopy",
    summary: "Correct the baseline, resolve peaks, and fit spectral features.",
    stages: [
      inspect(),
      { title: "Prepare and find peaks", description: "Estimate background and use the guided peak workflow.", actions: ["baseline", "peak-wizard"] },
      { title: "Fit", description: "Fit a selected spectral model and inspect residuals.", actions: ["curvefit"] },
      finish(),
    ],
  },
  generic: {
    label: "General data",
    summary: "Quantized could not identify a technique, so it will not guess a scientific workflow.",
    stages: [
      { title: "Choose the graph", description: "Assign columns explicitly, or use Quick Plot only when the structure is recognized.", actions: ["configure-figure", "quick-plot", "graph-builder"] },
      { title: "Prepare and analyze", description: "Process signals, filter rows, or choose a general fit or statistical test.", actions: ["signal-processing", "data-filter", "curvefit", "stats-chooser"] },
      { title: "Reuse", description: "Inspect recorded steps and save a reusable plot recipe.", actions: ["pipeline", "plot-recipe-manager"] },
    ],
  },
};

export function workflowArtifacts(ds: Dataset, hasFigure: boolean, hasReport: boolean): string[] {
  const out: string[] = [];
  if (hasFigure) out.push("Editable figure");
  if (ds.peakTable) out.push("Peak table");
  if (ds.fitSpec) out.push("Fit result");
  if (ds.reflFits?.length) out.push(`${ds.reflFits.length} reflectivity fit${ds.reflFits.length === 1 ? "" : "s"}`);
  if (hasReport) out.push("Linked report");
  return out;
}
