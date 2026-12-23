// Origin .otp/.otpu graph-template import — the frontend half of MAIN_PLAN #5
// (GAP_ECOSYSTEM #5; backend shipped 2026-07-07: io/origin_project/templates.py
// decoded by routes/import_template.py's POST /api/import/template/upload,
// which returns a GraphTemplate-shaped dict: name/style/overrides/seriesStyles).
// A deliberate SMALL standalone client module rather than an api.ts append —
// templates are a separate import surface from the dataset parsers (they're
// style presets, not DataStructs; the backend keeps them out of io/registry.py
// for the same reason). Imported templates land in the SAME saved
// graph-templates store the Figure Builder reads (lib/figuredoc's
// localStorage list), tagged `source: "origin"` and de-duplicated by name so
// an import can never silently overwrite a user-saved template.

// `./api/http`, not `./api`, and the template store passed in rather than
// imported from `./figuredoc`: a lazy import of either eager module splits it
// out of its shared chunk, which measured +300 B eager (bundle diet slice 21).
import { postForm } from "./api/http";
import type { GraphTemplate } from "./figuredoc";
// Shared with the P3.5 operation layer (lib/nameKeyedRecipes.ts), which needs
// the same collision rule for renames and duplicates. In its own leaf module
// so importing it here — from an eagerly-reachable file — cannot reach that
// layer's sidecar-index and recipe-store imports.
import { uniqueTemplateName } from "./uniqueName";
import type { FigureOverrides } from "./figureOverrides";
import type { ExportSeriesStyle } from "./exportStyles";
import { toast } from "../store/toasts";
import { EXTENSION } from "./nameTail";

// The "Import Origin template…" command (commands/fileCommands.ts) owns its
// ".otp,.otpu" picker filter and loads this module only once files are
// picked (bundle diet slice 21), so nothing eager may value-import it.

/** The saved graph-templates store: lib/figuredoc.ts's `loadGraphTemplates`
 *  and `saveGraphTemplate`, handed in by the caller. */
export interface GraphTemplateStore {
  load: () => GraphTemplate[];
  save: (t: GraphTemplate) => unknown;
}

/** Upload a template file's bytes to the backend decoder (the same FormData
 *  shape as api.ts::uploadFile, via the shared postForm helper). */
export function uploadOriginTemplate(file: File): Promise<unknown> {
  const form = new FormData();
  form.append("file", file, file.name);
  return postForm<unknown>("/api/import/template/upload", form);
}

/** Validate the decoder's GraphTemplate-shaped response and tag its
 *  provenance. Honestly partial upstream stays honestly partial here:
 *  overrides/seriesStyles pass through as-is (or null), never defaulted.
 *  Returns null for anything that isn't template-shaped. */
export function sanitizeImportedTemplate(v: unknown, fallbackName: string): GraphTemplate | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const name = typeof o.name === "string" && o.name.trim() ? o.name.trim() : fallbackName;
  if (!name) return null;
  const style = typeof o.style === "string" && o.style ? o.style : "default";
  const overrides =
    typeof o.overrides === "object" && o.overrides !== null && !Array.isArray(o.overrides)
      ? (o.overrides as FigureOverrides)
      : null;
  const seriesStyles = Array.isArray(o.seriesStyles)
    ? (o.seriesStyles as (ExportSeriesStyle | null)[]).map(markOriginColorChosen)
    : null;
  return { name, style, overrides, seriesStyles, source: "origin" };
}

/** BUG-016 round 4 (review F2): an Origin template is a PRODUCER of pinned
 *  style arrays, not a legacy population — every template imported tomorrow
 *  arrives here — and its colours are CHOSEN by construction. They are RGB
 *  hexes decoded out of the `.otp`/`.otpu` file's own curve records
 *  (`io/origin_project/templates.py`'s `_HEX_RE`), which is a colour someone
 *  set in Origin; this app's palette had no part in it.
 *
 *  Marking them explicitly matters because the alternative is silence: an
 *  unflagged colour is UNVOUCHED at the wire boundary and a grouped export
 *  omits it (`exportStyles.toWireSeriesStyles`), so an imported template's
 *  curve colour would be dropped from exactly the export the template was
 *  imported to style. Measured before this: `toWireSeriesStyles([{color:
 *  "#7fb3ff", width: 3, marker: true}], true)` -> `[{width: 3, marker: true}]`.
 *
 *  Only `colorDerived` is added — "honestly partial upstream stays honestly
 *  partial here" still holds for every other key. */
function markOriginColorChosen(entry: ExportSeriesStyle | null): ExportSeriesStyle | null {
  if (entry === null || typeof entry !== "object") return entry;
  if (typeof entry.color !== "string") return entry;
  return { ...entry, colorDerived: false };
}

/** First name in `name`, `name (2)`, `name (3)`, … not already taken —
 *  saveGraphTemplate upserts by name, so an import must never reuse one
 *  (re-importing the same file appends a numbered copy instead of clobbering
 *  the earlier import or a user-saved template). */


/** Full flow for one file: upload → sanitize → unique-name → persist into the
 *  saved graph-templates store. Throws (with the backend's 422 detail when
 *  available) so the caller can surface per-file failures. */
export async function importOriginTemplateFile(file: File, store: GraphTemplateStore): Promise<GraphTemplate> {
  const raw = await uploadOriginTemplate(file);
  const stem = file.name.replace(EXTENSION, "");
  const t = sanitizeImportedTemplate(raw, stem);
  if (!t) throw new Error(`"${file.name}" did not decode to a graph template`);
  const named = {
    ...t,
    name: uniqueTemplateName(t.name, new Set(store.load().map((x) => x.name))),
  };
  store.save(named);
  return named;
}

/** The file-picker branch (App.tsx's "Import Origin template…" command):
 *  import each picked file independently — one bad template toasts its error
 *  and never blocks the rest (the same per-file isolation importFiles has).
 *  Returns the successfully imported templates (for tests/status). */
export async function importOriginTemplateFiles(files: File[], store: GraphTemplateStore): Promise<GraphTemplate[]> {
  const imported: GraphTemplate[] = [];
  for (const file of files) {
    try {
      const t = await importOriginTemplateFile(file, store);
      imported.push(t);
      toast(`imported graph template "${t.name}"`, "ok");
    } catch (e) {
      toast(`${file.name}: ${e instanceof Error ? e.message : "template import failed"}`, "danger");
    }
  }
  return imported;
}
