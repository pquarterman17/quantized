// Reflectometry workspace: the model types (day-0 contract, lane R1).
//
// Lives in lib/ so store/reflWorkspace.ts (a lower layer that may not import
// components/) can use it; components/workshops/reflworkspace/reflWsTypes.ts
// re-exports it and proves the three structural copies below equal the
// component types they stand in for. Types only: no runtime code.
//
// One immutable `WsModel` is the single source of truth for the workspace. The
// model compiles (lane B, reflWsCompile) to the positional wire names the fit
// route reads (`L{i}.{field}`, `S{k}.L{i}.{field}`, `scale`, ...), so layer
// order lives in the array and identity lives in `WsLayer.id`: reordering rows
// can never re-map a per-layer setting onto a different layer.

export type Radiation = "xray" | "neutron";

/** Structural copy of workshops/reflectivity/reflGraded `GradedProfile`. */
export interface WsGradedProfile {
  knots: number[];
  method: "pchip" | "spline" | "makima" | "linear";
  isld?: number[];
  positions?: number[];
}

/** Structural copy of workshops/reflectivity/reflFitData `ChannelBinding`: one
 *  measured curve, which dataset and which of its columns. */
export interface WsChannelBinding {
  datasetId: string;
  rCol: number;
  drCol: number | null;
  dqCol: number | null;
  dqIsFwhm: boolean;
  spin: "none" | "+" | "-" | "+-" | "-+";
  /** This cross section's own Q window (Å⁻¹); absent or null = the data settings' window. */
  qMin?: number | null;
  qMax?: number | null;
}

/** One fit parameter: its value, whether the fit may move it, and its bounds
 *  (null = no bound on that side, filled by `defaultBounds` at compile time). */
export interface WsParam {
  value: number;
  vary: boolean;
  min: number | null;
  max: number | null;
}

/** The per-layer fields a sample may override. `msld` is the magnetic SLD that
 *  spin-polarised data read (sld +/- msld); `isld` is positive = absorption;
 *  `mangle` is the in-plane direction of the magnetisation in DEGREES from the
 *  guide field (0 = along it, the collinear model; refl1d's thetaM = 270 + angle). */
export type LayerField = "thickness" | "sld" | "isld" | "roughness" | "msld" | "mangle" | DeadField;

/** The part of a magnetic layer at its surface side (`dead_above`) and its substrate side (`dead_below`) that has no moment, in Å
 *  (calc/refl_dead.py). A layer that never had one declared has none of these fields at all: the request carries no field for it,
 *  because a dead layer declared as 0 is not bit for bit the layer without one. */
export type DeadField = "dead_above" | "dead_below";
/** The layer fields every layer has (all but the dead layers, which only a magnetic film layer may declare). */
export type CoreField = Exclude<LayerField, DeadField>;

/** The samples a model can hold: S1 is the primary, S2..S8 are additional. */
export type SampleId = "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7" | "S8";

/** One layer row. The first row is the incident medium (ambient) and the last
 *  the substrate; both stay fixed in place. Rows hold the PRIMARY sample's
 *  values; `perSample[Sk][field]` is a value that differs for sample k. A
 *  missing entry means "same as the primary" (a tied copy on the wire). */
