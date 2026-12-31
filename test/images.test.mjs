// Offline checks of the images kit's measurements on its bench pictures (no model, no network).
//   node test/images.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { make } from "../images.mjs";
import look from "../scripts/look.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const pics = path.join(here, "..", "bench", "images");
process.env.ASK_KIT_STATE = fs.mkdtempSync(path.join(os.tmpdir(), "ask-kit-images-test-"));
const img = make({ settings: { IMAGES_CWD: pics }, act: false });
const t = [];
const test = (name, fn) => t.push([name, fn]);

test("info gives size, grid and token cost", async () => {
  const r = await img.info("plan-check.jpg");
  assert.equal(r.images[0].width, 1400);
  assert.equal(r.images[0].grid, "7x5");
  assert.ok(r.images[0].tokensIfRead > 1000);
});

test("grid writes an annotated copy no wider than 1568 px plus its rulers", async () => {
  const r = await img.grid("layers.jpg");
  assert.ok(fs.existsSync(r.path));
  assert.equal(r.cols, 7);
  assert.ok(r.shownScale < 1);
});

test("grid enlarges a small image and keeps its rulers and cells in the original's pixels", async () => {
  const small = path.join(process.env.ASK_KIT_STATE, "small.png");
  fs.copyFileSync((await img.crop("plan-check.jpg", { box: "1000,500,100,60" })).path, small);
  const { width, height } = (await img.info(small)).images[0];
  const r = await img.grid(small);
  const copy = (await img.info(r.path)).images[0];
  const up = Math.max(1, Math.min(4, Math.floor(1568 / Math.max(width, height))));
  assert.ok(up > 1);
  assert.equal(r.shownScale, up);
  assert.equal(r.width, width);
  assert.ok(copy.width >= width * up && copy.height >= height * up);
});

test("crop of a cell is the cell, enlarged when small", async () => {
  const r = await img.crop("plan-check.jpg", { cells: "F4" });
  assert.equal(r.cells, "F4");
  assert.equal(r.box.x, 1000);
  assert.ok(r.enlarged >= 2);
});

test("ocr reads the rota word for word, with places", async () => {
  const r = await img.ocr("watch-rota.jpg");
  assert.match(r.text, /Wednesday 23 December: Cpl\. Angua, Lance-Cst\. Dorfl/);
  assert.match(r.text, /Notice 4471/);
  assert.equal(r.lines[0].cells.startsWith("A1"), true);
});

test("ocr finds the figures on the drawing that page layout skips", async () => {
  const r = await img.ocr("drawing.jpg");
  for (const n of ["1200", "1500", "1900", "4700", "FRONT ROOM"]) assert.match(r.text, new RegExp(n));
});

test("grid gives a large image close-ups that cover it, and look takes a script's result as a file", async () => {
  const big = path.join(process.env.ASK_KIT_STATE, "big.png");
  execFileSync(path.join(here, "..", ".venv", "bin", "python"), ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).resize((3064, 1578)).save(sys.argv[2])", path.join(pics, "layers.jpg"), big]);
  const r = await img.grid(big);
  assert.equal(r.closeUps.length, 2);
  assert.equal(r.closeUps[0].box.x, 0);
  assert.ok(r.closeUps[1].box.x < r.closeUps[0].box.width);
  assert.equal(r.closeUps[1].box.x + r.closeUps[1].box.width, 3064);
  assert.ok(r.closeUps.every((c) => c.shownScale > 0.9 && fs.existsSync(c.path)));
  assert.equal((await img.info(r.closeUps)).images.length, 2);
  assert.equal((await img.grid("layers.jpg")).closeUps, undefined);
});

test("crop stretches faint contrast to black and white", async () => {
  const faint = path.join(process.env.ASK_KIT_STATE, "faint.png");
  execFileSync(path.join(here, "..", ".venv", "bin", "python"), ["-c", "import sys; from PIL import Image; im = Image.new('RGB', (200, 100), (120, 125, 120)); im.paste((105, 110, 105), (60, 20, 90, 80)); im.save(sys.argv[1])", faint]);
  const at = async (o) => (await img.colour((await img.crop(faint, { box: "0,0,200,100", ...o })).path, { find: "#000000", tolerance: 5 })).find.groups?.[0]?.pixels ?? 0;
  assert.ok((await at({ contrast: true })) > 10000);
  assert.ok((await at({})) < 5000);
});

