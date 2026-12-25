// Reflectivity fit — "Estimate uncertainty (DREAM)" for one fit record (P2.2
// slice 4), shown under the live fit and under a saved one: the sampling
// settings, Run / Cancel with the job's progress, and — once the record has a
// posterior — its intervals beside the least-squares values, the R-hat
// verdict, the run's size, and the band actions. Thin: the state is
// useReflDream's, the summary the record's.

import { Button } from "../../primitives";
import { WorkbenchProgress } from "../workbench/WorkbenchParts";
import BufferedNumberField from "../../primitives/BufferedNumberField";
import PosteriorCorrelation from "./PosteriorCorrelation";
import PosteriorTable from "./PosteriorTable";
import type { ReflFitRecord } from "../reflectivity/reflFitRecord";
import type { DreamSettings } from "../reflectivity/reflPosterior";
import HelpButton from "../../primitives/HelpButton";
import { misfitLine, scaleLine, shortCaveat, shortWarning } from "./reflWsUncertaintyText";
import { DOMAIN_NOTE_TOPIC, domainNote } from "./reflWsDomainNotes";
import type { ReflDreamState } from "../reflectivity/useReflDream";
import type { ResultsContext } from "./reflWsResults";

const MONO = { fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" } as const;
const FAINT = { color: "var(--text-faint)" } as const;

function Setting({ label, value, min, max, width = 64, disabled, onValue, optional }: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  width?: number;
  disabled: boolean;
  optional?: boolean;
  onValue: (v: number | null) => void;
}) {
  return (
    <label className="qzk-ds-meta" style={{ ...FAINT, display: "inline-flex", gap: 4, alignItems: "center" }}>
      {label}
      <BufferedNumberField
        aria-label={label}
        value={value ?? undefined}
        width={width}
        min={min}
        max={max}
        required={!optional}
        disabled={disabled}
        onValue={(v) => {
          if (v === undefined) {
            if (optional) onValue(null);
          } else if (Number.isInteger(v) && v >= min && v <= max) onValue(v);
        }}
      />
    </label>
  );
}

export default function ReflUncertainty({
  dream,
  record,
  runDream,
  blockedReason,
  names,
}: {
  dream: ReflDreamState;
  record: ReflFitRecord;
  /** Starts the estimate (the workspace passes the sample stacks of a multi-sample fit along). */
  runDream?: (record: ReflFitRecord) => Promise<void>;
  /** Why this record cannot be sampled, when the caller knows more than the record does. */
  blockedReason?: string | null;
  /** The layer names the fit ran with, for the posterior rows. */
  names?: Pick<ResultsContext, "layerNames" | "secondLayerNames">;
}) {
  const s = dream.settings;
  const set = (k: keyof DreamSettings) => (v: number | null) => dream.setSettings({ [k]: v });
  const blocked = blockedReason !== undefined ? blockedReason : dream.blocked(record);
  const mine = dream.runningFor === record.id;
  const post = record.posterior;
  const caveat = post ? shortCaveat(post, names ?? {}) : null;
  const off = post ? misfitLine(post) : null;
  const c = post?.convergence;
  return (
    <section aria-label="uncertainty" style={{ marginTop: 14, paddingTop: 10, borderTop: "1px solid var(--border-soft)" }}>
      <div className="qzk-field-lbl" style={{ marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
        Uncertainty (DREAM posterior)
        <HelpButton topic="refl-dream" label="the DREAM uncertainty estimate" />
      </div>
      {blocked ? (
        <div className="qzk-ds-meta qzk-msg" role="note" style={{ color: "var(--warn)" }}>
          {blocked}.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <Setting label="samples" value={s.samples} min={100} max={200_000} width={72} disabled={dream.busy} onValue={set("samples")} />
            <Setting label="burn-in" value={s.burn} min={0} max={5_000} disabled={dream.busy} onValue={set("burn")} />
            <Setting label="chains/param" value={s.pop} min={1} max={20} width={44} disabled={dream.busy} onValue={set("pop")} />
            <Setting label="seed" value={s.seed} min={0} max={4_294_967_295} disabled={dream.busy} optional onValue={set("seed")} />
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <Button size="sm" variant="primary" disabled={dream.busy} onClick={() => void (runDream ?? dream.run)(record)}>
              {mine ? "Sampling…" : post ? "Re-estimate uncertainty (DREAM)" : "Estimate uncertainty (DREAM)"}
            </Button>
            <Button size="sm" disabled={!mine} onClick={() => void dream.cancel()}>
              Cancel
            </Button>
          </div>
        </>
      )}

      {mine && (
        <WorkbenchProgress
          label="DREAM progress"
          progress={{ fraction: dream.progress, message: dream.message || "sampling posterior" }}
        />
      )}

      {dream.error && dream.errorFor === record.id && !dream.busy && (
        <div className="qzk-ds-meta qzk-msg" role="alert" style={{ marginTop: 8, color: "var(--danger)" }}>
          {dream.error}
        </div>
      )}

      {post && c && (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          {off && (
            <div className="qzk-ds-meta qzk-msg" role="alert" style={{ color: "var(--danger)" }} title={post.misfit?.message} data-testid="refl-dream-misfit">
              {off}
            </div>
          )}
          {caveat && (
            <div className="qzk-ds-meta qzk-msg" role="alert" style={{ color: "var(--warn)" }}>
              {caveat}
            </div>
          )}
          <PosteriorTable posterior={post} ls={record.result.parameters} names={names} />
          <div className="qzk-ds-meta" style={FAINT} data-testid="refl-dream-scale-note">
            {scaleLine(record.result.reduced_chi2)}
          </div>
          <PosteriorCorrelation posterior={post} />
          <div className="qzk-ds-meta" style={FAINT} data-testid="refl-dream-run">
            <span style={MONO}>{c.n_draws}</span> draws · <span style={MONO}>{c.n_chains}</span> chains · burn-in{" "}
            <span style={MONO}>{c.burn}</span> · thin <span style={MONO}>{c.thin}</span> · R-hat max{" "}
            <span style={MONO}>{c.rhat_max == null ? "—" : c.rhat_max.toFixed(3)}</span>
            {off && (post.misfit?.stray != null ? " · draws far from the best" : " · best fit far from the data")}
            {post.settings.seed != null && (
              <>
                {" "}
                · seed <span style={MONO}>{post.settings.seed}</span>
                {c.reproducible ? "" : " (not reproducible on this install)"}
              </>
            )}
          </div>
          {post.warnings
            .filter((w) => !w.startsWith("R-hat") && w !== post.misfit?.message)
            .map((w) => [w, shortWarning(w, names ?? {})] as const)
            .filter((x): x is readonly [string, string] => x[1] !== null)
            .map(([w, short]) => (
              <div key={w} className="qzk-ds-meta qzk-msg" role="note" style={{ color: "var(--warn)" }} title={w}>
                {short}
                {domainNote(w) && <HelpButton topic={DOMAIN_NOTE_TOPIC} label="this note" />}
              </div>
            ))}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Button size="sm" disabled={!dream.hasBands(record) || dream.bandsAdded(record)} onClick={() => void dream.addBands(record)}>
              {dream.bandsAdded(record) ? "Uncertainty bands added" : "Add uncertainty bands"}
            </Button>
            <Button size="sm" disabled={!dream.hasBands(record)} onClick={() => dream.openBandPlot(record)}>
              Open band plot
            </Button>
          </div>
          {!dream.hasBands(record) && (
            <div className="qzk-ds-meta" style={FAINT}>
              Bands not stored: re-estimate to plot them.
            </div>
          )}
        </div>
      )}
    </section>
  );
}
