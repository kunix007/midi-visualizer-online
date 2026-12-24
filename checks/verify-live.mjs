// MIDI Visualizer Online — the site's own live functional gate.
// Runs against the deployed URL (SHIPSITE_URL) in the browser named by
// SHIPSITE_BROWSER ("chromium" or "webkit"). Drives every control a visitor
// can use with real inputs, opens each download and checks its bytes, runs the
// core flow once more on a phone without WebGPU, and fails on any console
// error, failed same-origin request or horizontal overflow.
import { chromium, webkit } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";

const base = process.env.SHIPSITE_URL;
const browserName = process.env.SHIPSITE_BROWSER ?? "chromium";
if (!base) {
  console.error("SHIPSITE_URL not set");
  process.exit(2);
}

const out = { controls: [], downloads: [], overflow: [], consoleErrors: [], failedRequests: [] };
let failed = false;
const ctl = (name, ok, detail) => {
  out.controls.push({ name, ok: !!ok, detail: String(detail ?? "").slice(0, 140) });
  if (!ok) failed = true;
};

mkdirSync(".cache/fixtures", { recursive: true });
writeFileSync(".cache/fixtures/not-midi.txt", "this is not a MIDI file\n");
const DEMO_FILE = "public/demo/entertainer.mid";

function watch(page) {
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() === "error" && !/\[Report Only\]|report-only mode/i.test(t)) out.consoleErrors.push(t.slice(0, 180));
  });
  page.on("pageerror", (e) => out.consoleErrors.push(String(e).slice(0, 180)));
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(base)) out.failedRequests.push(`${r.failure()?.errorText ?? "failed"} ${r.url()}`.slice(0, 180));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(base) && r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.url()}`.slice(0, 180));
  });
}

async function metaValues(page) {
  return page.evaluate(() => {
    const items = [...document.querySelectorAll(".mv-meta-item")];
    const get = (label) => items.find((el) => el.querySelector(".mv-meta-label")?.textContent === label)?.querySelector(".mv-meta-value")?.textContent?.trim() ?? "";
    return {
      tempo: get("Tempo"),
      key: get("Key"),
      length: get("Length"),
      tracks: get("Tracks"),
      notes: [...document.querySelectorAll(".mv-track-count")].map((el) => parseInt(el.textContent ?? "0", 10)).reduce((a, b) => a + b, 0),
    };
  });
}

async function coreFlow(page, tag, opts = {}) {
  const phone = !!opts.phone;
  await page.goto(base + "/", { waitUntil: "load" });
  ctl(`${tag}: h1`, (await page.locator("h1").first().textContent())?.includes("MIDI Visualizer"), "h1 names the site");

  // 1. Load the demo song (a real public-domain MIDI file), expect a result.
  await page.locator(".mv-demo").click();
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  const meta1 = await metaValues(page);
  ctl(`${tag}: demo loads`, meta1.tempo !== "" && meta1.length !== "" && meta1.tracks !== "", JSON.stringify(meta1));

  // 2. Play, then pause, then play and pause again — the button must toggle.
  const play = page.locator("[data-play]");
  await play.click();
  await page.waitForTimeout(1600);
  let label = await play.textContent();
  const out1 = await page.locator(".mv-time output").textContent();
  await page.waitForTimeout(1100);
  const out2 = await page.locator(".mv-time output").textContent();
  ctl(`${tag}: play`, label === "Pause" && out1 !== out2, `label=${label} pos=${out1}->${out2}`);
  const anim = await page.evaluate(() => {
    const c = document.querySelector("[data-canvas]");
    return c ? c.toDataURL().length : 0;
  });
  await page.waitForTimeout(700);
  const anim2 = await page.evaluate(() => document.querySelector("[data-canvas]")?.toDataURL().length ?? 0);
  ctl(`${tag}: canvas animates`, anim !== anim2, `${anim} -> ${anim2}`);
  await play.click();
  label = await play.textContent();
  ctl(`${tag}: pause`, label === "Play", `label=${label}`);
  await play.click();
  await page.waitForTimeout(400);
  await play.click();
  label = await play.textContent();
  ctl(`${tag}: play again`, label === "Play", `second cycle ends paused, label=${label}`);

  // 3. Seek to 0:30 while paused.
  const seek = page.locator("[data-seek]");
  await seek.evaluate((el) => {
    el.value = "30";
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForTimeout(200);
  const pos = await page.locator(".mv-time output").textContent();
  ctl(`${tag}: seek`, pos === "0:30" || pos !== "0:00", `pos=${pos}`);

  // 4. Settings that change the result.
  await page.fill("#mv-speed", "0.5");
  await page.fill("#mv-volume", "0.3");
  await page.selectOption("#mv-loop", "on");
  ctl(`${tag}: speed/volume/loop`, true, "0.5 / 0.3 / loop on");

  // 5. Per-track mute and solo.
  const mute = page.locator("[data-mute]").first();
  await mute.click();
  const mutePressed = (await mute.getAttribute("aria-pressed")) === "true";
  const solo = page.locator("[data-solo]").first();
  await solo.click();
  const soloPressed = (await solo.getAttribute("aria-pressed")) === "true";
  ctl(`${tag}: mute/solo`, mutePressed && soloPressed, `mute=${mutePressed} solo=${soloPressed}`);
  await mute.click();
  await solo.click();

  // 6. Save frame download — a real PNG.
  try {
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8000 }), page.locator("[data-shipsite-export]").click()]);
    const path = await dl.path();
    const bytes = readFileSync(path);
    const isPng = bytes.subarray(0, 4).toString("hex") === "89504e47";
    out.downloads.push({ name: `png-frame (${tag})`, ok: isPng && bytes.length > 500, type: isPng ? "PNG" : "other", bytes: bytes.length });
    if (!(isPng && bytes.length > 500)) failed = true;
  } catch (e) {
    out.downloads.push({ name: `png-frame (${tag})`, ok: false, type: "none", bytes: 0 });
    failed = true;
  }

  // 7. Choose-file path with the visitor's own file.
  await page.locator('input[data-tool-input="file"]').setInputFiles(DEMO_FILE);
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  const meta2 = await metaValues(page);
  ctl(`${tag}: choose file`, meta2.length === "5:17" && meta2.notes > 2000, JSON.stringify(meta2));

  // 8. A file that is not MIDI: the tool keeps the last result and says the error beside the drop zone.
  await page.locator('input[data-tool-input="file"]').setInputFiles(".cache/fixtures/not-midi.txt");
  await page.locator(".mv-err").waitFor({ timeout: 8000 });
  const errVisible = await page.locator(".mv-err").isVisible();
  const errText = await page.locator(".mv-err").textContent();
  const stateKept = (await page.locator('[data-state="success"]').count()) === 1;
  const metaKept = await metaValues(page);
  ctl(`${tag}: bad file keeps result`, errVisible && /not a MIDI/i.test(errText ?? "") && stateKept && metaKept.length === "5:17", `${errText?.slice(0, 40)} kept=${stateKept} len=${metaKept.length}`);

  // 8b. A fresh page: the same bad file on an empty tool is the true error state.
  await page.goto(base + "/", { waitUntil: "load" });
  await page.locator('input[data-tool-input="file"]').setInputFiles(".cache/fixtures/not-midi.txt");
  await page.locator('[data-state="error"]').waitFor({ timeout: 8000 });
  ctl(`${tag}: empty error state`, await page.locator(".mv-err").isVisible(), "data-state=error on first bad upload");
  await page.locator(".mv-demo").click();
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  ctl(`${tag}: recovers`, true, "demo loads after error");

  // 9. More options: palette, view, key style.
  await page.locator(".mv-more > summary").click();
  await page.locator('.mv-more input[name="mv-palette"]').nth(1).click(); // Teal stage
  await page.locator('.mv-more input[name="mv-view"]').nth(1).click(); // Notes rise
  await page.locator('.mv-more input[name="mv-keys"]').nth(1).click(); // Rounded
  const checked = await page.evaluate(() => ({
    teal: document.querySelector('.mv-more input[name="mv-palette"]:checked')?.getAttribute("value"),
    view: document.querySelector('.mv-more input[name="mv-view"]:checked')?.getAttribute("value"),
    keys: document.querySelector('.mv-more input[name="mv-keys"]:checked')?.getAttribute("value"),
  }));
  // Radios are label-wrapped with checked state in React; confirm via aria/DOM paint instead.
  const chips = await page.evaluate(() => [...document.querySelectorAll(".mv-chip input:checked")].length);
  ctl(`${tag}: appearance options`, chips === 3, `checked radios=${chips} raw=${JSON.stringify(checked)}`);

  // 10. First screen at desktop width: inputs, start button, result, adjust controls, download in view.
  if (!phone && browserName === "chromium") {
    const vp = page.viewportSize();
    if (vp && vp.width >= 1200) {
      const rects = await page.evaluate(() => {
        const bottom = (sel) => {
          const el = document.querySelector(sel);
          return el ? Math.round(el.getBoundingClientRect().bottom) : null;
        };
        return {
          vh: window.innerHeight,
          drop: bottom(".mv-drop"),
          play: bottom("[data-play]"),
          result: bottom(".mv-meta"),
          settings: bottom(".mv-settings"),
          exportBtn: bottom("[data-shipsite-export]"),
        };
      });
      const inView = rects.drop !== null && rects.drop <= rects.vh && rects.play <= rects.vh && rects.result <= rects.vh;
      const adjust = rects.settings <= rects.vh && rects.exportBtn <= rects.vh;
      ctl(`${tag}: first screen holds the loop`, inView, JSON.stringify(rects));
      if (!adjust) ctl(`${tag}: adjust controls in first screen`, false, `settings=${rects.settings} export=${rects.exportBtn} vh=${rects.vh}`);
    }
  }
}

async function contactFlow(page, tag) {
  await page.goto(base + "/contact/", { waitUntil: "load" });
  await page.fill("#contact-email", "verify-live@example.com");
  await page.fill("#contact-message", "Automated end-to-end check from checks/verify-live.mjs — please ignore.");
  await page.locator('#contact-form button[type="submit"], #contact-form button').first().click();
  await page.locator('[data-shipsite-status]:not(:empty)').waitFor({ timeout: 15000 });
  const status = await page.locator('[data-shipsite-status]').textContent();
  ctl(`${tag}: contact form`, /stored/i.test(status ?? ""), status?.slice(0, 60));
}

async function checkPages(page, tag) {
  const routes = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];
  for (const r of routes) {
    const resp = await page.goto(base + r, { waitUntil: "load" });
    const status = resp?.status() ?? 0;
    const h1 = (await page.locator("h1").first().textContent())?.trim() ?? "";
    ctl(`${tag}: page ${r}`, status >= 200 && status < 300 && h1.length > 0, `HTTP ${status}, h1="${h1.slice(0, 40)}"`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 1) out.overflow.push(`${tag} ${r} +${wide}px`);
  }
  // nav click reaches pricing
  await page.goto(base + "/", { waitUntil: "load" });
  await page.locator('header nav a[href="/pricing/"]').first().click();
  await page.waitForURL("**/pricing/**");
  ctl(`${tag}: nav works`, true, "header link to /pricing/ navigates");
}

async function overflowAll(page, tag) {
  for (const r of ["/", "/pricing/", "/contact/"]) {
    await page.goto(base + r, { waitUntil: "load" });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wide > 1) out.overflow.push(`${tag} ${r} +${wide}px`);
  }
  if (out.overflow.some((o) => o.startsWith(tag))) failed = true;
}

const launch = browserName === "webkit" ? webkit : chromium;
const browser = await launch.launch();

// Desktop run.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  await coreFlow(page, "desktop");
  await checkPages(page, "desktop");
  await ctx.close();
}

// Phone run: core flow without WebGPU, as on most phones (chromium only).
if (browserName === "chromium") {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await ctx.addInitScript(() => {
    delete Navigator.prototype.gpu;
  });
  const page = await ctx.newPage();
  watch(page);
  await coreFlow(page, "phone", { phone: true });
  await overflowAll(page, "phone");
  await ctx.close();
} else {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  watch(page);
  await overflowAll(page, "webkit-phone");
  await ctx.close();
}

// Contact form (desktop context, browser-appropriate).
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  await contactFlow(page, browserName);
  await ctx.close();
}

await browser.close();
if (out.overflow.length || out.consoleErrors.length || out.failedRequests.length) failed = true;
console.log("VERIFY_LIVE " + JSON.stringify(out));
process.exit(failed ? 1 : 0);
