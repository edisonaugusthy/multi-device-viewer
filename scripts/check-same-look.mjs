// The workspace should look the same in Chrome on Windows, macOS and Linux.
//
//   node scripts/check-same-look.mjs                     record this system
//   node scripts/check-same-look.mjs --compare <folder>  compare the recordings
//
// Recording opens the built extension on a local page and writes screenshots
// and the place, size and font of every control to output/same-look/. The
// comparison fails if a control differs by more than a pixel between systems.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const TOLERANCE = 1;
const compareAt = process.argv.indexOf("--compare");
if (compareAt >= 0) await compare(process.argv[compareAt + 1]);
else await record();

async function compare(folder) {
  const files = (await readdir(folder, { recursive: true })).filter(file => file.endsWith(".json")).sort();
  assert(files.length > 1, `Nothing to compare in ${folder}`);
  const [first, ...others] = await Promise.all(files.map(async file => JSON.parse(await readFile(join(folder, file), "utf8"))));
  const differences = [];
  for (const other of others) {
    for (const [screen, controls] of Object.entries(first.screens)) {
      const theirs = other.screens[screen] ?? [];
      if (controls.length !== theirs.length) differences.push(`${screen}: ${controls.length} controls on ${first.system}, ${theirs.length} on ${other.system}`);
      controls.forEach((control, index) => {
        const same = theirs[index];
        if (!same) return;
        const moved = control.box.some((value, side) => Math.abs(value - same.box[side]) > TOLERANCE);
        if (moved || control.name !== same.name || control.font !== same.font) {
          differences.push(`${screen}: ${JSON.stringify(control)} on ${first.system}, ${JSON.stringify(same)} on ${other.system}`);
        }
      });
    }
  }
  if (differences.length) {
    console.error(differences.slice(0, 60).join("\n"));
    throw new Error(`${differences.length} differences between systems`);
  }
  const count = Object.values(first.screens).reduce((sum, controls) => sum + controls.length, 0);
  console.log(`Same look: ${count} controls on ${Object.keys(first.screens).length} screens match within ${TOLERANCE} px on ${[first, ...others].map(item => item.system).join(", ")}.`);
}

async function record() {
  const extension = resolve(".output/chrome-mv3");
  const output = resolve("output/same-look");
  await mkdir(output, { recursive: true });
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="theme-color" content="#ffd8c2">
    <style>body{margin:0;background:#ffd8c2}main{height:420px}div{height:1200px;background:#0f7078}</style><main></main><div></div>`;
  const server = createServer((_, response) => { response.setHeader("content-type", "text/html"); response.end(page); });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const url = `http://localhost:${server.address().port}/`;
  const [phone, tablet, laptop, android] = ["apple-iphone-18-pro-2026", "apple-ipad-air-4", "apple-macbook-pro-14-m5-2025", "google-pixel-11-2026"];
  const trio = [phone, tablet, laptop];
  const screens = {};
  try {
    for (const { name, size, devices, key, dark = false } of [
      { name: "three-devices", size: [1280, 680], devices: trio },
      { name: "half-window", size: [640, 680], devices: [phone, android] },
      { name: "four-devices", size: [1440, 900], devices: [...trio, android] },
      { name: "add-device-dark", size: [1280, 680], devices: trio, key: "a", dark: true },
      { name: "settings", size: [1280, 680], devices: trio, key: "," },
      { name: "compare", size: [1280, 680], devices: trio, key: "d" },
    ]) {
      screens[name] = await look({ name, size, devices, key, dark });
    }
  } finally {
    await new Promise(done => server.close(done));
  }
  await writeFile(join(output, `${process.platform}.json`), `${JSON.stringify({ system: process.platform, screens }, null, 1)}\n`);
  console.log(`Recorded ${Object.keys(screens).length} screens on ${process.platform} in ${output}`);

  async function look({ name, size: [width, height], devices, key, dark }) {
    const profile = await mkdtemp(join(tmpdir(), "mdv-same-look-"));
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: "reduce",
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
      const tab = await context.newPage();
      await tab.goto(url);
      const tabId = await worker.evaluate(async ({ url, devices, dark }) => {
        const { version } = chrome.runtime.getManifest();
        await chrome.storage.local.set({
          // A revision newer than any release's tour keeps the tour away.
          mdvUseCount: 4, responsiveTesterFirstRunComplete: true, mdvLastSeenTour: "999.0.0", mdvLastSeenReleaseVersion: version,
          mdvSimulatorSession: {
            slots: devices.map((deviceId, index) => ({ id: `device-${index}`, deviceId, url, orientation: "portrait", zoom: 0.58, zoomMode: "fit", reloadToken: 0, showFrame: true })),
            activeSlotId: "device-0",
            display: { scrollSync: true, navigationSync: true, darkMode: dark, theme: dark ? "dark" : "light", previewStyle: "device" },
          },
        });
        const [tab] = await chrome.tabs.query({ url });
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-scripts/content.js"] });
        const reply = await chrome.tabs.sendMessage(tab.id, { type: "OPEN_SIMULATOR", url, sourceTabId: tab.id });
        if (!reply?.ok) throw new Error(`Viewer did not open: ${reply?.error ?? "no reply"}`);
        return tab.id;
      }, { url, devices, dark });
      const controls = () => worker.evaluate(async tabId => {
        const [frame] = await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func: () => {
          const root = chrome.dom.openOrClosedShadowRoot(document.getElementById("multi-device-viewer-overlay"));
          return Array.from(root.querySelectorAll("button, label, h2, [role=dialog], [data-device-caption], [data-device-screen]"), element => {
            const { x, y, width, height } = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return {
              name: (element.getAttribute("aria-label") || element.textContent || element.tagName).trim().slice(0, 40),
              box: [x, y, width, height].map(value => Math.round(value * 10) / 10),
              font: `${style.fontSize} ${style.fontWeight} ${style.fontFamily.split(",")[0]}`,
              shown: width > 0 && style.visibility !== "hidden",
            };
          }).filter(control => control.shown).map(({ shown, ...control }) => control);
        } });
        return frame.result;
      }, tabId);
      // Pages load and fonts arrive at their own pace: wait until nothing moves any more.
      const settled = async () => {
        let last = "";
        for (let attempt = 0; attempt < 30; attempt++) {
          await tab.waitForTimeout(700);
          const now = await controls();
          if (now.length && JSON.stringify(now) === last) return now;
          last = JSON.stringify(now);
        }
        throw new Error(`${name} never settled`);
      };
      let result = await settled();
      if (key) {
        await tab.keyboard.press(key);
        result = await settled();
      }
      await tab.screenshot({ path: join(output, `${process.platform}-${name}.png`) });
      return result;
    } finally {
      await context.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  }
}
