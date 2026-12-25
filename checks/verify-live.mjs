// MIDI Visualizer Online — real-use verification on the deployed site.
// Reads SHIPSITE_URL and SHIPSITE_BROWSER. Exits 0 only when everything passed.
import { chromium, webkit } from "playwright";
import { existsSync, mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/$/, "");
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
const LOCAL = /\/\/(localhost|127\.0\.0\.1)/.test(BASE);
const IS_WEBKIT = BROWSER === "webkit";

const OUT = { controls: [], downloads: [], overflow: [], consoleErrors: [], failedRequests: [] };
let failed = false;
const ok = (name, cond, detail = "") => {
  OUT.controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 180) });
  if (!cond) failed = true;
};

const ROUTES = ["/", "/pricing/", "/midi-file-viewer/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];
const ORIGIN = (() => { try { return new URL(BASE).origin; } catch { return ""; } })();
const sameOrigin = (u) => { try { return new URL(u).origin === ORIGIN; } catch { return false; } };
const NOISE = /\[Report Only\]|report-only mode/i;

function watch(page, tag) {
  page.on("console", (m) => {
    if (m.type() !== "error" || NOISE.test(m.text())) return;
    // A static localhost copy has no Worker, so /api calls 404/501 there; the deployed run counts them.
    if (LOCAL && (m.location()?.url || "").includes("/api/")) return;
    OUT.consoleErrors.push(`${tag}: ${m.text().slice(0, 200)}`);
  });
  page.on("pageerror", (e) => OUT.consoleErrors.push(`${tag}: pageerror ${String(e).slice(0, 200)}`));
  page.on("requestfailed", (r) => {
    if (LOCAL && r.url().includes("/api/")) return; // static localhost copy has no Worker
    if (sameOrigin(r.url())) OUT.failedRequests.push(`${tag}: ${r.url()} ${r.failure()?.errorText || ""}`.slice(0, 200));
  });
  page.on("response", (r) => {
    if (LOCAL && r.url().includes("/api/")) return;
    if (sameOrigin(r.url()) && r.status() >= 400) OUT.failedRequests.push(`${tag}: HTTP ${r.status()} ${r.url()}`.slice(0, 200));
  });
}

function fixtureMidi() {
  for (const p of ["public/demo/entertainer.mid", "dist/demo/entertainer.mid", "public/entertainer.mid"]) {
    const abs = resolve(process.cwd(), p);
    if (existsSync(abs)) return abs;
  }
  return null;
}

async function overflowCheck(page, tag, width) {
  for (const r of ROUTES) {
    await page.goto(BASE + r, { waitUntil: "load" });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      h1: document.querySelector("h1")?.textContent?.trim() || "",
    }));
    ok(`overflow ${tag} ${r}`, m.sw <= m.vw + 1, `scrollWidth ${m.sw} vs ${m.vw}`);
    ok(`h1 ${tag} ${r}`, m.h1.length > 0, m.h1.slice(0, 60));
    OUT.overflow.push(`${tag} ${r}: ${m.sw}/${m.vw}${m.sw <= m.vw + 1 ? "" : " OVERFLOW"}`);
  }
}

const timeText = (page) => page.locator(".mv-time output").first().textContent().then((t) => (t || "").trim());
async function waitForAdvance(page, ms = 2200) {
  const t1 = await timeText(page);
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await page.waitForTimeout(250);
    const t = await timeText(page);
    if (t && t !== t1) return true;
  }
  return false;
}
async function waitForStable(page, ms = 1600) {
  const a = await timeText(page);
  await page.waitForTimeout(ms);
  const b = await timeText(page);
  return a === b;
}

async function loadDemo(page) {
  await page.locator("[data-shipsite-example]").click();
  await page.locator("canvas[data-canvas]").waitFor({ state: "visible", timeout: 15000 });
}

