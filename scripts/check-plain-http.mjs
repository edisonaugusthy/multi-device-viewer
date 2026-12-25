import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, expect } from "@playwright/test";

const extension = fileURLToPath(new URL("../.output/chrome-mv3", import.meta.url));
const tourRevision = /FEATURE_TOUR_REVISION = "([^"]+)"/.exec(await readFile(new URL("../src/app/release-notes.ts", import.meta.url), "utf8"))[1];
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end(`<!doctype html><title>${req.url}</title><meta name="viewport" content="width=device-width"><style>body{margin:0;height:3000px}</style>
    <select id="size"><option value="s">Small</option><option value="l">Large</option></select><input id="email"><input id="password" type="password">`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://plain-http.test:${server.address().port}`;
const pageUrl = `${origin}/`;
const profile = await mkdtemp(join(tmpdir(), "mdv-plain-http-"));
let context;
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: "chromium", headless: true, viewport: { width: 1440, height: 1000 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--host-resolver-rules=MAP plain-http.test 127.0.0.1"],
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const page = await context.newPage();
  await page.goto(pageUrl);
  assert.equal(await page.evaluate(() => isSecureContext), false, "the fixture is a plain http page");
  await worker.evaluate(async ({ url, tourRevision }) => {
    const slot = ([id, deviceId]) => ({ id, deviceId, url, orientation: "portrait", zoom: 0.58, zoomMode: "fit", reloadToken: 0, showFrame: true });
    await chrome.storage.local.set({
      mdvUseCount: 4, responsiveTesterFirstRunComplete: true, mdvLastSeenTour: tourRevision, mdvLastSeenReleaseVersion: chrome.runtime.getManifest().version,
      mdvSimulatorSession: { slots: [["phone", "apple-iphone-18-pro-2026"], ["pixel", "google-pixel-8"]].map(slot), activeSlotId: "phone", display: { scrollSync: true, navigationSync: false, darkMode: false } },
    });
  }, { url: pageUrl, tourRevision });
  const open = () => worker.evaluate(async url => {
    const [tab] = await chrome.tabs.query({ url });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content-scripts/content.js"] });
    const reply = await chrome.tabs.sendMessage(tab.id, { type: "OPEN_SIMULATOR", url, sourceTabId: tab.id }, { frameId: 0 });
    if (!reply?.ok) throw new Error(`Viewer did not open: ${reply?.error ?? "no reply"}`);
    return tab.id;
  }, pageUrl);
  const tabId = await open();
  const inViewer = (func, ...args) => worker.evaluate(async ({ tabId, source, args }) => {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: (name, args) => {
        const host = document.getElementById("multi-device-viewer-overlay");
        const root = host && chrome.dom.openOrClosedShadowRoot(host);
        if (!root) return null;
        if (name === "issues") return root.querySelectorAll("[data-preview-load-issue]").length;
        const found = args[1] ? [...root.querySelectorAll(args[0])].find(element => element.textContent.includes(args[1])) : root.querySelector(args[0]);
        const { x, y, width, height } = found?.getBoundingClientRect() ?? {};
        return width && height ? { x: x + width / 2, y: y + height / 2 } : null;
      },
      args: [source, args],
    });
    return frame.result;
  }, { tabId, source: func, args });
  const click = async (selector, text) => {
    await expect.poll(() => inViewer("at", selector, text ?? null), { message: `${text ?? selector} is shown` }).toBeTruthy();
    const at = await inViewer("at", selector, text ?? null);
    await page.mouse.click(at.x, at.y);
  };
  const device = id => page.frames().find(frame => frame.name().endsWith(`preview-${id}`) && frame.url().startsWith(origin));

  await expect.poll(() => Boolean(device("phone") && device("pixel"))).toBe(true);
  assert.match(await device("phone").evaluate(() => navigator.userAgent), /iPhone/, "the phone's page sees the phone");
  await page.waitForTimeout(5500);
  assert.equal(await inViewer("issues"), 0, "both devices report that their page loaded");

  const select = device("phone").locator("#size");
  await select.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => device("pixel").locator("#size").inputValue(), { message: "a chosen option is mirrored" }).toBe("l");

  const captureMenu = '[data-main-toolbar] [aria-label="Screenshot and annotate"]';
  await click(captureMenu);
  await click("button", "Record clicks");
  await device("phone").locator("#email").click();
  await page.waitForTimeout(400);
  assert.equal(await device("phone").evaluate(() => document.hasFocus()), true, "a mirrored click leaves the typing in the device clicked");
  await page.keyboard.type("me@site.test");
  await device("phone").locator("#password").click();
  await page.waitForTimeout(400);
  await page.keyboard.type("hunter2");
  await expect.poll(() => device("pixel").locator("#password").inputValue(), { message: "typing is mirrored" }).toBe("hunter2");
  await click("button", "Stop");
  const saved = () => worker.evaluate(async () => JSON.stringify((await chrome.storage.local.get("mdvRecordedFlow")).mdvRecordedFlow ?? []));
  await expect.poll(saved, { message: "the flow is saved" }).toMatch(/me@site\.test.*#password/);
  assert.doesNotMatch(await saved(), /hunter2/, "a typed password is not saved");
  await device("pixel").evaluate(() => { document.querySelector("#password").value = ""; });
  await click(captureMenu);
  await click("button", "Rerun");
  await expect.poll(() => device("pixel").locator("#password").inputValue().catch(() => "loading"), { timeout: 15_000, message: "a replay in the same visit still types the password" }).toBe("hunter2");
  await page.keyboard.press("Escape");

  await page.goto(`${origin}/next`);
  await page.goBack({ waitUntil: "commit" });
  await expect.poll(() => inViewer("at", "[data-main-toolbar]"), { message: "the viewer is on the page after going back" }).toBeTruthy();
  await click('[data-main-toolbar] [aria-label^="Close"]');
  await expect.poll(() => inViewer("at", "[data-main-toolbar]")).toBeNull();
  await page.reload();
  await page.waitForTimeout(1500);
  assert.equal(await inViewer("at", "[data-main-toolbar]"), null, "a closed viewer stays closed after a reload");
  const rules = await worker.evaluate(tabId => chrome.declarativeNetRequest.getSessionRules().then(rules => rules.filter(rule => rule.condition.tabIds?.includes(tabId)).length), tabId);
  assert.equal(rules, 0, "a closed viewer leaves no rules on the tab");
  console.log("Plain http site: device identity, load reports, mirroring, flows without saved passwords and closing after back/forward passed");
} finally {
  await context?.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