export interface WsLayer {
  /** Stable for the life of the row (never a position); survives reorder. */
  id: string;
  name: string;
  /** SLD preset name; "" = the manual values below. */
  preset: string;
  /** Film only: a spline SLD(z) profile instead of a slab. Primary sample only. */
  graded?: WsGradedProfile;
  thickness: WsParam;
  sld: WsParam;
  isld: WsParam;
  roughness: WsParam;
  msld: WsParam;
  /** In degrees, never scaled; absent from a request unless the model needs it (see reflWsAngle). */
  mangle: WsParam;
  /** Magnetic dead layers: absent until the user gives one a value (never sent while absent). Film layers of polarised data only. */
  dead_above?: WsParam;
  dead_below?: WsParam;
  perSample: Partial<Record<SampleId, Partial<Record<LayerField, WsParam>>>>;
  /** Values a data set had of its own before the value menu made it share another's (reflWsSharing): going back to
   *  "separate for each data set" finds them again. Never sent, never read by the fit; absent = none. */
  kept?: Partial<Record<SampleId, Partial<Record<LayerField, WsParam>>>>;
  /** Fit settings of a graded layer's knots, keyed "sld{j}" / "isld{j}" (the knot
   *  VALUES live in `graded`; a knot with no entry is fixed, default bounds). */
  knotSettings?: Record<string, Partial<Pick<WsParam, "vary" | "min" | "max">>>;
  /** Film-stack seed: the SLD could not be computed. The model cannot be fitted
   *  until a material is picked (compile reports it). */
  sldPending?: boolean;
  /** Film-stack seed: the radiation the seeded manual SLD was computed for. */
  sldProbe?: Radiation;
}

/** A sample: its own layer values (per-layer overrides) but shared layer rows. A sample is what the screen calls a DATA SET
 *  (the cross sections measured at one field): `label` is the name the user gave it, and the instrument values below are
 *  its own when present (absent = it follows the primary's, the model's `globals`). */
export interface WsSample {
  id: SampleId;
  label: string;
  scale?: WsParam;
  background?: WsParam;
  /** Degrees; sent as `S{k}.theta_offset`. */
  thetaOffset?: WsParam;
  /** Degrees, FWHM; sent as `S{k}.sample_broadening`. */
  broadening?: WsParam;
  /** The beam's angular divergence for this data set (degrees, FWHM): the broadening cannot be used without it. */
  divergence?: number;
  /** Values this data set had of its own and gave up by joining a group (reflWsSetSharing): going back finds them. Never sent. */
  kept?: Partial<Record<SetField, WsParam>>;
  /** The data set's own share of the second domain and its moment (several data sets with a domain); absent = follows the first. */
  mix?: Partial<Record<MixField, WsParam>>;
  mixKept?: Partial<Record<MixField, WsParam>>;
}

/** The values of a second domain a data set may have of its own, named `mix.<field>` on the wire. */
export type MixField = "fraction" | "moment_scale" | "moment_angle";

/** The instrument values a data set may have of its own, by the wire name they are sent under. */
export type SetField = "scale" | "background" | "theta_offset" | "sample_broadening";

/** One measured curve (a cross section) and the sample (data set) it is fitted against. */
export interface WsData {
  channel: WsChannelBinding;
  sample: SampleId;
  /** Switched off: not fitted, not drawn, not exported, and nothing of it is lost (the data set comes back as it was). */
  off?: true;
}

/** A derived parameter: `target` (a wire name, e.g. "L3.thickness") is set to
 *  `expr`, a safe arithmetic expression of other wire names (calc/refl_expr.py;
 *  grammar fixtures in tests/fixtures/refl_expr_cases.json). */
export interface WsConstraint {
  id: string;
  target: string;
  expr: string;
}

/** The scale and background every curve shares. */
export interface WsGlobals {
  scale: WsParam;
  background: WsParam;
  /** The angle offset and the sample broadening every data set shares (degrees); absent = not used (0, not sent). */
  thetaOffset?: WsParam;
  broadening?: WsParam;
  /** Where the scale's value came from while nobody has touched it: "default" (the starting 1) or "file" (the
   *  intensity a bound data file states). Absent = the user's own, a restored fit's or an applied fit's: never
   *  overwritten. Not saved with a fit (the codec drops it), so a restored model keeps its scale. */
  scaleSource?: "default" | "file" | "estimate"; // estimate: read off the data, fitted from the start
  /** The same for the angle offset: "default" (none yet) or "estimate" (free within the error a detector-map curve states). */
  offsetSource?: "default" | "estimate";
}