async function drivePlayback(page, tag, { withSeek = true } = {}) {
  const btn = page.locator("[data-play]");
  const before = (await btn.textContent())?.trim();
  ok(`${tag} play-ready`, (await btn.getAttribute("aria-disabled")) !== "true", `label "${before}"`);
  await btn.click();
  await page.waitForTimeout(400);
  const during = (await btn.textContent())?.trim();
  ok(`${tag} play-toggles-label`, during && during !== before, `"${before}" -> "${during}"`);
  ok(`${tag} time-advances`, await waitForAdvance(page), "seek output moved while playing");
  if (withSeek) {
    const seek = page.locator("[data-seek]");
    await seek.focus();
    const v1 = await seek.inputValue();
    for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight"); // forward steps: the slider's 0 is the song start
    const v2 = await seek.inputValue();
    const t = await timeText(page);
    ok(`${tag} seek-moves`, Number(v2) > Number(v1) && t && t !== "0:00", `seek knob ${v1} -> ${v2}, time now ${t}`);
  }
  const speed = page.locator("#mv-speed");
  await speed.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  ok(`${tag} speed-control`, ((await page.locator("#mv-speed + output").textContent()) || "").includes("1.25"), "speed output shows 1.25x");
  const vol = page.locator("#mv-volume");
  await vol.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  ok(`${tag} volume-control`, ((await page.locator("#mv-volume + output").textContent()) || "").includes("60"), "volume output shows 60");
  await page.locator("#mv-loop").selectOption("on");
  ok(`${tag} loop-control`, (await page.locator("#mv-loop").inputValue()) === "on", "loop set to on");
  // pause -> frozen, label back; then one more play/pause cycle
  await btn.click();
  await page.waitForTimeout(300);
  const after = (await btn.textContent())?.trim();
  ok(`${tag} pause-restores-label`, after === before, `"${during}" -> "${after}"`);
  ok(`${tag} pause-freezes`, await waitForStable(page), "time stopped after pause");
  await btn.click();
  ok(`${tag} replays`, await waitForAdvance(page, 1500), "plays again");
  await btn.click();
  await page.waitForTimeout(300);
}

async function driveTracks(page, tag) {
  const track = page.locator(".mv-track").first();
  const mute = track.locator(".mv-track-btn").first();
  const solo = track.locator(".mv-track-btn").nth(1);
  const count = await page.locator(".mv-track").count();
  ok(`${tag} track-list`, count >= 1, `${count} track chips`);
  await mute.click();
  ok(`${tag} mute-on`, (await mute.getAttribute("aria-pressed")) === "true", "mute pressed");
  await solo.click();
  ok(`${tag} solo-on`, (await solo.getAttribute("aria-pressed")) === "true", "solo pressed");
  await solo.click();
  await mute.click();
  ok(`${tag} mute-off`, (await mute.getAttribute("aria-pressed")) === "false", "mute released");
}

async function exportFlow(page, tag) {
  const rec = page.locator(".mv-record");
  if ((await rec.count()) === 0) {
    const msg = await page.locator(".mv-export-msg").first().textContent().catch(() => "");
    ok(`${tag} export-honest-unsupported`, (msg || "").length > 3, `MediaRecorder unsupported in this browser; message: ${(msg || "").slice(0, 80)}`);
    return;
  }
  await page.locator("#mv-res").selectOption("1280");
  await page.locator("#mv-rlen").selectOption("15");
  await rec.click();
  await page.waitForTimeout(600);
  ok(`${tag} record-busy-state`, (await rec.getAttribute("aria-busy")) === "true", "record button shows waiting state");
  const link = page.locator("a.mv-export-link[download]");
  await link.waitFor({ state: "visible", timeout: 90000 });
  const status = (await page.locator("[data-export-kind]").first().getAttribute("data-export-kind")) || "";
  ok(`${tag} export-status`, status !== "error", `export message kind: ${status}`);
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    link.click(), // the visitor's click on the finished recording is what starts the download
  ]);
  const path = await dl.path();
  const bytes = readFileSync(path);
  const ebml = bytes.length > 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  ok(`${tag} webm-download`, ebml && bytes.length > 20000, `${bytes.length} bytes, EBML header ${ebml ? "ok" : "missing"}`);
  OUT.downloads.push({ name: `webm ${tag}`, ok: ebml && bytes.length > 20000, type: "video/webm (EBML)", bytes: bytes.length });
  if (!ebml) failed = true;
}

async function firstScreenFit(page, tag) {
  await page.evaluate(() => window.scrollTo(0, 0)); // measure from the top: earlier keyboard steps may have scrolled
  await page.waitForTimeout(200);
  const sel = ["canvas[data-canvas]", "[data-play]", ".mv-tweaks", ".mv-export", ".mv-filebar"];
  const rows = await page.evaluate((sels) => {
    return sels.map((s) => {
      const el = document.querySelector(s);
      if (!el) return { s, bottom: -1 };
      return { s, bottom: Math.round(el.getBoundingClientRect().bottom) };
    });
  }, sel);
  const vh = await page.evaluate(() => window.innerHeight);
  for (const r of rows) {
    if (r.bottom === -1) continue; // viewer variant has no export block
    ok(`${tag} first-screen ${r.s}`, r.bottom <= vh, `bottom ${r.bottom} vs ${vh}`);
  }
}

