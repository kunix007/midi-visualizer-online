// Independent facts for the demo file, recomputed against the deployed page.
// The facts below were computed offline from public/demo/entertainer.mid
// (22,084 bytes; format-1 General MIDI, The Entertainer, Scott Joplin 1902,
// public domain via the Mutopia Project) with a standalone parser run, not
// from the page: tempo 72 BPM, length 5:17, 3 tracks, 2613 notes.
// The deployed page must produce the same numbers for both ways in (demo
// button and Choose file).
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const base = process.env.SHIPSITE_URL;
if (!base) {
  console.error("SHIPSITE_URL not set");
  process.exit(2);
}

const FACTS = { tempo: 72, length: "5:17", tracks: "3", notes: 2613 };
const tempoOf = (s) => parseInt(String(s), 10); // page renders "72 BPM"
let ok = true;
const judge = (name, pass, value, unit, detail) => {
  ok = ok && pass;
  console.log(`MEASURE ${JSON.stringify({ name, ok: pass, value, unit, detail })}`);
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base + "/", { waitUntil: "load" });

async function readMeta() {
  await page.locator('[data-state="success"]').waitFor({ timeout: 15000 });
  return page.evaluate(() => {
    const items = [...document.querySelectorAll(".mv-meta-item")];
    const get = (label) => items.find((el) => el.querySelector(".mv-meta-label")?.textContent === label)?.querySelector(".mv-meta-value")?.textContent?.trim() ?? "";
    return {
      tempo: get("Tempo"),
      length: get("Length"),
      tracks: get("Tracks"),
      notes: [...document.querySelectorAll(".mv-track-count")].map((el) => parseInt(el.textContent ?? "0", 10)).reduce((a, b) => a + b, 0),
    };
  });
}

// Path 1: the demo button.
await page.locator(".mv-demo").click();
const m1 = await readMeta();
judge("demo song tempo", tempoOf(m1.tempo) === FACTS.tempo, m1.tempo, "BPM", `expected ${FACTS.tempo} BPM`);
judge("demo song length", m1.length === FACTS.length, m1.length, "mm:ss", `expected ${FACTS.length}`);
judge("demo song tracks", m1.tracks === FACTS.tracks, m1.tracks, "tracks", `expected ${FACTS.tracks}`);
judge("demo song notes", m1.notes === FACTS.notes, m1.notes, "notes", `expected ${FACTS.notes}`);

// Path 2: the visitor's own file (same data, different way in).
await page.locator('input[data-tool-input="file"]').setInputFiles("public/demo/entertainer.mid");
const m2 = await readMeta();
judge("chosen file tempo", tempoOf(m2.tempo) === FACTS.tempo, m2.tempo, "BPM", `expected ${FACTS.tempo} BPM`);
judge("chosen file length", m2.length === FACTS.length, m2.length, "mm:ss", `expected ${FACTS.length}`);
judge("chosen file tracks", m2.tracks === FACTS.tracks, m2.tracks, "tracks", `expected ${FACTS.tracks}`);
judge("chosen file notes", m2.notes === FACTS.notes, m2.notes, "notes", `expected ${FACTS.notes}`);

const bytes = readFileSync("public/demo/entertainer.mid").length;
judge("demo file is real MIDI", bytes > 10000 && readFileSync("public/demo/entertainer.mid").subarray(0, 4).toString("ascii") === "MThd", bytes, "bytes", "MThd header present");

await browser.close();
process.exit(ok ? 0 : 1);