test("colour says when a point is outside the image", async () => {
  await assert.rejects(() => img.colour("plan-check.jpg", { at: "5000,5" }), /point 5000,5 is outside the 1400x/);
});

test("colour finds the red wall of the plan check in column F", async () => {
  const r = await img.colour("plan-check.jpg", { find: "#e04040", tolerance: 80 });
  assert.ok(r.find.pixels > 1000);
  assert.equal(r.find.groups[0].cells, "F3:F5");
  assert.ok(Math.abs(r.find.box.x - 1159) < 8 && r.find.box.height > 300);
});

test("colour gives a WCAG contrast ratio", async () => {
  const r = await img.colour(null, { pair: "#8a8580,#f6f1e7" });
  assert.equal(r.contrast.ratio, 3.25);
  assert.equal(r.contrast["AA normal text (4.5)"], false);
});

test("measure names the darkest quarter of the layers picture", async () => {
  const r = await img.measure("layers.jpg", { cols: 2, rows: 2 });
  assert.equal(r.darkest, "B1");
});

test("diff finds the 3 px shift and nothing else", async () => {
  const r = await img.diff("drawing.jpg", "drawing-shifted.jpg");
  assert.equal(r.shift.dx, 3);
  assert.equal(r.shift.dy, 0);
  assert.equal(r.partsShiftedOtherwise.length, 0);
  assert.equal(r.regions.length, 0);
});

test("diff finds the covered label as a changed region", async () => {
  const r = await img.diff("drawing.jpg", "drawing-edited.jpg");
  assert.equal(r.shift.dx, 0);
  assert.ok(r.regions.length >= 1);
  const b = r.regions[0].box;
  assert.ok(b.x < 1000 && b.x + b.width > 1150 && b.y < 870 && b.y + b.height > 880, JSON.stringify(b));
});

test("sheet folds a folder into one labelled image", async () => {
  const r = await img.sheet(pics);
  assert.ok(r.count >= 8);
  assert.ok(fs.existsSync(r.path));
});

test("marks numbers given boxes and names their cells", async () => {
  const r = await img.marks("plan-check.jpg", [{ label: "wall", box: { x: 1155, y: 560, width: 28, height: 336 } }]);
  assert.equal(r.marks[0].n, 1);
  assert.equal(r.marks[0].cells, "F3:F5");
});

// A stand-in for the claude CLI that answers with the prompt it was given.
const echo = path.join(process.env.ASK_KIT_STATE, "claude-echo");
fs.writeFileSync(echo, `#!${process.execPath}\nconsole.log(JSON.stringify({ result: process.argv[3], total_cost_usd: 0 }));\n`, { mode: 0o755 });
const seeing = make({ settings: { IMAGES_CWD: pics, CLAUDE_BIN: echo }, act: false });

test("look runs the kind it is given, and a review is told the grid is not the page", async () => {
  const r = await look({ img: seeing }, { files: ["library-390.png"], kind: "review", question: "What is broken?" });
  assert.equal(r.kind, "review");
  assert.match(r.answer, /You review screenshots/);
  assert.match(r.answer, /annotations added to the copy, not part of the page/);
});

test("look describes by default and refuses a kind it does not have", async () => {
  assert.equal((await look({ img: seeing }, { files: ["library-390.png"], question: "What is it?" })).kind, "describe");
  await assert.rejects(look({ img: seeing }, { files: ["library-390.png"], kind: "audit" }), /kind must be describe, compare, review/);
});

test("save needs act", async () => {
  await assert.rejects(img.save("plan-check.jpg", path.join(os.tmpdir(), "x.jpg")), /not in this ask/);
});

let failed = 0;
for (const [name, fn] of t) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(e.message).split("\n").join("\n      ")}`);
  }
}
fs.rmSync(process.env.ASK_KIT_STATE, { recursive: true, force: true });
console.log(`${t.length - failed}/${t.length} passed`);
process.exit(failed ? 1 : 0);
