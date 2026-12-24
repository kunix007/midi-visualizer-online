// First-screen geometry of the tool, on the deployed page.
// Design standard: at 1440x900 the tool fills at least 35% of the first
// screen and its whole loop (inputs, start, result, adjust controls) sits in
// view; at 390x844 with the demo loaded the primary action stays on the first
// screen and nothing overflows the viewport width.
import { chromium } from "playwright";

const base = process.env.SHIPSITE_URL;
if (!base) {
  console.error("SHIPSITE_URL not set");
  process.exit(2);
}

let ok = true;
const judge = (name, pass, value, unit, detail) => {
  ok = ok && pass;
  console.log(`MEASURE ${JSON.stringify({ name, ok: pass, value, unit, detail })}`);
};

const browser = await chromium.launch();

// Desktop 1440x900.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + "/", { waitUntil: "load" });
  await page.locator(".mv-demo").click();
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(300);
  const g = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect() : null;
    };
    const tool = document.querySelector("[data-capability='midi-stage']");
    return {
      vh: window.innerHeight,
      vw: window.innerWidth,
      toolHeight: tool ? tool.getBoundingClientRect().height : 0,
      toolTop: tool ? tool.getBoundingClientRect().top : 0,
      drop: rect(".mv-drop")?.bottom ?? null,
      play: rect("[data-play]")?.bottom ?? null,
      result: rect(".mv-meta")?.bottom ?? null,
      settings: rect(".mv-settings")?.bottom ?? null,
      stage: rect(".mv-stage")?.bottom ?? null,
      exportBtn: rect("[data-shipsite-export]")?.bottom ?? null,
    };
  });
  const share = g.toolHeight / g.vh;
  judge("tool share of first screen", share >= 0.35, Math.round(share * 100), "%", "needs >= 35% of the 900px first screen");
  const loop = g.drop <= g.vh && g.play <= g.vh && g.result <= g.vh;
  judge("desktop loop in first screen", loop, [g.drop, g.play, g.result].map((n) => Math.round(n)).join("/"), "px", `viewport bottom ${g.vh}`);
  const adjust = g.settings <= g.vh && g.exportBtn <= g.vh;
  judge("desktop adjust controls in first screen", adjust, [g.settings, g.exportBtn].map((n) => Math.round(n)).join("/"), "px", `viewport bottom ${g.vh}`);
  judge("desktop no overflow", g.vw >= 1438, g.vw, "px", "document fills 1440 without horizontal scroll");
  await page.close();
}

// Phone 390x844 (no WebGPU).
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    delete Navigator.prototype.gpu;
  });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "load" });
  const dropBottom = await page.evaluate(() => document.querySelector(".mv-drop")?.getBoundingClientRect().bottom ?? 0);
  const vh1 = await page.evaluate(() => window.innerHeight);
  judge("phone drop zone in first screen", dropBottom <= vh1, Math.round(dropBottom), "px", `viewport bottom ${vh1}`);
  await page.locator(".mv-demo").click();
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  const g = await page.evaluate(() => {
    const bottom = (sel) => document.querySelector(sel)?.getBoundingClientRect().bottom ?? null;
    return {
      vh: window.innerHeight,
      play: bottom("[data-play]"),
      result: bottom(".mv-meta"),
      wide: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  judge("phone primary action in first screen", g.play <= g.vh, Math.round(g.play ?? 0), "px", `viewport bottom ${g.vh}`);
  judge("phone result starts on screen", g.result <= g.vh, Math.round(g.result ?? 0), "px", `viewport bottom ${g.vh}`);
  judge("phone no horizontal overflow", g.wide <= 1, g.wide, "px", "scrollWidth vs innerWidth at 390");
  await page.close();
  await ctx.close();
}

await browser.close();
process.exit(ok ? 0 : 1);
