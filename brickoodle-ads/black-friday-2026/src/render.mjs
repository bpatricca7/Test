// Render the ads with headless Chromium.
//   node src/render.mjs stills            the feed ads and story stills -> out/*.png
//   node src/render.mjs reel              every frame of the reel -> build/frames, cues -> build/events.json
//   node src/render.mjs peek 0 2.6 4.2    reel frames at these times -> build/peek/*.jpg (for checking)
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SRC);
const OFFER = process.env.OFFER || "";                      // optional offer line for every ad
const OUT = process.env.OUT || path.join(ROOT, "out");      // where the stills go
const url = (f) => "file://" + path.join(SRC, f) + (OFFER ? "?offer=" + encodeURIComponent(OFFER) : "");
const [mode, ...args] = process.argv.slice(2);

const STILLS = [
  ["feed-1-two-letters.html", "brick-friday-1-two-letters.png", 1080, 1350],
  ["feed-2-cant-sell-out.html", "brick-friday-2-cant-sell-out.png", 1080, 1350],
  ["feed-3-receipt.html", "brick-friday-3-receipt.png", 1080, 1350],
  ["story-two-letters.html", "brick-friday-story.png", 1080, 1920],
];

const browser = await chromium.launch();
try {
  if (mode === "stills") {
    for (const [file, out, w, h] of STILLS) {
      if (!fs.existsSync(path.join(SRC, file))) continue;
      if (args.length && !args.some((a) => file.includes(a))) continue;
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await page.goto(url(file));
      await page.evaluate(() => window.ready);
      fs.mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: path.join(OUT, out), clip: { x: 0, y: 0, width: w, height: h } });
      await page.close();
      console.log("wrote " + path.join(OUT, out));
    }
  } else {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto(url("reel.html"));
    await page.evaluate(() => window.ready);
    const { DUR, FPS, EVENTS } = await page.evaluate(() => ({ DUR: window.DUR, FPS: window.FPS, EVENTS: window.EVENTS }));
    const clip = { x: 0, y: 0, width: 1080, height: 1920 };
    if (mode === "peek") {
      const dir = path.join(ROOT, "build", "peek");
      fs.mkdirSync(dir, { recursive: true });
      for (const a of args) {
        await page.evaluate((t) => window.renderFrame(t), parseFloat(a));
        await page.screenshot({ path: path.join(dir, `t${parseFloat(a).toFixed(2)}.jpg`), type: "jpeg", quality: 82, clip });
      }
    } else {
      const dir = path.join(ROOT, "build", "frames");
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(ROOT, "build", "events.json"), JSON.stringify({ DUR, FPS, EVENTS }));
      const n = Math.round(DUR * FPS);
      for (let i = 0; i < n; i++) {
        await page.evaluate((t) => window.renderFrame(t), i / FPS);
        await page.screenshot({ path: path.join(dir, String(i).padStart(4, "0") + ".png"), clip });
      }
      console.log(n + " frames");
    }
  }
} finally {
  await browser.close();
}
