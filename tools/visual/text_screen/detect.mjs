// Text detector for the real browser: records every canvas fillText/strokeText (transform, font, clip) of the
// CURRENT frame of each canvas, plus the boxes of DOM texts of the stage; then lists text against text, text
// across a plot frame, and text cut at an edge. The patch lives in the page (init script), not in shipped code.
export const INIT = `(() => {
  const P = CanvasRenderingContext2D.prototype;
  const frames = new WeakMap();
  const regs = new Set();
  const fr = (c) => { let f = frames.get(c); if (!f) { f = { calls: [] }; frames.set(c, f); regs.add(c); } return f; };
  const st = new WeakMap();
  const S = (ctx) => { let s = st.get(ctx); if (!s) { s = { stack: [], clip: null, path: null }; st.set(ctx, s); } return s; };
  const dev = (ctx, x, y) => { const m = ctx.getTransform(); return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; };
  const wrap = (name, f) => { const o = P[name]; P[name] = function (...a) { try { f.call(this, a); } catch (e) {} return o.apply(this, a); }; };
  const origW = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
  const origH = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height");
  Object.defineProperty(HTMLCanvasElement.prototype, "width", { ...origW, set(v) { frames.delete(this); origW.set.call(this, v); } });
  Object.defineProperty(HTMLCanvasElement.prototype, "height", { ...origH, set(v) { frames.delete(this); origH.set.call(this, v); } });
  wrap("clearRect", function (a) { const c = this.canvas; const m = this.getTransform(); if (Math.abs(a[2] * m.a) >= c.width * 0.9 && Math.abs(a[3] * m.d) >= c.height * 0.9) fr(c).calls = []; });
  wrap("save", function () { const s = S(this); s.stack.push(s.clip); });
  wrap("restore", function () { const s = S(this); if (s.stack.length) s.clip = s.stack.pop(); });
  wrap("beginPath", function () { S(this).path = null; });
  wrap("rect", function (a) { const s = S(this); const p = [dev(this, a[0], a[1]), dev(this, a[0] + a[2], a[1] + a[3])]; const b = [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), Math.max(p[0][1], p[1][1])]; s.path = s.path ? [Math.min(s.path[0], b[0]), Math.min(s.path[1], b[1]), Math.max(s.path[2], b[2]), Math.max(s.path[3], b[3])] : b; });
  wrap("clip", function (a) { const s = S(this); if (!s.path || typeof a[0] === "object") return; const p = s.path, c = s.clip; s.clip = c ? [Math.max(c[0], p[0]), Math.max(c[1], p[1]), Math.min(c[2], p[2]), Math.min(c[3], p[3])] : p; });
  for (const fn of ["fillText", "strokeText"]) {
    wrap(fn, function (a) {
      const c = this.canvas; if (!(c instanceof HTMLCanvasElement)) return;
      const t = String(a[0]); if (!t.trim()) return;
      const m = this.measureText(t);
      const sc = typeof a[3] === "number" && a[3] > 0 && m.width > a[3] ? a[3] / m.width : 1; const x0 = a[1] - m.actualBoundingBoxLeft * sc, x1 = a[1] + m.actualBoundingBoxRight * sc, y0 = a[2] - m.actualBoundingBoxAscent, y1 = a[2] + m.actualBoundingBoxDescent;
      if (!(x1 > x0 && y1 > y0)) return;
      const q = [dev(this, x0, y0), dev(this, x1, y0), dev(this, x1, y1), dev(this, x0, y1)].flat();
      fr(c).calls.push({ t, q, clip: S(this).clip ? S(this).clip.slice() : null, font: this.font, fn });
    });
  }
  window.__txtCollect = () => {
    const stage = document.querySelector(".qzk-stage") || document.body;
    const out = { canvases: [], plots: [], dom: [], legends: [] };
    document.querySelectorAll(".qzk-legend").forEach((o) => { const r = o.getBoundingClientRect(); if (r.width > 4) out.legends.push([r.left, r.top, r.right, r.bottom]); });
    for (const c of regs) {
      if (!c.isConnected) continue;
      const r = c.getBoundingClientRect(); if (r.width < 4 || r.height < 4) continue;
      const cs = getComputedStyle(c); if (cs.visibility === "hidden" || cs.display === "none") continue;
      let vis = [r.left, r.top, r.right, r.bottom];
      for (let e = c.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.overflow !== "visible" || s.overflowX !== "visible" || s.overflowY !== "visible") { const b = e.getBoundingClientRect(); vis = [Math.max(vis[0], b.left), Math.max(vis[1], b.top), Math.min(vis[2], b.right), Math.min(vis[3], b.bottom)]; } }
      const kx = r.width / c.width, ky = r.height / c.height;
      const texts = (frames.get(c)?.calls ?? []).map((k) => ({ t: k.t, font: k.font, q: [0, 1, 2, 3].map((i) => [r.left + k.q[2 * i] * kx, r.top + k.q[2 * i + 1] * ky]), clip: k.clip && [r.left + k.clip[0] * kx, r.top + k.clip[1] * ky, r.left + k.clip[2] * kx, r.top + k.clip[3] * ky] }));
      out.canvases.push({ rect: [r.left, r.top, r.right, r.bottom], vis, texts });
    }
    document.querySelectorAll(".u-over").forEach((o) => { const r = o.getBoundingClientRect(); if (r.width > 4) out.plots.push([r.left, r.top, r.right, r.bottom]); });
    const skip = ".qzk-float-tools, .qz-sr-only, button, [role=toolbar], [role=tablist], .u-axis, .u-over";
    const w = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n; (n = w.nextNode()); ) {
      const el = n.parentElement; if (!el || seen.has(el) || el.closest(skip)) continue;
      const s = getComputedStyle(el); if (s.visibility === "hidden" || s.display === "none") continue;
      const rng = document.createRange(); rng.selectNodeContents(el); const r = rng.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || !(el.textContent || "").trim()) continue;
      seen.add(el);
      let vis = null;
      for (let e = el.parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflow !== "visible") { const b = e.getBoundingClientRect(); vis = vis ? [Math.max(vis[0], b.left), Math.max(vis[1], b.top), Math.min(vis[2], b.right), Math.min(vis[3], b.bottom)] : [b.left, b.top, b.right, b.bottom]; } }
      out.dom.push({ t: (el.textContent || "").trim().slice(0, 40), cls: String(el.className).slice(0, 60), r: [r.left, r.top, r.right, r.bottom], vis });
    }
    return out;
  };
})();`;

