// Every recorded step replays to the same numbers (the table: test/replayParityCases.ts). This half is the app:
// each case is recorded through the store, replayed on the same file, then run over the second files as a batch
// does. The worksheets, fits, exported script and saved template are pinned in lib/__fixtures__/replayParity.json,
// which tests/test_replay_parity.py holds `qz run` and the script to (1e-9).
//
// The backend is the REAL one, recorded: rewrite the fixture against a running server with
//   QZ_API_TOKEN=replay-parity-fixture-token-000000000 uv run uvicorn quantized.app:app --port 8765 &
//   QZ_PARITY_SERVER=http://127.0.0.1:8765 npx vitest run src/components/workshops/pipeline/replayParity.test.ts
// Every recorded exchange is re-posted to the real routes by the Python test.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { STEP_KINDS, type PipelineStep } from "../../../lib/pipeline";
import { pipelineToScript } from "../../../lib/pipelineScript";
import { deriveExpectations } from "../../../lib/recipeExpect";
import { serializeTemplate, parseTemplate, toTemplate } from "../../../lib/template";
import type { DataStruct } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { CASES, EXEMPT, FILES, UI_LINES, type FileName, type ParityCase } from "../../../test/replayParityCases";
import { executeSteps } from "./executeSteps";
import { runTemplateOnDataset } from "./runTemplate";
import "../../../store/moreActionsReady";

vi.mock("../../../store/toasts", () => ({ toast: vi.fn(), failWithRetry: vi.fn() }));

const SRC = join(__dirname, "..", "..", "..");
const FIXTURE = join(SRC, "lib", "__fixtures__", "replayParity.json");
const SERVER = process.env.QZ_PARITY_SERVER;
const TOKEN = "replay-parity-fixture-token-000000000";

interface Exchange { path: string; body: unknown; response: unknown }
const recorded: { files: typeof FILES; data: Record<string, DataStruct>; exchanges: Exchange[]; cases: Record<string, unknown> } =
  SERVER ? { files: FILES, data: {}, exchanges: [], cases: {} } : JSON.parse(readFileSync(FIXTURE, "utf8"));

const realFetch = globalThis.fetch;
vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
  const path = String(url);
  const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
  const key = JSON.stringify([path, body]);
  let hit = recorded.exchanges.find((x) => JSON.stringify([x.path, x.body]) === key);
  if (!hit) {
    if (!SERVER) throw new Error(`no recorded answer for ${path}: rewrite the fixture (this file's header)`);
    const res = await realFetch(SERVER + path, { ...init, headers: { ...(init?.headers as Record<string, string>), "x-quantized-token": TOKEN } });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    hit = { path, body, response: await res.json() };
    recorded.exchanges.push(hit);
  }
  return new Response(JSON.stringify(hit.response), { status: 200, headers: { "Content-Type": "application/json" } });
});

/** The CSV as the importer gives it: a blank cell is `null` on the wire (tests/test_replay_parity.py checks this against `quantized.api.load`). */
function parse(text: string): DataStruct {
  const [head, ...rows] = text.trim().split("\n");
  const named = head.split(",").map((h) => /^(.*) \((.*)\)$/.exec(h)!);
  const cells = rows.map((r) => r.split(",").map((c) => (c === "" ? (null as unknown as number) : Number(c))));
  return {
    time: cells.map((r) => r[0]),
    values: cells.map((r) => r.slice(1)),
    labels: named.slice(1).map((n) => n[1]),
    units: named.slice(1).map((n) => n[2]),
    metadata: { x_column_name: named[0][1], x_column_unit: named[0][2] },
  };
}

async function open(file: FileName, excluded?: number[]): Promise<void> {
  const { seedErrorRoles } = await seeder;
  const sheet = (id: string, f: FileName) => ({ id, name: `${f}.csv`, data: parse(FILES[f]), errorRoles: seedErrorRoles(parse(FILES[f])) });
  useApp.setState({
    datasets: [{ ...sheet("in", file), ...(excluded ? { excludedRows: excluded } : {}) }, sheet("bg", "bg")],
    folders: [], activeId: "in", selectedIds: ["in"], xKey: null, yKeys: [0], seriesOrder: null,
    macroRecording: false, macroSteps: [], pipelineRunning: false, recalcMode: "off",
  });
}
const seeder = import("../../../lib/errorRoles").then((m) => ({
  seedErrorRoles: (d: DataStruct) => {
    const roles = m.figureSeedErrorBindings({ data: d });
    return roles.length ? roles : undefined;
  },
}));

