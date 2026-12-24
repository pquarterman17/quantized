// Calculators ▸ Magnetic tab — moment conversions / demagnetizing factors
// (preset shapes, or a custom geometry via lazy DemagCustomFields) / Curie-Weiss / Langevin / domain wall (calc.magnetic, ported from DiraCulator
// buildMagneticTab). Distinct from the magnetometry hysteresis analysis.
// Self-contained: owns its own local state so the shared useCalculators hook
// stays under the ceiling.

import { useState } from "react";

import { magneticCurieWeiss, magneticDemag, magneticDomainWall, magneticLangevin, magneticMomentConvert, magneticCurieWeissFit } from "../../../lib/api/magnetic";
import { lazyRegion } from "../../../lib/lazyRegion";
import {
  Button,
  Card,
  dual,
  Field,
  ROW,
  parseXYPairs,
  resultLine,
  useCard,
  withTouch,
} from "./shared";

const MOMENT_UNITS = ["emu", "Am2", "memu", "uemu"];
const DEMAG_SHAPES = [
  "Sphere",
  "Thin film (in-plane)",
  "Thin film (out-of-plane)",
  "Long cylinder (axial)",
  "Long cylinder (transverse)",
];
// Not a preset label: picks a geometry by its dimensions (DemagCustomFields).
const CUSTOM_DEMAG = "Custom geometry";

const DemagCustomFields = lazyRegion(() => import("./DemagCustomFields"), "Custom demag geometry");

