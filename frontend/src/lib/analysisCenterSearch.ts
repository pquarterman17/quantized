// Analysis Center search (WORKBENCH_REPLACEMENT_GAP_AUDIT 2.1). A non-empty
// query searches EVERY tool and EVERY saved result, whatever tab or category
// the center is showing; the tab/category stay as the empty-query landing view
// and are restored when the query is cleared. Tools match on the same text the
// center already indexes (`AnalysisTool.searchText`: label, description, the
// command's curated `keywords` terminology, category, required inputs) plus
// the command id, and the command palette's ONE synonym table (`bg` finds
// baseline tools, `denoise` finds smoothing): `lib/paletteSynonyms.ts`, data
// only. It deliberately does NOT import the palette ranker (a module shared by
// the lazy palette and this lazy center is split into a new chunk whose preload
// entry lands in the eager bundle); the table module has no imports, so the
// shared chunk is just the table. A synonym match ranks below a direct one and
// never above a tool the typed text names outright.

import type { AnalysisTool } from "./analysisCenter";
import { matchesAnalysisSearch } from "./analysisCenter";
import type { AnalysisResult } from "./analysisResult";
import { synonymPhrases } from "./paletteSynonyms";
import type { Dataset } from "./types";

const words = (text: string): string[] => text.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const plainLabel = (tool: AnalysisTool): string => tool.action.label.replace(/…$/, "").trim().toLocaleLowerCase();

/** The tool is named outright by the typed text: its label or its command id. */
function isExact(tool: AnalysisTool, query: string): boolean {
  const q = words(query).join(" ");
  return q === words(plainLabel(tool)).join(" ") || q === tool.action.id.toLocaleLowerCase();
}

/** The tool's text carries every word of one of the synonym phrases the typed `term` stands for. */
function synonymHit(tool: AnalysisTool, term: string): boolean {
  return synonymPhrases(term).some((phrase) => phrase.split(" ").every((word) => tool.searchText.includes(word)));
}

/** Points for a term that matched only through a synonym: under every direct label, id or keyword hit (>= 2), more when the synonym is in the label. */
function synonymScore(term: string, label: readonly string[]): number {
  return synonymPhrases(term).some((phrase) => phrase.split(" ").every((word) => label.some((w) => w.startsWith(word)))) ? 1.5 : 0.5;
}

/** How strongly the typed words hit the label, then the id, then the rest. */
function score(tool: AnalysisTool, terms: readonly string[]): number {
  const label = words(plainLabel(tool));
  const id = words(tool.action.id);
  let total = 0;
  for (const term of terms) {
    if (label.includes(term)) total += 6;
    else if (label.some((word) => word.startsWith(term))) total += 4;
    else if (id.some((word) => word.startsWith(term))) total += 3;
    else if (words(tool.action.keywords ?? "").includes(term)) total += 2;
    else if (!tool.searchText.includes(term) && synonymHit(tool, term)) total += synonymScore(term, label);
    else total += 1;
  }
  return total;
}

/** Tools matching `query`, best first: a compatible exact match leads, then
 *  compatible tools by score, then incompatible ones (still listed so the user
 *  learns what they would need). */
export function searchAnalysisTools(tools: readonly AnalysisTool[], query: string): AnalysisTool[] {
  const terms = words(query);
  if (terms.length === 0) return [];
  const idMatch = (tool: AnalysisTool): boolean => terms.every((term) => words(tool.action.id).some((word) => word.startsWith(term)));
  const tier = (tool: AnalysisTool): number => (isExact(tool, query) ? (tool.available ? 0 : 1) : tool.available ? 2 : 3);
  const scored = new Map(tools.map((tool) => [tool.action.id, score(tool, terms)]));
  return tools
    .filter((tool) => matchesAnalysisSearch(tool, query) || idMatch(tool) || terms.every((term) => tool.searchText.includes(term) || synonymHit(tool, term)))
    .sort((a, b) => tier(a) - tier(b) || (scored.get(b.action.id) ?? 0) - (scored.get(a.action.id) ?? 0) || a.action.label.localeCompare(b.action.label));
}

/** Saved results matching every typed word in the result name, its producing
 *  tool, its source worksheets or the worksheets it wrote (a fit report sheet); results on the active worksheet first, then
 *  newest. The one filter the "Existing results" tab uses too. */
export function searchAnalysisResults(
  results: readonly AnalysisResult[],
  datasets: readonly Dataset[],
  query: string,
  activeId: string | null,
): AnalysisResult[] {
  const names = new Map(datasets.map((dataset) => [dataset.id, dataset.name]));
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const time = (result: AnalysisResult): number => Date.parse(result.updatedAt ?? result.createdAt);
  return results
    .filter((result) => {
      const text = [result.name, result.producer.label, ...result.sources.map((source) => names.get(source.datasetId) ?? ""), ...result.outputs.map((output) => names.get(output.datasetId) ?? "")].join(" ").toLocaleLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => Number(b.sources.some((s) => s.datasetId === activeId)) - Number(a.sources.some((s) => s.datasetId === activeId)) || time(b) - time(a));
}
