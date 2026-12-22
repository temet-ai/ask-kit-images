// Which vision model each kind of look needs: every look question below, on every candidate model, once.
//   node bench/looks.mjs [model[:effort] ...] [--only=id,id]      default: haiku opus:low, every question
//   node bench/looks.mjs --regrade=bench/results/looks-<time>.json    grade saved answers again, no model call
// `none` patterns must not match any line: the clean screen must get no `block` line. Each `flagged`
// pattern must match a line that starts with `block` or `fix`: a fault named only as a note is not found.
// The inputs are made the way the investigator makes them (grid copies, crops) and the answers are graded
// with the same kind of patterns as bench/questions.json. Writes bench/results/looks-<time>.json.
import fs from "node:fs";
import path from "node:path";
import { make } from "../images.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const pics = path.join(here, "images");
const img = make({ settings: { IMAGES_CWD: pics } });
const argv = process.argv.slice(2);
const only = (argv.find((a) => a.startsWith("--only=")) ?? "").slice(7).split(",").filter(Boolean);
const named = argv.filter((a) => !a.startsWith("--"));
const regrade = (argv.find((a) => a.startsWith("--regrade=")) ?? "").slice(10);
const models = (named.length ? named : ["haiku", "opus:low"]).map((m) => { const [model, effort] = m.split(":"); return { model, effort }; });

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
  // Added 22 Dec 2026, after the compare instructions changed: a new page pair and a whole-picture scale.
  { id: "compare-page-edited", kind: "compare", files: async () => ["library-1440.png", "library-changed-1440.png"], q: "",
    expect: ["FAIL[^\\n]*(octeday|reading room|10:00)|(octeday|reading room|10:00)[^\\n]*FAIL", "VERDICT FAIL"] },
  { id: "compare-scaled", kind: "compare", files: async () => ["drawing.jpg", "drawing-scaled.jpg"], q: "",
    expect: ["VERDICT PASS"] },
  // One figure changed: the 1500 dimension reads 1550 (its "0" replaced by the drawing's own "5"; 254 pixels).
  { id: "compare-dim", kind: "compare", files: async () => ["drawing.jpg", "drawing-dim.jpg"], q: "",
    expect: ["FAIL[^\\n]*15[05]0|15[05]0[^\\n]*FAIL", "VERDICT FAIL"] },
  // Geometry, not text: the tick between the 1500 and 1900 spans moved 14 px right (about 60 mm at this scale).
  { id: "compare-tick", kind: "compare", files: async () => ["drawing.jpg", "drawing-tick.jpg"], q: "",
    expect: ["FAIL[^\\n]*(tick|1500|1900|span|dimension)", "VERDICT FAIL"] },
  { id: "review-library", kind: "review", files: async () => ["library-390.png", "library-1440.png"], q: "The library's opening hours page at a phone and a desktop width.",
    expect: ["(table|hours)"], any: ["(block|fix).*(table|hours|edge|cut|overflow|wide)", "(table|hours).*(block|fix)"] },
  // Added 22 Dec 2026: faults Dawid has caught on real pages (the frontend-review rules), each measured on the page first.
  { id: "review-lodgings", kind: "review", files: async () => ["lodgings-390.png", "lodgings-1440.png"], q: "Mrs Cake's lodgings page at a phone and a desktop width.",
    flagged: ["(heading|rooms to let)[^\\n]*(small|hierarch|upside)|small[^\\n]*(heading|title)",
      "(box room|third column|right column|column)[^\\n]*(empty|wasted|unused|blank|hole|short)|(empty|wasted|unused|blank|hole)[^\\n]*(column|space)",
      "pill", "left.?border|border.?left|left (edge|bar|stripe|accent|rule)"] },
  // The button's label is cut at the space before "message" (measured: x 139.8 in a button ending at 140), so the
  // picture shows a whole-looking "Send a clacks" pressed against the right edge; that is the fault a look can see.
  { id: "review-clacks", kind: "review", files: async () => ["clacks-390.png", "clacks-1440.png"], q: "The clacks company's sending rates page at a phone and a desktop width.",
    flagged: ["overlap|on top of|over the (text|description|line)|collid|obscur|struck through",
      "(button|send)[^\\n]*(clip|cut|truncat|crop|cramp|hidden|edge|too narrow|no (right )?padding)",
      "(small|tiny|\\d+ ?px)[^\\n]*(text|print|footnote|type|font|read)|(footnote|small print|fine print|footer note|disclaimer)[^\\n]*(small|tiny|hard to read)"] },
  { id: "review-post-clean", kind: "review", files: async () => ["post-office-390.png", "post-office-1440.png"], q: "The post office counters page at a phone and a desktop width.",
    expect: ["(right|good|fine|clean|correct|clear)"], none: ["^[\\s*`>|\\d.-]*block\\b"] },
];

const SEVERE = /^[\s*`>|\d.-]*(block|fix)\b/i;
function grade(q, a, error) {
  const missing = (q.expect ?? []).filter((re) => !new RegExp(re, "i").test(a));
  if (q.any?.length && !q.any.some((re) => new RegExp(re, "i").test(a))) missing.push(`one of ${q.any.join(" | ")}`);
  const severe = a.split("\n").filter((l) => SEVERE.test(l));
  for (const re of q.flagged ?? []) if (!severe.some((l) => new RegExp(re, "i").test(l))) missing.push(`a block or fix line matching ${re}`);
  for (const re of q.none ?? []) if (new RegExp(re, "im").test(a)) missing.push(`must not match ${re}`);
  return { pass: !error && !missing.length, missing };
}
const line = (row) => console.log(`${row.pass ? "pass" : "FAIL"}  ${row.model.padEnd(9)} ${row.kind.padEnd(8)} ${row.id.padEnd(20)} ${String(row.seconds ?? "-").padStart(5)}s  $${(row.costUsd ?? 0).toFixed(4)}${row.pass ? "" : `  missing: ${row.missing.join(", ") || row.error}`}`);

const rows = [];
if (regrade) {
  for (const old of JSON.parse(fs.readFileSync(regrade, "utf8")).rows) {
    const q = Q.find((x) => x.id === old.id);
    if (!q || (only.length && !only.includes(q.id))) continue;
    const row = { ...old, ...grade(q, old.answer ?? "", old.error) };
    rows.push(row);
    line(row);
  }
} else {
  for (const m of models) {
    for (const q of Q.filter((x) => !only.length || only.includes(x.id))) {
      const files = (await q.files()).map((f) => (path.isAbsolute(f) ? f : path.join(pics, f)));
      let r, error;
      try {
        r = await img.look(files, { question: q.q || undefined, kind: q.kind, model: m.model, effort: m.effort });
      } catch (e) {
        error = String(e.message).slice(0, 300);
      }
      const a = r?.answer ?? "";
      const row = { model: m.model + (m.effort ? `:${m.effort}` : ""), id: q.id, kind: q.kind, ...grade(q, a, error), seconds: r?.seconds, costUsd: r?.costUsd, error, answer: a };
      rows.push(row);
      line(row);
    }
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
const out = regrade ? regrade.replace(/\.json$/, "-regraded.json") : path.join(here, "results", `looks-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ ...(regrade ? { regradedFrom: path.basename(regrade) } : { models }), summary: Object.values(sum), rows }, null, 1));
console.log(`\n${out}`);
