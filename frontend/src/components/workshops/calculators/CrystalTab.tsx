// Calculators ▸ Crystal tab — interplanar d-spacing (all 7 systems) + unit-cell
// volume & theoretical density (calc.crystallography + calc.formula), then the
// lattice-dependent cards (interplanar angle, bond angle, plane spacing table)
// and the self-contained film cards (tetragonal distortion, Poisson strain,
// atomic density — FilmStrainCards).
// Presentational; state in useCalculators. Hexagonal additionally offers the
// 4-index Miller-Bravais (hkil) plane notation alongside the ordinary 3-index
// (hkl) form — see calc.crystallography.hkl_to_hkil for the i = -(h+k) rule.

import { useState } from "react";

import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { Button, Select } from "../../primitives";
import { fmtNum } from "../../../lib/format";
import { crystalInterplanarAngle } from "../../../lib/api/crystallography";
import PhasePresetPicker from "../structures/PhasePresetPicker";
import StructurePresetPicker from "../structures/StructurePresetPicker";
import type { LatticePreset } from "../../../lib/crystalStructure";
import BondAngleCard from "./BondAngleCard";
import { AtomicDensityCard, PoissonStrainCard, TetragonalDistortionCard } from "./FilmStrainCards";
import PlaneSpacingTableCard from "./PlaneSpacingTableCard";
import { Card, CopyButton, ROW, dual, resultLine, useCard, withTouch } from "./shared";
import { latticeFormPatch } from "./useCrystalCalc";
import {
  assembleCell,
  CRYSTAL_SYSTEMS,
  type CalculatorsState,
  type CellAngle,
  type CrystalForm,
} from "./useCalculators";
import Icon from "../../../lib/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const ANGLE_GLYPH: Record<CellAngle, string> = { alpha: "α", beta: "β", gamma: "γ" };

/** Space-separated Miller notation, e.g. "1 1 -2 0" (ASCII, unambiguous with
 *  negative indices — never a bare "1 1-2 0"). */
function fmtMiller(indices: number[]): string {
  return indices.map((n) => (Number.isFinite(n) ? String(n) : "?")).join(" ");
}

