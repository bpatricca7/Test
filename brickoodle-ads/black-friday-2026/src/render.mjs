// Render the ads with headless Chromium.
//   node src/render.mjs stills                  the feed ads and story stills -> out/*.png
//   node src/render.mjs reel [reel2]            every frame of a reel -> build/frames[-reel2], cues -> build/events[-reel2].json
//   node src/render.mjs peek [reel2] 0 2.6 4.2  reel frames at these times -> build/peek/*.jpg (for checking)
// OFFER="..." adds an offer line to every ad; OUT=dir sends the stills somewhere else.
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SRC);
const OFFER = process.env.OFFER || "";
const OUT = process.env.OUT || path.join(ROOT, "out");
const url = (f) => "file://" + path.join(SRC, f) + (OFFER ? "?offer=" + encodeURIComponent(OFFER) : "");
let [mode, ...args] = process.argv.slice(2);

const STILLS = [
  ["feed-1-two-letters.html", "brick-friday-1-two-letters.png", 1080, 1350],
  ["feed-2-cant-sell-out.html", "brick-friday-2-cant-sell-out.png", 1080, 1350],
  ["feed-3-receipt.html", "brick-friday-3-receipt.png", 1080, 1350],
  ["feed-4-rarest-set.html", "brick-friday-4-rarest-set.png", 1080, 1350],
  ["feed-5-speedrun.html", "brick-friday-5-speedrun.png", 1080, 1350],
  ["story-two-letters.html", "brick-friday-story.png", 1080, 1920],
];

const browser = await chromium.launch();
try {
  if (mode === "stills") {
    fs.mkdirSync(OUT, { recursive: true });
    for (const [file, out, w, h] of STILLS) {
      if (!fs.existsSync(path.join(SRC, file))) continue;
      if (args.length && !args.some((a) => file.includes(a))) continue;
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      await page.goto(url(file));
      await page.evaluate(() => window.ready);
      await page.screenshot({ path: path.join(OUT, out), clip: { x: 0, y: 0, width: w, height: h } });
      await page.close();
      console.log("wrote " + path.join(OUT, out));
    }
  } else {
    // an optional reel name ("reel2") comes before any times
    const name = args.length && isNaN(parseFloat(args[0])) ? args.shift() : "reel";
    const tag = name === "reel" ? "" : "-" + name;
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => console.error("page error:", e.message));
    await page.goto(url(name + ".html"));
    await page.evaluate(() => window.ready);
    const info = await page.evaluate(() => ({ DUR: window.DUR, FPS: window.FPS, EVENTS: window.EVENTS, MARKS: window.MARKS || null }));
    const clip = { x: 0, y: 0, width: 1080, height: 1920 };
    if (mode === "peek") {
      const dir = path.join(ROOT, "build", "peek");
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      for (const a of args) {
        await page.evaluate((t) => window.renderFrame(t), parseFloat(a));
        await page.screenshot({ path: path.join(dir, `t${parseFloat(a).toFixed(2).padStart(5, "0")}.jpg`), type: "jpeg", quality: 82, clip });
      }
      console.log("duration", info.DUR);
    } else {
      const dir = path.join(ROOT, "build", "frames" + tag);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(ROOT, "build", `events${tag}.json`), JSON.stringify(info));
      const n = Math.round(info.DUR * info.FPS);
      for (let i = 0; i < n; i++) {
        await page.evaluate((t) => window.renderFrame(t), i / info.FPS);
        await page.screenshot({ path: path.join(dir, String(i).padStart(4, "0") + ".png"), clip });
      }
      console.log(n + " frames -> " + dir);
    }
  }
} finally {
  await browser.close();
}
