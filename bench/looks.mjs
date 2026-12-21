// Which vision model each kind of look needs: every look question below, on every candidate model, once.
//   node bench/looks.mjs [model[:effort] ...]      default: haiku opus:low
// The inputs are made the way the investigator makes them (grid copies, crops) and the answers are graded
// with the same kind of patterns as bench/questions.json. Writes bench/results/looks-<time>.json.
import fs from "node:fs";
import path from "node:path";
import { make } from "../images.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const pics = path.join(here, "images");
const img = make({ settings: { IMAGES_CWD: pics } });
const models = (process.argv.slice(2).length ? process.argv.slice(2) : ["haiku", "opus:low"]).map((m) => { const [model, effort] = m.split(":"); return { model, effort }; });

const grid = async (f, o) => (await img.grid(f, o)).path;
const Q = [
  { id: "plan-red", kind: "describe", files: async () => [await grid("plan-check.jpg")], q: "Which grid cells hold the part of the plan drawn red, and does it run up-down or left-right? Give its pixel range from the rulers.",
    expect: ["F[45]", "(up.?down|vertical|top to bottom)"], any: ["11[4-9]\\d", "5[5-7]\\d", "8[89]\\d"] },
  { id: "layers-darkest", kind: "describe", files: async () => [await grid("layers.jpg", { cols: 2, rows: 2 })], q: "This picture is four tiles in a 2x2 grid. Which tile is darkest overall, and what does its label say?",
    expect: ["(B1|top.?right|upper.?right)"], any: ["every lamp off", "dusk"] },
  { id: "layers-tint", kind: "describe", files: async () => [await grid("layers.jpg", { cols: 2, rows: 2 })], q: "Which of the four tiles has areas tinted blue and red over the picture, and what does its label say?",
    expect: ["(B2|bottom.?right|lower.?right)", "zone"] },
  { id: "rota", kind: "describe", files: async () => ["watch-rota.jpg"], q: "Who is on the Wednesday shift in this notice, and when does the shift start?",
    expect: ["Angua", "Dorfl", "21:00"] },
  { id: "drawing-dims", kind: "describe", files: async () => [await grid("drawing.jpg")], q: "Which dimension figures are written along the top of this drawing, from left to right?",
    expect: ["1200", "1500", "1900"] },
  { id: "marks-list", kind: "describe", files: async () => ["marks.jpg"], q: "Which things are marked on the cottage picture, according to the list beside it?",
    expect: ["gate camera", "wi-?fi", "garden beam"] },
  { id: "page-overflow", kind: "describe", files: async () => [await grid("library-390.png")], q: "This is a 390 px wide phone screenshot. Does anything run past the right edge of the screen? What, and in which cells?",
    expect: ["(table|hours|restricted)"], any: ["(cut|past|beyond|overflow|off|truncat|clipped)"] },
  { id: "compare-edited", kind: "compare", files: async () => ["drawing.jpg", "drawing-edited.jpg"], q: "",
    expect: ["FAIL", "front room", "VERDICT FAIL"] },
  { id: "compare-render-ref", kind: "compare", files: async () => ["model-render.jpg", "ground-floor-plan.jpg"], q: "",
    expect: ["render"], any: ["REFUSED", "refus", "cannot (be )?(used|serve)", "not a (real|valid)"] },
  { id: "compare-same", kind: "compare", files: async () => ["drawing.jpg", "drawing-shifted.jpg"], q: "",
    expect: ["VERDICT PASS"] },
  { id: "review-library", kind: "review", files: async () => ["library-390.png", "library-1440.png"], q: "The library's opening hours page at a phone and a desktop width.",
    expect: ["(table|hours)"], any: ["(block|fix).*(table|hours|edge|cut|overflow|wide)", "(table|hours).*(block|fix)"] },
];

const rows = [];
for (const m of models) {
  for (const q of Q) {
    const files = (await q.files()).map((f) => (path.isAbsolute(f) ? f : path.join(pics, f)));
    let r, error;
    try {
      r = await img.look(files, { question: q.q || undefined, kind: q.kind, model: m.model, effort: m.effort });
    } catch (e) {
      error = String(e.message).slice(0, 300);
    }
    const a = r?.answer ?? "";
    const missing = (q.expect ?? []).filter((re) => !new RegExp(re, "i").test(a));
    const anyOk = !q.any?.length || q.any.some((re) => new RegExp(re, "i").test(a));
    const pass = !error && !missing.length && anyOk;
    const row = { model: m.model + (m.effort ? `:${m.effort}` : ""), id: q.id, kind: q.kind, pass, seconds: r?.seconds, costUsd: r?.costUsd, missing: [...missing, ...(anyOk ? [] : [`one of ${q.any.join(" | ")}`])], error, answer: a.slice(0, 1500) };
    rows.push(row);
    console.log(`${pass ? "pass" : "FAIL"}  ${row.model.padEnd(9)} ${q.kind.padEnd(8)} ${q.id.padEnd(20)} ${String(row.seconds ?? "-").padStart(5)}s  $${(row.costUsd ?? 0).toFixed(4)}${pass ? "" : `  missing: ${row.missing.join(", ") || error}`}`);
  }
}
const sum = {};
for (const r of rows) {
  const k = `${r.model} ${r.kind}`;
  const s = (sum[k] ??= { model: r.model, kind: r.kind, passed: 0, of: 0, seconds: 0, costUsd: 0 });
  s.of++; s.passed += r.pass ? 1 : 0; s.seconds += r.seconds ?? 0; s.costUsd += r.costUsd ?? 0;
}
console.log("\nmodel     kind      passed  mean s  mean $");
for (const s of Object.values(sum)) console.log(`${s.model.padEnd(9)} ${s.kind.padEnd(9)} ${`${s.passed}/${s.of}`.padEnd(7)} ${(s.seconds / s.of).toFixed(1).padStart(6)}  ${(s.costUsd / s.of).toFixed(4)}`);
const out = path.join(here, "results", `looks-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ models, summary: Object.values(sum), rows }, null, 1));
console.log(`\n${out}`);