export default function MagneticTab() {
  // Card 1 — moment conversions.
  const [momVal, setMomVal] = useState("1e-3");
  const [momUnit, setMomUnit] = useState("emu");
  const [momVol, setMomVol] = useState("0");
  const [momAtoms, setMomAtoms] = useState("0");
  const c1 = useCard("Magnetic");

  // Card 2 — demagnetizing factors.
  const [shape, setShape] = useState("Sphere");
  const c2 = useCard("Magnetic");

  // Card 3 — Curie-Weiss.
  const [cwC, setCwC] = useState("4.375");
  const [cwTheta, setCwTheta] = useState("-50");
  const c3 = useCard("Magnetic");

  // Card 4 — Langevin.
  const [langMu, setLangMu] = useState("1e-16");
  const [langH, setLangH] = useState("10000");
  const [langT, setLangT] = useState("300");
  const c4 = useCard("Magnetic");

  // Card 5 — domain wall.
  const [dwA, setDwA] = useState("2e-6");
  const [dwK, setDwK] = useState("4.8e6");
  const c5 = useCard("Magnetic");

  // Card 6 — Curie-Weiss fit from a pasted T, chi sweep.
  const [cwFitText, setCwFitText] = useState("");
  const c6 = useCard("Magnetic");

  return (
    <div style={{ marginTop: 12 }}>
      <Card title="Moment conversions">
        <div style={ROW}>
          <Field label="m" value={momVal} onChange={withTouch(c1.touch, setMomVal)} width={90} />
          <select
            className="qz-select"
            value={momUnit}
            onChange={(e) => {
              setMomUnit(e.target.value);
              c1.touch();
            }}
            aria-label="moment unit"
          >
            {MOMENT_UNITS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
        <div style={{ ...ROW, marginTop: 8 }}>
          <Field label="V" value={momVol} onChange={withTouch(c1.touch, setMomVol)} unit="cm³" width={72} />
          <Field label="atoms" value={momAtoms} onChange={withTouch(c1.touch, setMomAtoms)} width={84} />
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void c1.run(
                "Moment conversions",
                `moment=${momVal} ${momUnit}, volume=${momVol} cm³, atoms=${momAtoms}`,
                async () => {
                const vol = Number(momVol);
                const atoms = Number(momAtoms);
                const r = await magneticMomentConvert(
                  Number(momVal),
                  momUnit,
                  vol > 0 ? vol : undefined,
                  atoms > 0 ? atoms : undefined,
                );
                const m = r.m_si != null ? dual` · M = ${r.m_si} A/m` : "";
                const perAtom = r.mu_b_per_atom != null ? dual` · ${r.mu_b_per_atom} µ_B/atom` : "";
                return dual`${r.emu} emu = ${r.am2} A·m² = ${r.mu_b} µ_B${m}${perAtom}`;
                },
              )
            }
          >
            Convert
          </Button>
        </div>
        {resultLine(c1.result)}
      </Card>

      <Card title="Demagnetization factors">
        <div style={ROW}>
          <select
            className="qz-select"
            value={shape}
            onChange={(e) => {
              setShape(e.target.value);
              c2.touch();
            }}
            aria-label="shape"
          >
            {[...DEMAG_SHAPES, CUSTOM_DEMAG].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {shape !== CUSTOM_DEMAG && (
            <Button
              variant="primary"
              size="sm"
              onClick={() =>
                void c2.run("Demagnetization factors", `shape=${shape}`, async () => {
                  const r = await magneticDemag(shape);
                  return dual`Nz = ${r.Nz} · Nxy = ${r.Nxy} · 4πNz = ${r.n_cgs}`;
                })
              }
            >
              Calculate
            </Button>
          )}
        </div>
        {shape === CUSTOM_DEMAG && (
          <div style={{ marginTop: 8 }}>
            <DemagCustomFields card={c2} />
          </div>
        )}
        {resultLine(c2.result)}
      </Card>

      <Card title="Curie-Weiss law">
        <div style={ROW}>
          <Field label="C" value={cwC} onChange={withTouch(c3.touch, setCwC)} unit="emu·K/mol" width={72} />
          <Field label="θ" value={cwTheta} onChange={withTouch(c3.touch, setCwTheta)} unit="K" width={72} />
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void c3.run("Curie-Weiss law", `C=${cwC}, θ=${cwTheta} K`, async () => {
                const r = await magneticCurieWeiss(Number(cwC), Number(cwTheta));
                return dual`µ_eff = ${r.mu_eff} µ_B · ${r.mag_type}`;
              })
            }
          >
            Calculate
          </Button>
        </div>
        {resultLine(c3.result)}
      </Card>

      <Card title="Langevin / superparamagnetism">
        <div style={ROW}>
          <Field label="µ" value={langMu} onChange={withTouch(c4.touch, setLangMu)} unit="emu" width={72} />
          <Field label="H" value={langH} onChange={withTouch(c4.touch, setLangH)} unit="Oe" width={72} />
          <Field label="T" value={langT} onChange={withTouch(c4.touch, setLangT)} unit="K" width={64} />
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void c4.run(
                "Langevin / superparamagnetism",
                `μ=${langMu} emu, H=${langH} Oe, T=${langT} K`,
                async () => {
                const r = await magneticLangevin(Number(langMu), Number(langH), Number(langT));
                return dual`L(x) = ${r.L} at x = ${r.x}`;
                },
              )
            }
          >
            Calculate
          </Button>
        </div>
        {resultLine(c4.result)}
      </Card>

      <Card title="Domain wall & anisotropy">
        <div style={ROW}>
          <Field label="A" value={dwA} onChange={withTouch(c5.touch, setDwA)} unit="erg/cm" width={72} />
          <Field label="K" value={dwK} onChange={withTouch(c5.touch, setDwK)} unit="erg/cm³" width={72} />
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void c5.run("Domain wall & anisotropy", `A=${dwA} erg/cm, K=${dwK} erg/cm³`, async () => {
                const r = await magneticDomainWall(Number(dwA), Number(dwK));
                return dual`δ = ${r.delta_nm} nm · E_wall = ${r.e_wall_mj_m2} mJ/m²`;
              })
            }
          >
            Calculate
          </Button>
        </div>
        {resultLine(c5.result)}
      </Card>

      <Card title="Curie-Weiss fit (paste T, χ)">
        <div className="qzk-field-lbl" style={{ marginTop: 0, marginBottom: 4 }}>
          Paste temperature + susceptibility columns (one "T χ" pair per line —
          space, comma, or tab separated)
        </div>
        <textarea
          className="qz-input"
          style={{ width: "100%", minHeight: 80, fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" }}
          value={cwFitText}
          onChange={(e) => {
            setCwFitText(e.target.value);
            c6.touch();
          }}
          placeholder={"100, 0.0333\n150, 0.04\n200, 0.05\n..."}
          aria-label="Curie-Weiss T, chi data"
        />
        <div style={{ ...ROW, marginTop: 8 }}>
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              void c6.run("Curie-Weiss fit", `data=${JSON.stringify(cwFitText)}`, async () => {
                const { x: temperature, y: susceptibility } = parseXYPairs(cwFitText);
                if (temperature.length < 3) {
                  throw new Error("paste at least 3 valid T, χ rows");
                }
                const r = await magneticCurieWeissFit({ temperature, susceptibility });
                const used = r.fit_range_used && r.n_fit
                  ? ` · fitted on ${r.n_fit} points, T = ${r.fit_range_used[0].toPrecision(4)} to ${r.fit_range_used[1].toPrecision(4)} K (${r.range_source === "auto" ? "the linear high-T part of 1/χ, chosen automatically" : r.range_source ?? ""})`
                  : "";
                return dual`θ_CW = ${r.theta_cw} K · C = ${r.C} emu·K/mol · µ_eff = ${r.mu_eff ?? "undefined"} µ_B · R² = ${r.r2}${used}`;
              })
            }
          >
            Fit
          </Button>
        </div>
        {resultLine(c6.result)}
      </Card>
    </div>
  );
}
