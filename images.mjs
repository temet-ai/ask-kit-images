// The images kit: `img` in the investigator's REPL. Measurements and annotated copies come from
// py/imgtool.py in the kit's own Python environment (.venv, made by build.sh); a look at the pixels
// goes to a vision model through the claude CLI; fresh captures come from the browser, chrome and
// screens kits through `ask-kit run`. Every file the kit writes goes to its scratch folder, except
// `save`, which copies one to a path the caller names and needs act.
import { execFile, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const KIT_DIR = path.dirname(new URL(import.meta.url).pathname);
const PY = process.platform === "win32" ? path.join(KIT_DIR, ".venv", "Scripts", "python.exe") : path.join(KIT_DIR, ".venv", "bin", "python");
const TOOL = path.join(KIT_DIR, "py", "imgtool.py");
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

// The model each kind of look runs on, chosen by bench/looks.mjs (README, "How the models were picked").
// Runs of 21 and 22 Dec 2026: Haiku passed 7/7 describe. On compare it failed a copy moved 3 px on 21 Dec;
// with the instructions that say a whole-picture move is not a feature it passed 7/7 (the 3 old pairs and 4
// new: a page edit, a 92% scale, one figure changed, a tick moved 14 px), as Opus at low effort did.
// On review Haiku passed 3/4, listing an empty column and an upside-down heading only as notes and missing
// the pills and the left border; Opus at low effort passed 4/4.
export const LOOK = {
  describe: { model: "haiku" },
  compare: { model: "haiku" },
  review: { model: "opus", effort: "low" },
};

function notInThisAsk(what) {
  throw new Error(`not in this ask: ${what}, and the caller did not ask for a change (act: true), so nothing was done. Answer what you can, and say that this needs \`ask\` with act: true. Do not look for another way to do it.`);
}

function run(bin, args, { timeoutMs = 120_000, cwd, input } = {}) {
  return new Promise((resolve) => {
    const c = execFile(bin, args, { cwd, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: process.env }, (err, out, errOut) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out: String(out ?? ""), err: String(errOut ?? "") + (err && typeof err.code !== "number" ? String(err.message ?? err) : "") });
    });
    if (input != null) c.stdin.end(input);
  });
}

// ask-kit itself: the host this module runs in, else the one on PATH.
function askKitCommand() {
  const here = process.argv[1] ? path.resolve(path.dirname(process.argv[1]), "..", "bin", "ask-kit.mjs") : "";
  if (here && fs.existsSync(here)) return [process.execPath, [here]];
  return ["ask-kit", []];
}

function findChromium(explicit) {
  if (explicit && fs.existsSync(explicit)) return explicit;
  const root = path.join(os.homedir(), ".cache", "ms-playwright");
  const newest = (prefix, rels) => {
    try {
      const dirs = fs.readdirSync(root).filter((d) => d.startsWith(prefix + "-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
      for (const d of dirs) for (const r of rels) if (fs.existsSync(path.join(root, d, r))) return path.join(root, d, r);
    } catch { /* no Playwright browsers */ }
    return undefined;
  };
  const found = newest("chromium_headless_shell", ["chrome-headless-shell-linux64/chrome-headless-shell", "chrome-headless-shell-mac-arm64/chrome-headless-shell", "chrome-headless-shell-mac-x64/chrome-headless-shell"]) || newest("chromium", ["chrome-linux64/chrome", "chrome-linux/chrome"]);
  if (found) return found;
  for (const p of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]) if (fs.existsSync(p)) return p;
  throw new Error("no Chromium found for page marks: none under ~/.cache/ms-playwright, /usr/bin/chromium or Google Chrome");
}

function loadPlaywright(dir) {
  if (!dir) throw new Error("page marks need a Node playwright package: install one (mise use -g npm:playwright) or set PLAYWRIGHT_MODULE. Marks on an image you already have work without it: scripts.run(\"marks\", { file, items })");
  const real = fs.realpathSync(dir);
  const req = createRequire(path.join(real, "package.json"));
  const pkg = JSON.parse(fs.readFileSync(path.join(real, "package.json"), "utf8"));
  let mod;
  if (pkg.name === "playwright") {
    try { mod = req("playwright-core"); } catch { mod = req(real); }
  } else mod = req(real);
  return mod.chromium;
}

function checkUrl(url) {
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(String(url)) ? String(url) : `http://${url}`); } catch { throw new Error(`not a URL: ${url}`); }
  if (!/^https?:$/.test(u.protocol)) throw new Error(`only http and https pages are opened, not ${u.protocol}`);
  if (u.username || u.password) throw new Error("URLs with a user name or password are refused");
  if (/^(169\.254\.|\[?fe80:|metadata\.google\.internal$)/i.test(u.hostname)) throw new Error("link-local and metadata addresses are refused");
  return u.href;
}