const aabb = (q) => { const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const axisAligned = (q) => Math.abs(q[0][1] - q[1][1]) < 0.01 || Math.abs(q[0][0] - q[1][0]) < 0.01;
/** Penetration depth of two convex quads (SAT): 0 when they do not overlap. */
function depth(a, b) {
  let best = Infinity;
  for (const poly of [a, b]) for (let i = 0; i < 4; i++) {
    const p = poly[i], r = poly[(i + 1) % 4]; let nx = -(r[1] - p[1]), ny = r[0] - p[0]; const l = Math.hypot(nx, ny); if (!l) continue; nx /= l; ny /= l;
    const pa = a.map((v) => v[0] * nx + v[1] * ny), pb = b.map((v) => v[0] * nx + v[1] * ny);
    const o = Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
    if (o <= 0) return 0; best = Math.min(best, o);
  }
  return best;
}
const rq = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];

/** Findings of one collected page: kinds "text-text", "frame" (text crosses a plot frame), "cut" (past a clip / canvas / container edge). */
export function analyze(col, o = {}) {
  const minD = o.minDepth ?? 1;
  const items = [];
  col.canvases.forEach((c, ci) => c.texts.forEach((x) => items.push({ src: "canvas" + ci, t: x.t, q: x.q, clip: x.clip, vis: c.vis, rect: c.rect })));
  col.dom.forEach((d) => items.push({ src: "dom", t: d.t, q: rq(d.r), vis: d.vis, cls: d.cls }));
  const out = [];
  // dedupe the same text drawn twice at the same place (outline + fill)
  const uniq = [];
  for (const it of items) if (!uniq.some((u) => u.t === it.t && u.q.every((p, i) => Math.abs(p[0] - it.q[i][0]) < 0.6 && Math.abs(p[1] - it.q[i][1]) < 0.6))) uniq.push(it);
  for (let i = 0; i < uniq.length; i++) for (let j = i + 1; j < uniq.length; j++) {
    const a = uniq[i], b = uniq[j];
    const d = depth(a.q, b.q);
    const A = aabb(a.q), B = aabb(b.q);
    const gap = Math.max(B[0] - A[2], A[0] - B[2], B[1] - A[3], A[1] - B[3]); // a text TOUCHING another (under 1.2 px apart) reads as one: tick numbers against the title under them
    if (d < minD && axisAligned(a.q) && axisAligned(b.q) && gap < 1.2 && Math.min(A[2], B[2]) - Math.max(A[0], B[0]) > 2 && !(a.src === "dom" && b.src === "dom")) out.push({ kind: "text-text", a: a.t, b: b.t, pt: +Math.max(d, -gap).toFixed(1), at: a.src + "/" + b.src, box: A.map(Math.round) });
    else if (d >= minD) out.push({ kind: "text-text", a: a.t, b: b.t, pt: +d.toFixed(1), at: a.src + "/" + b.src, box: aabb(a.q).map(Math.round) });
  }
  for (const L of col.legends) for (const it of uniq) {
    const bb = aabb(it.q);
    if (it.src === "dom" && bb[0] >= L[0] - 1 && bb[2] <= L[2] + 1 && bb[1] >= L[1] - 1 && bb[3] <= L[3] + 1) continue;
    const ox = Math.min(bb[2], L[2]) - Math.max(bb[0], L[0]), oy = Math.min(bb[3], L[3]) - Math.max(bb[1], L[1]);
    if (ox >= 2 && oy >= 2) out.push({ kind: "text-legend", a: it.t, pt: +Math.min(ox, oy).toFixed(1), at: it.src, box: bb.map(Math.round) });
  }
  for (const it of uniq) {
    const bb = aabb(it.q), w = bb[2] - bb[0], h = bb[3] - bb[1];
    for (const p of col.plots) {
      // crosses a frame EDGE: the text lies on both sides of the edge line by more than minD and spans the edge's extent
      const [L, T, R, B] = p;
      const cross = (lo, hi, e, olo, ohi, elo, ehi) => lo < e - minD && hi > e + minD && ohi > elo + minD && olo < ehi - minD;
      let pen = 0;
      if (cross(bb[0], bb[2], L, bb[1], bb[3], T, B)) pen = Math.max(pen, Math.min(L - bb[0], bb[2] - L));
      if (cross(bb[0], bb[2], R, bb[1], bb[3], T, B)) pen = Math.max(pen, Math.min(R - bb[0], bb[2] - R));
      if (cross(bb[1], bb[3], T, bb[0], bb[2], L, R)) pen = Math.max(pen, Math.min(T - bb[1], bb[3] - T));
      if (cross(bb[1], bb[3], B, bb[0], bb[2], L, R)) pen = Math.max(pen, Math.min(B - bb[1], bb[3] - B));
      if (pen > minD && !(w > (R - L) * 0.98 && h > (B - T) * 0.98)) out.push({ kind: "frame", a: it.t, pt: +pen.toFixed(1), at: it.src, box: bb.map(Math.round) });
    }
    const lim = (r, name) => {
      if (!r) return;
      const e = Math.max(r[0] - bb[0], r[1] - bb[1], bb[2] - r[2], bb[3] - r[3]);
      // fully outside a clip means not drawn at all, not "cut"
      const inside = bb[2] > r[0] && bb[0] < r[2] && bb[3] > r[1] && bb[1] < r[3];
      if (e > 1.5 && inside) out.push({ kind: "cut", a: it.t, pt: +e.toFixed(1), at: it.src + ":" + name, box: bb.map(Math.round) });
    };
    lim(it.clip, "clip"); lim(it.vis, "edge");
  }
  return out;
}
export const table = (rows) => { const m = {}; for (const r of rows) m[r.kind] = (m[r.kind] || 0) + 1; return m; };