const sheetOf = (id: string) => {
  const d = useApp.getState().datasets.find((s) => s.id === id)!.data;
  return { time: d.time, values: d.values, labels: d.labels, units: d.units };
};
const fitNumbers = (fits: readonly Record<string, unknown>[]) => fits.map((f) => ({ params: f.params, R2: f.R2 }));
/** JSON as the fixture stores it (a NaN is null). */
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const covered = new Set<string>();

/** Dataset ids are minted per session: renumbered in order of appearance. */
function stableIds<T>(v: T): T {
  const seen = new Map<string, string>();
  return JSON.parse(JSON.stringify(v).replace(/ds-[a-z0-9]+-\d+/g, (id) => seen.get(id) ?? (seen.set(id, `ds-${seen.size + 1}`), seen.get(id)!))) as T;
}

async function runCase(c: ParityCase) {
  await open("a", c.excluded);
  useApp.getState().startMacro();
  await c.record();
  useApp.getState().stopMacro();
  const steps: PipelineStep[] = useApp.getState().macroSteps;
  for (const s of steps) {
    covered.add(`kind:${s.kind}`);
    if (s.kind === "transform") covered.add(`op:${String(s.params.op)}`);
  }
  const target = useApp.getState().activeId!;
  const appSheet = sheetOf(target);
  const spec = useApp.getState().datasets.find((d) => d.id === "in")!.fitSpec;
  const script = pipelineToScript(steps);
  const example = useApp.getState().datasets.find((d) => d.id === "in")!;
  const template = serializeTemplate(toTemplate(c.id, steps, [], { expects: deriveExpectations(steps, example) }));

  await open("a", c.excluded);
  const replay = await executeSteps(parseTemplate(template).steps, "in", undefined, undefined, { stopOnFailure: true });
  expect(Object.values(replay.log).filter((l) => l.status === "failed")).toEqual([]);
  const replayed = sheetOf(replay.target);
  expect(json(replayed)).toEqual(json(appSheet));
  if (spec) expect((replay.fits.at(-1)!.params as number[])).toEqual(spec.params);

  const files: Record<string, unknown> = { a: { sheet: appSheet, fits: fitNumbers(replay.fits) } };
  for (const file of c.also ?? []) {
    await open(file);
    const before = new Set(useApp.getState().datasets.map((d) => d.id));
    const t = parseTemplate(template);
    const row = await runTemplateOnDataset(t, "in", `${file}.csv`);
    if (row.failed) {
      files[file] = { failed: row.failed };
      continue;
    }
    // Where the batch left the file's result: a new worksheet, else the file's own.
    const made = useApp.getState().datasets.filter((d) => !before.has(d.id));
    const out = made.at(-1)?.id ?? "in";
    // The fits again, on the same sheet the batch ran on (the row keeps only declared outputs).
    await open(file);
    const { bindForBatch, conformForBatch } = await import("../../../lib/recipeBatchBind");
    const ds = useApp.getState().datasets[0];
    const bind = bindForBatch(t, ds, new Set(["in", "bg"]));
    if (bind.conform) {
      const { conformErrorRoles } = await import("../../../lib/recipePreflight");
      const c = conformForBatch(t, ds.data, bind);
      useApp.setState((st) => ({ datasets: st.datasets.map((d) => (d.id === "in" ? { ...d, data: c.data, errorRoles: conformErrorRoles(d.errorRoles, c) } : d)) }));
    }
    const again = await executeSteps(t.steps, "in", undefined, undefined, { stopOnFailure: true });
    expect(Object.values(again.log).filter((l) => l.status === "failed")).toEqual([]);
    await open(file);
    await runTemplateOnDataset(t, "in", `${file}.csv`);
    const fresh = useApp.getState().datasets.filter((d) => !before.has(d.id));
    files[file] = { sheet: sheetOf(fresh.at(-1)?.id ?? out), fits: fitNumbers(again.fits) };
  }
  return stableIds({ template, script, appOnly: c.appOnly?.source ?? null, excluded: c.excluded ?? [], files });
}