export function make({ settings = {}, push, cwd, act } = {}) {
  const canAct = !!act;
  // The REPL runs in the investigator's own folder; IMAGES_CWD (detect: pwd) is the caller's.
  const base = settings.IMAGES_CWD || cwd || process.cwd();
  const stateRoot = process.env.ASK_KIT_STATE || (process.platform === "win32" ? path.join(process.env.LOCALAPPDATA || os.homedir(), "ask-kit", "state") : path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state"), "ask-kit"));
  const scratchRoot = path.join(stateRoot, "images");
  const today = new Date().toISOString().slice(0, 10);
  const scratch = path.join(scratchRoot, today);
  fs.mkdirSync(scratch, { recursive: true });
  // Copies older than two weeks are removed: the folder holds the kit's own annotated copies only.
  try {
    for (const d of fs.readdirSync(scratchRoot)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Date.now() - Date.parse(d) > 14 * 864e5) fs.rmSync(path.join(scratchRoot, d), { recursive: true, force: true });
  } catch { /* nothing to clear */ }

  const resolve = (f) => {
    if (f && typeof f === "object") f = f.path ?? f.file;   // what grid, crop, marks or sheet returned
    if (typeof f !== "string" || !f.trim()) throw new Error("give an image file path");
    const s = f.trim();
    const full = s.startsWith("~/") ? path.join(os.homedir(), s.slice(2)) : path.resolve(base, s);
    if (!fs.existsSync(full)) throw new Error(`no file at ${full}`);
    return full;
  };
  const list = (files) => (Array.isArray(files) ? files : files == null ? [] : [files]).flat().filter(Boolean);

  async function tool(cmd, params, timeoutMs = 120_000) {
    if (!fs.existsSync(PY)) throw new Error(`the kit's Python environment is missing: run ${path.join(KIT_DIR, "build.sh")} once (it makes .venv with numpy and Pillow)`);
    const t0 = Date.now();
    const r = await run(PY, [TOOL, cmd, JSON.stringify({ ...params, scratch })], { timeoutMs, cwd: base });
    let j = null;
    try { j = JSON.parse(r.out.trim().split("\n").pop() || "null"); } catch { /* not JSON */ }
    if (!j && r.code !== 0) {
      try { j = JSON.parse(r.err.trim().split("\n").pop()); } catch { /* a traceback */ }
    }
    if (!j || j.error) throw new Error(`${cmd}: ${j?.error || (r.err || r.out).trim().split("\n").slice(-3).join(" ").slice(0, 400)}`);
    push?.({ kind: "img", detail: cmd, ms: Date.now() - t0 });
    return j;
  }

  async function askKitRun(kit, script, params, timeoutMs = 180_000) {
    const [bin, pre] = askKitCommand();
    const words = Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`);
    const r = await run(bin, [...pre, "run", kit, script, ...words], { timeoutMs });
    let j = null;
    try { j = JSON.parse(r.out); } catch { /* not JSON */ }
    if (r.code !== 0 || !j) throw new Error(`ask-kit run ${kit} ${script} failed: ${(r.err || r.out).trim().slice(0, 400)}`);
    return j;
  }

  // ---- a vision model looks at files, through the claude CLI with only the Read tool
  const PROMPTS = {
    describe: [
      "You answer one question about the image files named below. Read every file with the Read tool before answering.",
      "Some files are annotated copies: a yellow grid with cells named by column letter and row number (B3 is the second column, third row), rulers along the top and left edge in pixels of the original image, and numbered boxes (marks). Say where things are by cell or mark number and by the ruler's pixels.",
      "Answer only what the question asks, from what you see. Say plainly when something is too small, cut off or not in the picture, and do not guess.",
    ],
    compare: [
      "You judge whether a candidate picture matches a reference picture. The first file is the reference (a drawing, a photo, a frame of video or a design); the second is the candidate (a render, a screenshot or a new version). Read both with the Read tool.",
      "First check the reference is real: a drawing sheet, a photo, a frame of video, or a design the question names as the reference. If the reference looks like a render of a 3D model, say REFUSED: the reference is a render, and stop: passing a render against a render shows only that the model agrees with itself.",
      "A shift, scale or crop of the whole picture is not a feature: if one picture is moved or scaled as a whole, say so in one line before the features and judge each feature against its neighbours.",
      "Read both pictures whole, then list the features both show: walls, corners, openings, steps, labels, figures, objects, text, colours where colour carries meaning. For each feature compare presence, count, position against its neighbours, proportion, shape and which way round.",
      "Report one line per feature: `PASS  <feature>: <why>` or `FAIL  <feature>: <what differs>`, and `CANNOT JUDGE  <feature>: <why>` when it is hidden, cut off or too small. Never pass a feature because it is probably fine.",
      "End with `VERDICT PASS` when every judged feature passes, otherwise `VERDICT FAIL` and the number of failing features.",
    ],
    review: [
      "You review screenshots of a page or an app screen, usually at a phone width (about 390 px) and a desktop width (about 1440 px). Read every file with the Read tool, top to bottom.",
      "A yellow grid with cell names (B3), rulers along the top and left edge and numbered boxes are annotations added to the copy, not part of the page: use them to say where things are, and never report them, or text they cross, as a fault.",
      "Look for: anything wider than the screen or cut off at an edge; text clipped, overlapping or too small to read on a phone; tap targets that look smaller than a finger; low contrast; empty columns, boxes half full and wasted space; a heading smaller than the text under it; headings at one level that look different; pills and left-border highlights; images missing, tiny or cropped through their text; anything that looks unfinished or broken.",
      "Report one line per finding, worst first: `block` (a person would call it broken), `fix` (clearly wrong) or `note`, then where (the file, the cell or mark, the pixels from the rulers) and what is wrong. Then one line saying what looks right. No preamble.",
    ],
  };

  async function look(files, o = {}) {
    const fl = list(files).map(resolve);
    if (!fl.length) throw new Error("look needs files: the images, usually an annotated copy from grid, marks or crop");
    for (const f of fl) if (!IMAGE.test(f)) throw new Error(`${f} is not a PNG, JPEG, WebP or GIF file`);
    if (fl.length > 8) throw new Error(`look takes at most 8 files at once (${fl.length} given): fold them into one with scripts.run("sheet", { files })`);
    const kind = o.kind ?? "describe";
    if (!Object.hasOwn(PROMPTS, kind)) throw new Error(`look's kind must be ${Object.keys(PROMPTS).join(", ")}, not ${kind}`);
    const model = o.model || LOOK[kind].model;
    const effort = o.effort || LOOK[kind].effort;
    if (!/^(haiku|sonnet|opus|fable|claude-[a-z0-9.-]+)$/.test(model)) throw new Error(`look's model must be haiku, sonnet, opus, fable or a claude-... id, not ${model}`);
    const claude = settings.CLAUDE_BIN || "claude";
    const named = kind === "compare" ? [`Reference: ${fl[0]}`, `Candidate: ${fl[1] ?? "(none given)"}`] : fl.map((f, i) => `File ${i + 1}: ${f}`);
    let extra = "";
    if (kind === "review" && settings.TASTE_FILE) {
      const tf = settings.TASTE_FILE.replace(/^~\//, os.homedir() + "/");
      if (fs.existsSync(tf)) extra = `\nThe owner's recorded verdicts on visual work are in ${tf} (its visual sections): read them and name any the screenshots run into.`;
    }
    const prompt = [...PROMPTS[kind], "", ...named, "", `Question: ${o.question || (kind === "review" ? "Review these screens." : kind === "compare" ? "Does the candidate match the reference?" : "What does this image show?")}`].join("\n") + extra;
    const dirs = [...new Set(fl.map((f) => path.dirname(f)).concat(extra ? [path.dirname(settings.TASTE_FILE.replace(/^~\//, os.homedir() + "/"))] : []))];
    const args = ["-p", prompt, "--model", model, ...(effort ? ["--effort", effort] : []), "--tools", "Read", "--allowedTools", "Read",
      "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--disable-slash-commands", "--no-session-persistence", "--setting-sources", "",
      "--system-prompt", "You look at image files and answer questions about what they show, precisely and briefly. Every image you need is named in the request.",
      "--output-format", "json", ...dirs.flatMap((d) => ["--add-dir", d])];
    const t0 = Date.now();
    const r = await new Promise((res) => {
      const c = spawn(claude, args, { cwd: os.tmpdir(), stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: "ask-kit-images" } });
      let out = "", err = "";
      const timer = setTimeout(() => c.kill("SIGKILL"), 240_000);
      c.stdout.on("data", (d) => (out += d));
      c.stderr.on("data", (d) => (err += d));
      c.on("error", (e) => { clearTimeout(timer); res({ code: 127, out, err: String(e.message) }); });
      c.on("close", (code) => { clearTimeout(timer); res({ code, out, err }); });
    });
    let j = null;
    try { j = JSON.parse(r.out); } catch { /* not JSON */ }
    if (r.code !== 0 || !j || j.is_error) throw new Error(`the look (claude -p --model ${model}) failed: ${(j?.result || r.err || r.out).trim().slice(0, 300)}`);
    const seconds = Math.round((Date.now() - t0) / 100) / 10;
    push?.({ kind: "look", detail: `${kind} ${model}`, ms: Date.now() - t0, costUsd: j.total_cost_usd ?? 0 });
    return { answer: j.result, kind, model: model + (effort ? ` (${effort} effort)` : ""), files: fl, seconds, costUsd: j.total_cost_usd ?? null };
  }

  // ---- numbered marks over a page's elements, from one page load
  async function pageMarks(url, o = {}) {
    const href = checkUrl(url);
    const width = Math.max(200, Math.min(Number(o.width) || 1440, 4000));
    const mobile = width <= 500;
    const height = Math.max(200, Math.min(Number(o.height) || (mobile ? 844 : 900), 4000));
    const chromium = loadPlaywright(settings.PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ executablePath: findChromium(settings.BROWSER_EXECUTABLE), headless: true, args: ["--no-first-run", "--disable-background-networking", "--disable-sync"] });
    const shot = path.join(scratch, `page-${new URL(href).host.replace(/[^a-z0-9.-]+/gi, "_")}-${width}-${Date.now().toString(36)}.png`);
    let found;
    let status = null;
    try {
      const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, serviceWorkers: "block", acceptDownloads: false, reducedMotion: "reduce" });
      // Read only: a request other than GET or HEAD is never sent.
      await ctx.route("**/*", (route) => (/^(GET|HEAD)$/.test(route.request().method()) ? route.continue() : route.abort()));
      const page = await ctx.newPage();
      const resp = await page.goto(href, { waitUntil: "load", timeout: 30_000 }).catch((e) => ({ error: e }));
      if (resp?.error) throw new Error(`the page did not load: ${String(resp.error.message).split("\n")[0]}`);
      status = resp?.status?.() ?? null;
      await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
      found = await page.evaluate(({ full }) => {
        // vw grows to the content's width under phone emulation; the client width is the screen's
        const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox],[role=slider],[contenteditable=""],[contenteditable=true],h1,h2,h3,h4,img,[role=img],svg[aria-label],video,canvas,iframe';
        const text = (el) => (el?.innerText ?? el?.textContent ?? "").replace(/\s+/g, " ").trim();
        const roleOf = (el) => {
          const r = el.getAttribute("role");
          if (r) return r;
          const t = el.tagName.toLowerCase();
          if (t === "a") return "link";
          if (t === "button" || t === "summary") return "button";
          if (/^h[1-6]$/.test(t)) return `heading ${t[1]}`;
          if (t === "select") return "combobox";
          if (t === "textarea") return "textbox";
          if (t === "img" || t === "svg") return "img";
          if (t === "input") {
            const ty = (el.getAttribute("type") || "text").toLowerCase();
            return { checkbox: "checkbox", radio: "radio", range: "slider", submit: "button", button: "button", reset: "button", image: "button" }[ty] || "textbox";
          }
          return t;
        };
        const nameOf = (el) => {
          const a = el.getAttribute("aria-label");
          if (a) return a;
          const lb = el.getAttribute("aria-labelledby");
          if (lb) return lb.split(/\s+/).map((id) => text(document.getElementById(id))).join(" ");
          if (el.tagName === "IMG") return el.getAttribute("alt") ?? "(no alt)";
          if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return text(l); }
          const wrap = el.closest("label");
          if (wrap && wrap !== el) return text(wrap);
          return el.getAttribute("title") || el.getAttribute("placeholder") || text(el) || el.value || "";
        };
        const out = [];
        for (const el of document.querySelectorAll(SEL)) {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          if (r.width < 4 || r.height < 4 || s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) continue;
          const y = r.y + (full ? scrollY : 0);
          if (!full && (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw)) continue;
          if (out.some((o) => o.el.contains(el) && /link|button/.test(o.role) && !/^(IMG|svg)$/i.test(el.tagName))) continue;   // a link's own text spans
          out.push({ el, role: roleOf(el), name: nameOf(el).slice(0, 80), box: { x: Math.round(r.x), y: Math.round(y), width: Math.round(r.width), height: Math.round(r.height) } });
        }
        // Elements that run past the right edge of the screen, outermost only, so an overflow has a number too.
        for (const el of document.body.querySelectorAll("*")) {
          const r = el.getBoundingClientRect();
          if (r.right <= vw + 1 || r.width < 4 || r.height < 4) continue;
          const pr = el.parentElement?.getBoundingClientRect();
          if (pr && pr.right > vw + 1 && el.parentElement !== document.body) continue;
          if (!full && (r.bottom <= 0 || r.top >= vh)) continue;
          if (out.some((o) => o.el === el)) continue;
          const tag = el.tagName.toLowerCase() + (el.id ? "#" + el.id : el.classList.length ? "." + [...el.classList].slice(0, 2).join(".") : "");
          out.push({ el, role: "past the right edge", name: `${tag}, ${Math.round(r.right - vw)} px past`, box: { x: Math.round(r.x), y: Math.round(r.y + (full ? scrollY : 0)), width: Math.round(r.width), height: Math.round(r.height) } });
          if (out.filter((o) => o.role === "past the right edge").length >= 8) break;
        }
        out.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
        return { items: out.map(({ role, name, box }) => ({ role, name, box })), scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight };
      }, { full: !!o.fullPage });
      await page.screenshot({ path: shot, fullPage: !!o.fullPage });
    } finally {
      await browser.close().catch(() => {});
    }
    const max = Math.max(1, Math.min(Number(o.max) || 60, 150));
    const items = found.items.slice(0, max);
    const m = await tool("marks", { file: shot, items });
    return { url: href, status, width, height, fullPage: !!o.fullPage, screenshot: shot, path: m.path, marks: m.marks, more: Math.max(0, found.items.length - max), scrollWidth: found.scrollWidth, overflowX: found.scrollWidth > width, note: "numbered boxes over the page's links, buttons, fields, headings and images in one load; name an element by its number" };
  }

  // ---- numbered marks over the windows on a Hyprland monitor
  async function windowMarks(o = {}) {
    const mons = JSON.parse((await run("hyprctl", ["-j", "monitors"])).out || "[]");
    if (!mons.length) throw new Error("hyprctl gave no monitors: window marks need Hyprland");
    const mon = o.monitor ? mons.find((m) => m.name === o.monitor || String(m.id) === String(o.monitor)) : mons.find((m) => m.focused) || mons[0];
    if (!mon) throw new Error(`no monitor ${o.monitor}; there are ${mons.map((m) => m.name).join(", ")}`);
    const clients = JSON.parse((await run("hyprctl", ["-j", "clients"])).out || "[]");
    const ws = mon.activeWorkspace?.id;
    const shot = path.join(scratch, `desktop-${mon.name}-${Date.now().toString(36)}.png`);
    const g = await run("grim", ["-o", mon.name, shot], { timeoutMs: 20_000 });
    if (g.code !== 0 || !fs.existsSync(shot)) throw new Error(`grim -o ${mon.name}: ${g.err.trim().slice(0, 200)}`);
    const scale = Number(mon.scale) || 1;
    const items = clients.filter((c) => c.mapped !== false && !c.hidden && c.workspace?.id === ws).sort((a, b) => (a.at[1] - b.at[1]) || (a.at[0] - b.at[0])).map((c) => ({
      class: c.class, title: String(c.title ?? "").slice(0, 70), address: c.address, floating: !!c.floating, focused: c.focusHistoryID === 0,
      box: { x: Math.round((c.at[0] - mon.x) * scale), y: Math.round((c.at[1] - mon.y) * scale), width: Math.round(c.size[0] * scale), height: Math.round(c.size[1] * scale) },
    }));
    const m = await tool("marks", { file: shot, items });
    return { monitor: mon.name, workspace: ws, scale, screenshot: shot, path: m.path, marks: m.marks, note: "numbered boxes over the windows of the monitor's workspace; boxes are in the screenshot's pixels (Hyprland's layout times the monitor scale)" };
  }

  // ---- fresh captures, from the kits that make them
  async function capture(o = {}) {
    if (o.url && o.signedIn) {
      const r = await askKitRun("chrome", "page", { url: o.url, shot: true, ...(o.browser ? { browser: o.browser } : {}) });
      return { from: "chrome kit (the person's own signed-in Chrome)", url: o.url, files: [r.screenshot].filter(Boolean), title: r.title, signInPage: r.signInPage };
    }
    if (o.url) {
      const widths = o.widths ?? [390, 1440];
      const r = await askKitRun("browser", "shot", { url: o.url, widths: Array.isArray(widths) ? widths.join(",") : String(widths), fullPage: o.fullPage ? true : undefined, dir: scratch });
      return { from: "browser kit (fresh headless Chromium, no logins)", url: r.url, files: r.shots.map((s) => s.path), shots: r.shots };
    }
    if (o.window || o.region || o.layer) {
      const r = await askKitRun("screens", "shot", { window: o.window, region: o.region, layer: o.layer });
      return { from: "screens kit (a frame of the window as it is)", files: [r.file], of: r.of, checks: r.checks };
    }
    if (o.monitor || o.desktop) {
      const r = await windowMarks({ monitor: o.monitor });
      return { from: "grim and hyprctl", files: [r.screenshot], marked: r.path, marks: r.marks };
    }
    throw new Error("capture needs a url (with signedIn: true for the person's own Chrome), a window, region or layer, or monitor");
  }

  // ---- where recent captures are
  // macOS saves screenshots where `defaults` says (Dawid's Mac: ~/Documents/screenshots), else on the Desktop.
  function macScreenshots(home) {
    try {
      const at = execFileSync("defaults", ["read", "com.apple.screencapture", "location"], { encoding: "utf8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).trim();
      if (at) return at.replace(/^~(?=\/|$)/, home);
    } catch { /* not set */ }
    return path.join(home, "Desktop");
  }
  function recent(o = {}) {
    const minutes = Math.max(1, Math.min(Number(o.minutes) || 180, 60 * 24 * 14));
    const since = Date.now() - minutes * 60_000;
    const uid = typeof process.getuid === "function" ? process.getuid() : 0;
    const home = os.homedir();
    const folders = [
      ["browser kit", path.join(stateRoot, "browser-shots")],
      ["chrome kit", path.join(stateRoot, "chrome-shots")],
      ["this kit", scratch],
      ["screens kit", path.join(home, "Pictures", "screens", today)],
      ["desk helper", `/run/user/${uid}/desk`],
      ["screenshots", path.join(home, "Pictures", "Screenshots")],
      ...(process.platform === "darwin" ? [["macOS screenshots", macScreenshots(home)]] : []),
      ["pictures", path.join(home, "Pictures")],
      ...(o.folder ? [["given", resolve(o.folder)]] : []),
    ];
    const out = [];
    for (const [from, dir] of folders) {
      let names = [];
      try { names = fs.readdirSync(dir); } catch { continue; }
      for (const n of names) {
        if (!IMAGE.test(n)) continue;
        const f = path.join(dir, n);
        try {
          const s = fs.statSync(f);
          if (s.isFile() && s.mtimeMs >= since) out.push({ file: f, from, bytes: s.size, modified: new Date(s.mtimeMs).toISOString() });
        } catch { /* gone */ }
      }
    }
    out.sort((a, b) => b.modified.localeCompare(a.modified));
    return { minutes, images: out.slice(0, Math.max(1, Math.min(Number(o.max) || 20, 100))), count: out.length, looked: folders.map(([from, dir]) => `${from}: ${dir}`) };
  }

  return {
    kit: async () => ({ kitDir: KIT_DIR, scratch, callerFolder: base, python: fs.existsSync(PY) ? PY : null, claude: settings.CLAUDE_BIN || "claude", playwright: settings.PLAYWRIGHT_MODULE || null, looks: LOOK, act: canAct }),
    info: async (files) => tool("info", { files: list(files).map(resolve) }),
    grid: async (file, o = {}) => tool("grid", { ...o, file: resolve(file) }),
    crop: async (file, o = {}) => tool("crop", { ...o, file: resolve(file) }),
    marks: async (file, items, o = {}) => tool("marks", { ...o, file: resolve(file), items }),
    ocr: async (file, o = {}) => tool("ocr", { ...o, file: resolve(file) }, 240_000),
    colour: async (file, o = {}) => tool("colour", { ...o, ...(file ? { file: resolve(file) } : {}) }),
    measure: async (file, o = {}) => tool("measure", { ...o, file: resolve(file) }),
    diff: async (a, b, o = {}) => tool("diff", { ...o, a: resolve(a), b: resolve(b) }, 240_000),
    sheet: async (files, o = {}) => tool("sheet", { ...o, files: list(files).map(resolve) }),
    look,
    pageMarks,
    windowMarks,
    capture,
    recent,
    /** Copies a file the kit made to a path the caller names. Writes outside the kit's folder, so it needs act. */
    async save(from, to) {
      if (!canAct) notInThisAsk(`writing ${to}`);
      const src = resolve(from);
      const dest = path.resolve(base, String(to).replace(/^~\//, os.homedir() + "/"));
      if (fs.existsSync(dest)) throw new Error(`${dest} exists: name a new file`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      return { saved: dest, bytes: fs.statSync(dest).size };
    },
  };
}