export default function CrystalTab({ c }: { c: CalculatorsState }) {
  const spec = CRYSTAL_SYSTEMS.find((s) => s.value === c.crystal.system);
  const lengths = spec?.lengths ?? [];
  const angles = spec?.angles ?? [];
  const isHex = c.crystal.system === "hexagonal";
  const [millerMode, setMillerMode] = useState<"3" | "4">("3");
  // Interplanar-angle card — same crystal system/lattice as above; two plane
  // index sets are its own local state.
  const [ah1, setAh1] = useState("1");
  const [ak1, setAk1] = useState("0");
  const [al1, setAl1] = useState("0");
  const [ah2, setAh2] = useState("1");
  const [ak2, setAk2] = useState("1");
  const [al2, setAl2] = useState("0");
  const angleCard = useCard("Crystal");
  // The bond-angle card is owned HERE (not inside BondAngleCard) so its
  // invalidation goes through the same single touch path as the interplanar
  // angle card below — one mechanism invalidates every lattice-dependent
  // card on this tab synchronously, rather than each card independently
  // diffing the lattice via its own effect.
  const bondCard = useCard("Crystal");
  // The plane-spacing table reads the shared lattice too — same touch path.
  const planeCard = useCard("Crystal");
  // Owned here so a preset can set it with the cell (a CIF or phase knows its
  // Bravais centering; the plane table must not stay on P for Si).
  const [planeCentering, setPlaneCentering] = useState("P");
  // The reference phase currently shown as chosen; a hand edit clears it.
  const [phaseName, setPhaseName] = useState("");
  // Both cards consume the shared lattice as well as their own local
  // inputs (hkl pairs / fractional coordinates). Keep that dependency
  // explicit so a lattice edit clears a completed result and disowns an
  // in-flight request for the previous cell.
  const updateLattice = (patch: Partial<CrystalForm>): void => {
    c.updCrystal(patch);
    angleCard.touch();
    bondCard.touch();
    planeCard.touch();
  };
  // A hand edit of the lattice: the shown preset no longer describes it.
  const editLattice = (patch: Partial<CrystalForm>): void => {
    setPhaseName("");
    updateLattice(patch);
  };
  // A CIF or reference-phase preset sets the cell and, when it knows one, the
  // plane table's centering.
  const applyPreset = (p: LatticePreset, phase: string): void => {
    setPhaseName(phase);
    if (p.centering) setPlaneCentering(p.centering);
    updateLattice(latticeFormPatch(p));
  };
  const show4Index = isHex && millerMode === "4";
  const hNum = Number(c.crystal.h);
  const kNum = Number(c.crystal.k);
  const lNum = Number(c.crystal.l);
  // i = -(h+k): the Miller-Bravais closure rule (calc.crystallography.hkl_to_hkil).
  // Always shown derived from h, k as the user types — never independently editable.
  const derivedI = -(hNum + kNum);
  return (
    <div style={{ marginTop: 12 }}>
      <Select
        options={CRYSTAL_SYSTEMS.map((s) => ({ value: s.value, label: s.label }))}
        value={c.crystal.system}
        onChange={(e) => editLattice({ system: e.target.value })}
        aria-label="crystal system"
      />
      <div style={{ marginTop: 8 }}>
        <StructurePresetPicker onApply={(p) => applyPreset(p, "")} />
      </div>
      <div style={{ marginTop: 6 }}>
        <PhasePresetPicker selected={phaseName} onApply={(p, phase) => applyPreset(p, phase.name)} />
      </div>

      {/* Lattice lengths (a always; b/c per system) */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>
          a
        </span>
        <NumberField aria-label="Lattice a (Å)" value={c.crystal.a} width={64} onChange={(v) => editLattice({ a: v })} />
        {lengths.includes("b") && (
          <>
            <span className="qzk-field-lbl" style={{ margin: 0 }}>
              b
            </span>
            <NumberField aria-label="Lattice b (Å)" value={c.crystal.b} width={64} onChange={(v) => editLattice({ b: v })} />
          </>
        )}
        {lengths.includes("c") && (
          <>
            <span className="qzk-field-lbl" style={{ margin: 0 }}>
              c
            </span>
            <NumberField aria-label="Lattice c (Å)" value={c.crystal.c} width={64} onChange={(v) => editLattice({ c: v })} />
          </>
        )}
        <span style={{ color: "var(--text-faint)" }}>Å</span>
      </div>

      {/* Lattice angles (only for low-symmetry systems) */}
      {angles.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {angles.map((ang) => (
            <span key={ang} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span className="qzk-field-lbl" style={{ margin: 0 }}>
                {ANGLE_GLYPH[ang]}
              </span>
              <NumberField aria-label={`${ANGLE_GLYPH[ang]}`}
                value={c.crystal[ang]}
                width={64}
                onChange={(v) => editLattice({ [ang]: v })}
              />
            </span>
          ))}
          <span style={{ color: "var(--text-faint)" }}>°</span>
        </div>
      )}

      {/* d-spacing from Miller indices */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>
          {show4Index ? "hkil" : "hkl"}
        </span>
        <NumberField
          value={c.crystal.h}
          width={44}
          onChange={(v) => c.updCrystal({ h: v })}
          aria-label="h"
        />
        <NumberField
          value={c.crystal.k}
          width={44}
          onChange={(v) => c.updCrystal({ k: v })}
          aria-label="k"
        />
        {show4Index && (
          <NumberField
            value={Number.isFinite(derivedI) ? derivedI : ""}
            width={44}
            disabled
            aria-label="i (derived)"
            title="derived: i = -(h+k), not editable"
          />
        )}
        <NumberField
          value={c.crystal.l}
          width={44}
          onChange={(v) => c.updCrystal({ l: v })}
          aria-label="l"
        />
        {isHex && (
          <SegmentedControl<"3" | "4">
            options={[
              { value: "3", label: "3-idx" },
              { value: "4", label: "4-idx" },
            ]}
            value={millerMode}
            onChange={setMillerMode}
          />
        )}
        <Button aria-label="Calculate" variant="primary" size="sm" disabled={c.crBusy} disabledReason={c.crBusy && "Still working; wait for it to finish."} onClick={() => void c.crCompute()}>
          =
        </Button>
      </div>
      {c.crResult && !c.crError && (
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums", fontSize: "var(--font-size-lg)" }}>
            d = {fmtNum(c.crResult.d)} <span style={{ color: "var(--text-dim)" }}>Å</span>
            <CopyButton value={String(c.crResult.d)} label="d-spacing" />
          </span>
          {isHex && (
            <span className="qzk-ds-meta" style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" }}>
              (hkl) {fmtMiller([hNum, kNum, lNum])} = (hkil) {fmtMiller([hNum, kNum, derivedI, lNum])}
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={c.sendDToXray}
            title="Use this d in the X-ray tab (d → 2θ → Q)"
          >
            <span><Icon d={ARROW_RIGHT} label="To" /> X-ray</span>
          </Button>
        </div>
      )}
      {c.crError && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {c.crError}
        </div>
      )}

      {/* Cell volume + theoretical density (shares the lattice above) */}
      <div className="qzk-field-lbl" style={{ marginTop: 16 }}>
        Cell volume &amp; density
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>
          formula
        </span>
        <NumberField
          numeric={false}
          value={c.crystal.formula}
          width={92}
          onChange={(v) => c.updCrystal({ formula: v })}
          aria-label="chemical formula"
        />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>
          Z
        </span>
        <NumberField aria-label="Formula units Z" value={c.crystal.z} width={44} onChange={(v) => c.updCrystal({ z: v })} />
        <Button aria-label="Calculate" variant="primary" size="sm" disabled={c.cellBusy} disabledReason={c.cellBusy && "Still working; wait for it to finish."} onClick={() => void c.cellCompute()}>
          =
        </Button>
      </div>
      {c.cellResult && !c.cellError && (
        <div style={{ marginTop: 10, fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" }}>
          <div style={{ fontSize: "var(--font-size-lg)" }}>
            V = {fmtNum(c.cellResult.volume)} <span style={{ color: "var(--text-dim)" }}>Å³</span>
            <CopyButton value={String(c.cellResult.volume)} label="cell volume" />
          </div>
          {c.cellResult.density != null && (
            <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ color: "var(--text-dim)" }}>
                ρ = {fmtNum(c.cellResult.density)} g/cm³
                {c.cellResult.molar_mass != null && (
                  <> · M = {fmtNum(c.cellResult.molar_mass)} g/mol</>
                )}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={c.sendCellToSld}
                title="Use this formula + theoretical density in the SLD tab"
              >
                <span><Icon d={ARROW_RIGHT} label="To" /> SLD</span>
              </Button>
            </div>
          )}
        </div>
      )}
      {c.cellError && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {c.cellError}
        </div>
      )}

      {/* Interplanar angle — reuses the system + lattice above; two plane index sets */}
      <Card title="Interplanar angle">
        <div style={ROW}>
          <span className="qzk-field-lbl" style={{ margin: 0 }}>
            hkl₁
          </span>
          <NumberField value={ah1} width={40} onChange={withTouch(angleCard.touch, setAh1)} aria-label="h1" />
          <NumberField value={ak1} width={40} onChange={withTouch(angleCard.touch, setAk1)} aria-label="k1" />
          <NumberField value={al1} width={40} onChange={withTouch(angleCard.touch, setAl1)} aria-label="l1" />
          <span className="qzk-field-lbl" style={{ margin: 0 }}>
            hkl₂
          </span>
          <NumberField value={ah2} width={40} onChange={withTouch(angleCard.touch, setAh2)} aria-label="h2" />
          <NumberField value={ak2} width={40} onChange={withTouch(angleCard.touch, setAk2)} aria-label="k2" />
          <NumberField value={al2} width={40} onChange={withTouch(angleCard.touch, setAl2)} aria-label="l2" />
          <Button
            aria-label="Calculate"
            variant="primary"
            size="sm"
            onClick={() =>
              void angleCard.run(
                "Interplanar angle",
                `cell=${JSON.stringify(c.crystal)}, hkl₁=(${ah1},${ak1},${al1}), hkl₂=(${ah2},${ak2},${al2})`,
                async () => {
                const cell = assembleCell(c.crystal);
                const h1v = Number(ah1);
                const k1v = Number(ak1);
                const l1v = Number(al1);
                const h2v = Number(ah2);
                const k2v = Number(ak2);
                const l2v = Number(al2);
                if ([h1v, k1v, l1v, h2v, k2v, l2v].some((v) => !Number.isFinite(v))) {
                  throw new Error("enter numeric Miller indices for both planes");
                }
                const r = await crystalInterplanarAngle({
                  system: c.crystal.system,
                  ...cell,
                  h1: h1v,
                  k1: k1v,
                  l1: l1v,
                  h2: h2v,
                  k2: k2v,
                  l2: l2v,
                });
                return dual`φ = ${r.angle_deg}°  (d₁ = ${r.d1} Å, d₂ = ${r.d2} Å)`;
                },
              )
            }
          >
            =
          </Button>
        </div>
        {resultLine(angleCard.result)}
      </Card>
      <BondAngleCard crystal={c.crystal} card={bondCard} />
      <PlaneSpacingTableCard
        crystal={c.crystal}
        card={planeCard}
        centering={planeCentering}
        onCenteringChange={setPlaneCentering}
      />
      <TetragonalDistortionCard />
      <PoissonStrainCard />
      <AtomicDensityCard />
    </div>
  );
}