beforeEach(() => expect.hasAssertions());

describe("every recorded step replays to the same numbers", () => {
  it.each(CASES.map((c) => [c.id, c] as const))("%s", async (_id, c) => {
    const got = await runCase(c);
    if (SERVER) recorded.cases[c.id] = got;
    expect(got).toEqual(recorded.cases[c.id]);
  });

  afterAll(() => {
    if (!SERVER) return;
    for (const name of Object.keys(FILES) as FileName[]) recorded.data[name] = json(parse(FILES[name]));
    writeFileSync(FIXTURE, JSON.stringify(recorded) + "\n");
  });
});

describe("the table covers everything the app records", () => {
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? (e.name === "test" ? [] : sources(join(dir, e.name))) : /(?<!\.test)\.tsx?$/.test(e.name) ? [readFileSync(join(dir, e.name), "utf8")] : [],
    );
  const all = sources(SRC);
  const add = (kind: string) => `add a case to CASES in src/test/replayParityCases.ts that records ${kind}, or name it in EXEMPT with the reason`;

  it("has every step kind and every transform op", () => {
    const transformSource = readFileSync(join(SRC, "lib", "transformRun.ts"), "utf8");
    const union = transformSource.slice(transformSource.indexOf("export type TransformParams"), transformSource.indexOf("/** What the review step"));
    const ops = new Set<string>();
    const literals = (text: string) => [...text.matchAll(/"(\w+)"/g)].forEach((m) => ops.add(m[1]));
    for (const m of union.matchAll(/op: ((?:"\w+"(?: \| )?)+)/g)) literals(m[1]);
    const expand = (name: string): void => {
      const alias = all.map((s) => new RegExp(`export type ${name} =\\s*\\|?\\s*([A-Z][\\w\\s|]*);`).exec(s)).find(Boolean);
      if (alias) return alias[1].split("|").forEach((part) => expand(part.trim()));
      const spelled = all.map((s) => new RegExp(`export type ${name} =([\\s\\S]*?\\bop: [\\s\\S]*?);\\n\\n`).exec(s)).find(Boolean);
      if (spelled) {
        for (const m of spelled[1].matchAll(/op: ((?:"\w+"(?: \| )?)+)/g)) literals(m[1]);
        return;
      }
      const decl = all.map((s) => new RegExp(`(?:interface ${name}\\b[^{]*|type ${name} = )\\{[^}]*?\\bop: ((?:"\\w+"(?: \\| )?|[\\w\\["\\]]+)+)`).exec(s)).find(Boolean);
      expect(decl, `the op of ${name}`).toBeTruthy();
      literals(decl![1]);
    };
    for (const m of union.matchAll(/\| (\w+Params)\b/g)) expand(m[1]);
    expect(ops.size).toBeGreaterThan(20);
    const wanted = [...STEP_KINDS.filter((k) => k !== "ui").map((k) => `kind:${k}`), ...[...ops].map((o) => `op:${o}`)];
    for (const key of wanted) expect(covered.has(key) || key in EXEMPT, add(key)).toBe(true);
    expect(covered.has("kind:ui"), add("kind:ui")).toBe(true);
  });

  it("has every recorded qz. line", () => {
    // The exporter's own lines are Python calls (`qz.apply_corrections(`), not recordings.
    const found = new Set(all.filter((s) => !s.includes("import quantized.api as qz") && !s.includes("// The exported script's call") && !s.includes("`qz.fit_model(...)`")).flatMap((s) => [...s.matchAll(/[`'"]qz\.(\w+)\(/g)].map((m) => m[1])));
    expect([...found].filter((f) => !UI_LINES.includes(f)), "a new recorded line: add it to UI_LINES, and if it is a runnable step kind add a case").toEqual([]);
  });
});