async function runDesktop(page) {
  await overflowCheck(page, "1440", 1440);

  // --- Home tool: real file upload, full control pass ---
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.locator(".mv-frame").waitFor();
  const playBtn = page.locator("[data-play]");
  ok("home not-ready-hint", (await playBtn.getAttribute("aria-disabled")) === "true", `idle label "${(await playBtn.textContent())?.trim()}"`);
  let answered = false;
  const midi = fixtureMidi();
  try {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 4000 }),
      playBtn.dispatchEvent("click"), // aria-disabled fails click actionability; a visitor's press still lands
    ]);
    answered = !!chooser;
    if (chooser && midi) await chooser.setFiles(midi); // the not-ready press is the way in: pick the song right there
  } catch { answered = false; }
  ok("home not-ready-answers", answered, "press on the not-ready button opens the file picker");

  const fx = fixtureMidi();
  ok("fixture-midi", !!fx, fx || "no midi fixture found");
  if (fx) {
    // the dropzone's Choose-file button only acts on the empty state: reload first
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.locator(".mv-frame").waitFor();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator(".mv-drop .mv-btn").click(),
    ]);
    await chooser.setFiles(fx);
    await page.locator("canvas[data-canvas]").waitFor({ state: "visible", timeout: 15000 });
    ok("home meta-shown", ((await page.locator(".mv-meta").textContent()) || "").length > 5, "tempo/key/length/track facts visible");
    await drivePlayback(page, "home");
    await driveTracks(page, "home");
    ok("home demo-available", (await page.locator("[data-shipsite-example]").count()) === 1, "load-demo control present");
    await firstScreenFit(page, "home");
    await exportFlow(page, "home");
    // invalid file -> visible error, then recovery with the same file
    mkdirSync(".cache/fixtures", { recursive: true });
    writeFileSync(".cache/fixtures/not-a-mid.mid", "definitely not a MIDI file");
    await page.setInputFiles('[data-tool-input="file"]', ".cache/fixtures/not-a-mid.mid");
    await page.locator(".mv-err").waitFor({ state: "visible", timeout: 8000 });
    ok("home bad-file-error", true, "invalid upload shows an error, file kept");
    await page.setInputFiles('[data-tool-input="file"]', fx);
    await page.locator("canvas[data-canvas]").waitFor({ state: "visible", timeout: 15000 });
    ok("home recovers-after-error", true, "valid file plays after a bad one");
  }

  // --- Viewer page: demo, controls, no export block ---
  await page.goto(BASE + "/midi-file-viewer/", { waitUntil: "load" });
  await page.locator(".mv-frame").waitFor();
  ok("viewer no-export-block", (await page.locator(".mv-export").count()) === 0, "viewer variant hides export");
  await loadDemo(page);
  ok("viewer meta-shown", ((await page.locator(".mv-meta").textContent()) || "").length > 5, "facts visible");
  await drivePlayback(page, "viewer");
  await driveTracks(page, "viewer");

  // --- Contact form ---
  await page.goto(BASE + "/contact/", { waitUntil: "load" });
  const email = page.locator('input[name="email"]');
  const name = page.locator('input[name="name"]');
  const message = page.locator('textarea[name="message"]');
  ok("contact-fields", (await email.count()) && (await message.count()) === 1, "email + message present");
  if (LOCAL) {
    ok("contact-submit-skipped", true, "static localhost copy: POST needs the Worker origin, checked by verify_live on the deploy");
  } else {
    await email.fill("qa-verify@example.com");
    if (await name.count()) await name.fill("QA Verify");
    await message.fill("Automated real-use check: please ignore. Testing the contact form end to end.");
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/contact"), { timeout: 20000 }),
      page.locator('form[data-shipsite-contact] button[type="submit"]').click(),
    ]);
    const status = ((await page.locator("[data-shipsite-status]").textContent()) || "").trim();
    ok("contact-stored", resp.status() < 400 && status.length > 3, `HTTP ${resp.status()}, status: "${status.slice(0, 80)}"`);
  }
}

async function runPhone(page) {
  await overflowCheck(page, "390", 390);
  await page.goto(BASE + "/", { waitUntil: "load" });
  const drop = page.locator(".mv-stage");
  const vis = await drop.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight };
  });
  ok("phone tool-in-first-screen", vis.top < vis.vh && vis.bottom > 60, `stage ${vis.top}..${vis.bottom} of ${vis.vh}`);
  await loadDemo(page);
  ok("phone demo-loads", true, "canvas rendered at 390");
  await drivePlayback(page, "phone", { withSeek: false });
  await page.goto(BASE + "/midi-file-viewer/", { waitUntil: "load" });
  await loadDemo(page);
  ok("phone viewer-works", (await page.locator("canvas[data-canvas]").count()) === 1, "viewer core flow at 390");
}

let browser;
try {
  browser = await (IS_WEBKIT ? webkit : chromium).launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "desktop");
  await runDesktop(page);
  await ctx.close();
  if (!IS_WEBKIT) {
    const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
    const ppage = await pctx.newPage();
    watch(ppage, "phone");
    await runPhone(ppage);
    await pctx.close();
  }
} catch (e) {
  ok("script-completed", false, `unexpected failure: ${String(e).slice(0, 300)}`);
} finally {
  if (browser) await browser.close();
}
console.log("VERIFY_LIVE " + JSON.stringify(OUT));
process.exit(failed ? 1 : 0);
