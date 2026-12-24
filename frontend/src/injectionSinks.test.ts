// The page runs only the app's own script: no source module turns a string
// into markup or code (one audited exception), and the few places that build
// markup, DOM or script text from imported strings keep them as text.
import { describe, expect, it } from "vitest";

import { equationToLatex } from "./lib/equationLatex";
import { renderTex } from "./lib/katexRender";
import { sanitizeLayer } from "./lib/graphLayersSanitize";
import { originPreviewDataUrl } from "./lib/originPreview";
import type { OriginSavedPreview } from "./lib/originFidelityTypes";
import { py } from "./lib/pipeline";
import { richLabelAst } from "./lib/richtext";
import { svgResult } from "./lib/thumbnailSvg";
import { richDomFragment } from "./lib/uplotRichLabels";

const SOURCES = import.meta.glob("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

const SINK = /\binnerHTML\s*\+?=|\bouterHTML\s*\+?=|insertAdjacentHTML\(|document\.write\(|createContextualFragment|\bsrcdoc\s*=|\bsrcDoc=|\beval\(|new Function\(|dangerouslySetInnerHTML=/;

const HOSTILE = '<img src=x onerror=a()><script>a()</script>"\'';

describe("injection sinks", () => {
  it("no module writes markup or evaluates a string, except the KaTeX preview", () => {
    const hits = Object.entries(SOURCES)
      .filter(([path]) => !/\.(test|testkit)\.tsx?$/.test(path))
      .filter(([, text]) => text.split("\n").some((line) => !/^\s*(\/\/|\*)/.test(line) && SINK.test(line)))
      .map(([path]) => path);
    expect(hits).toEqual(["./components/workshops/curvefit/EquationPreview.tsx"]);
  });

  it("KaTeX emits no link, resource or attribute from its input", () => {
    const box = document.createElement("div");
    const inputs = [
      "\\href{javascript:a()}{u}",
      "\\url{javascript:a()}",
      "\\includegraphics{https://example.invalid/x.png}",
      "\\htmlData{x=1}{u}",
      `\\text{${HOSTILE}}`,
      equationToLatex(HOSTILE) ?? "x",
    ];
    for (const tex of inputs) {
      box.innerHTML = renderTex(tex) ?? "";
      expect(box.querySelectorAll("a, img, script, [href], [src], [data-x]")).toHaveLength(0);
    }
  });

  it("a rich label builds text nodes only", () => {
    const box = document.createElement("div");
    box.appendChild(richDomFragment(richLabelAst(`${HOSTILE} $x^{<b onclick=a()>}$ _{y}`) ?? [], document));
    expect(box.querySelectorAll("img, script, b[onclick]")).toHaveLength(0);
    for (const el of box.querySelectorAll("*")) expect([...el.attributes].map((a) => a.name)).not.toContain("onerror");
  });

  it("a thumbnail's SVG keeps its label as text", () => {
    const { url } = svgResult("", `"><script>a()</script>`);
    const svg = new DOMParser().parseFromString(decodeURIComponent(url.slice(url.indexOf(",") + 1)), "image/svg+xml");
    expect(svg.querySelectorAll("script")).toHaveLength(0);
    expect(svg.documentElement.getAttribute("aria-label")).toBe(`"><script>a()</script>`);
  });

  it("an image from a saved file is a data: image or nothing", () => {
    for (const src of ["javascript:a()", "https://example.invalid/x.png", "/api/jobs", "data:text/html;base64,AAAA"]) {
      expect(sanitizeLayer({ id: "a", kind: "image", src })).toBeNull();
    }
    const preview = { format: "png", mime: "image/png", width: 1, height: 1, sha256: "a".repeat(64), data: '"/><script>' };
    expect(originPreviewDataUrl(preview as unknown as OriginSavedPreview)).toBeNull();
  });

  it("a name in the exported Python script stays one string literal", () => {
    const name = 'a"\n\\"); import os #';
    expect(py(name)).not.toContain("\n");
    expect(JSON.parse(py(name))).toBe(name);
  });
});