/** A group of film layers written `count` times in a row (a superlattice; calc/refl_repeat.py).
 *  The group holds layer IDS, never positions, so reordering, inserting and deleting rows cannot move
 *  it onto other layers; positions become the request's first/last only at compile time. Its layers
 *  are one run of consecutive film rows (top to bottom) of ONE stack; groups never overlap or nest.
 *  Every repeat shares the one thickness, SLD and roughness of each member. */
export interface WsRepeat {
  /** Stable for the life of the group ("repeat-1"...). */
  id: string;
  layerIds: string[];
  /** 1 to 500; never fitted; the same for every sample. */
  count: number;
  /** The roughness of the very top interface of the group, when it differs from the first member's own roughness
   *  (which is also the interface between one period and the next). Absent = not used. */
  topRoughness?: WsParam;
  /** Optional drift of the periods from the group's first (the top rows of the table) to its last: `thickness` is the
   *  last period's extra thickness as a fraction of the mean period (0.02 = 2 percent), `roughness` the change of every
   *  roughness in Å, both centred so the listed values are the mean period (calc/refl_drift.py). Turned off, it is
   *  not sent but keeps its values for turning on again. Absent = never used. */
  drift?: WsDrift;
}

export interface WsDrift {
  on: boolean;
  thickness: WsParam;
  roughness: WsParam;
}

/** A second, non-interfering stack (calc/refl_mixture.py). Refused together
 *  with several samples in v1. */
/** The second domain's magnetisation as a whole (calc/refl_mixture.py `mix.moment_scale`, `mix.moment_angle`): every
 *  magnetic layer of the second stack has `scale` times the first stack's magnetic SLD, at the one `angle` from the
 *  field. `scale` runs from -1 to 1 (negative: reversed), `angle` from -90 to 90 degrees. */
export interface WsMoment {
  scale: WsParam;
  angle: WsParam;
}

export interface WsMixture {
  layers: WsLayer[];
  fraction: WsParam;
  /** A domain only: the size factor and the angle of its moment. */
  moment?: WsMoment;
  /** One sentence about how this second stack was opened (a record written before the moment existed). */
  note?: string;
  /** Repeat groups of this stack's rows. */
  repeats?: WsRepeat[];
  /** The second stack is a magnetic domain of the first (lib/reflWsDomain.ts): derived from it, every field but the angle tied. */
  domain?: true;
  /** A domain with its OWN magnetic profile (lib/reflWsDomain.ts), instead of `domain`: structure tied to the first stack, the magnetic SLD and
   *  angle of the listed layers (first-stack ids) the second stack's own. A release without this field opens it as an ordinary second stack with
   *  the same ties, so the same fit. */
  own?: string[];
  /** The own magnetic SLDs that still follow the first stack (the user has not touched them): by layer id, the first-stack value each was taken from. */
  from?: Record<string, number>;
  /** Own values the user had set before going back to the scaled copy, by first-stack layer id; restored on return. Never sent. */
  ownKept?: Record<string, { msld?: WsParam; mangle?: WsParam; from?: number }>;
  /** Layer ids whose own angle the user has set (the SLD's counterpart is its absence from `from`). */
  turned?: string[];
  /** Constraints that only make sense in the OTHER mode, set aside at a switch; `layers` are the second stack's ids when they were. Never sent. */
  aside?: { layers: string[]; constraints: WsConstraint[] };
  /** On the set-aside second stack of this session only (never in a model): the constraints turning it off removed, with the layer ids they counted by. */
  off?: { layers: string[]; second: string[]; constraints: WsConstraint[] };
}

export interface WsModel {
  /** Always "collinear": the engine is chosen by the server from the channels and angles (calc/refl_spin_model). */
  engine: "collinear";
  radiation: Radiation;
  /** Ambient first, substrate last, at least two rows. */
  layers: WsLayer[];
  /** S1 first; at most eight. */
  samples: WsSample[];
  data: WsData[];
  constraints: WsConstraint[];
  globals: WsGlobals;
  mixture?: WsMixture;
  /** Repeat groups of `layers` (absent: none). */
  repeats?: WsRepeat[];
}
