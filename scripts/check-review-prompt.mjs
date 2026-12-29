import { expect } from "@playwright/test";

export async function checkReviewPrompt({ simulator, worker, context, page }) {
  const simulatorUrl = simulator.url();
  await simulator.goto("about:blank");
  await worker.evaluate(async () => {
    const { mdvSimulatorSession: session } = await chrome.storage.local.get("mdvSimulatorSession");
    const [slot] = session.slots;
    await chrome.storage.local.set({
      mdvSimulatorSession: { ...session, slots: [slot], activeSlotId: slot.id },
      mdvReviewPromptState: { installedAt: Date.now() - 3 * 86_400_000, qualifiedSessions: 2 },
    });
  });

  const now = Date.now();
  await simulator.clock.install({ time: new Date(now) });
  await simulator.clock.pauseAt(new Date(now + 1000));
  await simulator.goto(simulatorUrl);
  await expect(simulator.locator("[data-preview-slot-id]")).toHaveCount(1);
  const reviewState = () => worker.evaluate(async () =>
    (await chrome.storage.local.get("mdvReviewPromptState")).mdvReviewPromptState);
  await expect.poll(async () => (await reviewState()).revision).toBeGreaterThan(0);
  const setHidden = hidden => simulator.evaluate(hidden => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await simulator.clock.fastForward(30_000);
  await setHidden(true);
  await simulator.clock.fastForward(120_000);
  await setHidden(false);
  await simulator.clock.fastForward(29_999);
  expect((await reviewState()).qualifiedSessions).toBe(2);
  await simulator.clock.fastForward(1);
  await expect.poll(async () => (await reviewState()).qualifiedSessions).toBe(3);

  const preview = simulator.frames().find(frame => frame !== simulator.mainFrame());
  const heardFromPreview = type => simulator.evaluate(type => new Promise(resolve => {
    addEventListener("message", function heard(event) {
      if (event.data?.type !== type) return;
      removeEventListener("message", heard);
      resolve();
    });
  }), type);
  const prompt = simulator.getByRole("dialog", { name: "Enjoying Mobile View?" });
  await simulator.clock.fastForward(2000);
  await preview.evaluate(() => document.querySelector("a").focus());
  const typed = heardFromPreview("MDV_USER_ACTIVITY");
  await simulator.keyboard.press("Shift");
  await typed;
  await simulator.clock.fastForward(4999);
  await expect(prompt).toHaveCount(0);
  const scrolled = heardFromPreview("MDV_SCROLL_SYNC_EVENT");
  await preview.evaluate(() => {
    document.body.style.minHeight = "3000px";
    scrollTo(0, 200);
  });
  await simulator.clock.runFor(100);
  await scrolled;
  await simulator.clock.fastForward(1);
  await expect(prompt).toBeVisible();

  const reviewsUrl = "https://chromewebstore.google.com/detail/mobile-view-device-emulat/jfcnekmenjickfihkniaoaklehjmdhdb/reviews";
  const checkButton = async button => {
    // Chromium protects Store navigations from request interception. Capture the
    // worker's destination in a local tab so consent redirects and the network
    // cannot affect the check.
    await worker.evaluate(() => {
      const create = chrome.tabs.create;
      chrome.tabs.create = options => {
        chrome.tabs.create = create;
        return create.call(chrome.tabs, { ...options, url: "about:blank#" + encodeURIComponent(options.url) });
      };
    });
    const [tab] = await Promise.all([context.waitForEvent("page"), button.click()]);
    await expect.poll(() => decodeURIComponent(new URL(tab.url()).hash.slice(1))).toBe(reviewsUrl);
    await tab.close();
    await simulator.bringToFront();
  };
  await checkButton(prompt.getByRole("button", { name: "Leave an honest review" }));
  await simulator.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(simulator.getByRole("button", { name: "What's new", exact: true })).toHaveCount(0);
  await simulator.getByRole("button", { name: "Help and feedback" }).click();
  await checkButton(simulator.getByRole("button", { name: "Review on the Chrome Web Store" }));
  await expect.poll(async () => (await reviewState()).openedCount).toBe(2);
  expect((await reviewState()).promptCount).toBe(1);

  const featureTitle = "Have a feature in mind?";
  const nextViewer = async () => {
    const before = (await reviewState()).revision ?? 0;
    const page = await context.newPage();
    const start = Date.now();
    await page.clock.install({ time: new Date(start) });
    await page.clock.pauseAt(new Date(start + 1000));
    await page.goto(simulatorUrl);
    await expect(page.locator("[data-preview-slot-id]")).toHaveCount(1);
    await expect.poll(async () => (await reviewState()).revision).toBeGreaterThan(before);
    return page;
  };
  const qualify = async page => {
    const before = (await reviewState()).revision;
    await page.clock.fastForward(60_000);
    await expect.poll(async () => (await reviewState()).revision).toBeGreaterThan(before);
  };
  const visitEnded = () => expect.poll(() => worker.evaluate(async () =>
    (await chrome.storage.session.get("mdvPromptVisit")).mdvPromptVisit ?? null)).toBeNull();

  const overlapping = await nextViewer();
  await qualify(overlapping);
  await overlapping.clock.fastForward(5000);
  await expect(overlapping.getByRole("dialog", { name: featureTitle })).toHaveCount(0);
  expect((await reviewState()).featureRequestShown).toBe(false);
  await overlapping.close();
  await simulator.close();
  await visitEnded();

  const viewer = await nextViewer();
  await qualify(viewer);
  await viewer.clock.fastForward(4999);
  const feature = viewer.getByRole("dialog", { name: featureTitle });
  await expect(feature).toHaveCount(0);
  await viewer.keyboard.press("Shift");
  await viewer.clock.fastForward(4999);
  await expect(feature).toHaveCount(0);
  await viewer.clock.fastForward(1);
  await expect(feature).toBeVisible();
  await expect(feature).toHaveAccessibleDescription("Tell us what you’d add to Mobile View and we’ll build it for you.");
  expect((await reviewState()).featureRequestShown).toBe(true);
  const link = feature.getByRole("link", { name: "Request a feature on GitHub" });
  const decline = feature.getByRole("button", { name: "No thanks" });
  const bounds = await Promise.all([decline.boundingBox(), link.boundingBox()]);
  expect(bounds[0].x + bounds[0].width).toBeLessThan(bounds[1].x);
  const descriptionLines = () => feature.locator("header p").evaluate(p =>
    Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)));
  expect(await descriptionLines()).toBe(2);
  await feature.screenshot({ path: "output/playwright/feature-request-dialog.png", animations: "disabled" });
  await viewer.setViewportSize({ width: 320, height: 640 });
  const compactLink = feature.getByRole("link", { name: "Request on GitHub", exact: true });
  await expect(compactLink).toBeVisible();
  const narrow = await Promise.all([decline.boundingBox(), compactLink.boundingBox()]);
  expect(narrow[0].x + narrow[0].width).toBeLessThan(narrow[1].x);
  expect(await descriptionLines()).toBe(2);
  const form = "https://github.com/edisonaugusthy/multi-device-viewer/issues/new?template=feature_request.yml&title=Feature%20request%3A%20";
  await expect(compactLink).toHaveAttribute("href", form);
  await context.route(form, route => route.fulfill({ status: 200, contentType: "text/html", body: "<title>Feature request</title>" }));
  const [draft] = await Promise.all([context.waitForEvent("page"), compactLink.click()]);
  await expect(draft).toHaveURL(form);
  await expect(feature).toHaveCount(0);
  await draft.close();
  await viewer.close();
  await visitEnded();
  const returning = await nextViewer();
  await qualify(returning);
  await returning.clock.fastForward(5000);
  await expect(returning.getByRole("dialog", { name: featureTitle })).toHaveCount(0);
  expect((await reviewState()).promptCount).toBe(1);
  await returning.close();
  await visitEnded();

  // A legacy Store-review opt-out can receive the separate feature invitation.
  await worker.evaluate(() => chrome.storage.local.set({ mdvReviewDismissed: true, mdvReviewPromptState: {} }));
  const optedOut = await nextViewer();
  await qualify(optedOut);
  await optedOut.clock.fastForward(5000);
  const invitation = optedOut.getByRole("dialog", { name: featureTitle });
  await invitation.getByRole("button", { name: "No thanks" }).click();
  await expect(invitation).toHaveCount(0);
  await optedOut.reload();
  await expect(optedOut.locator("[data-preview-slot-id]")).toHaveCount(1);
  await qualify(optedOut);
  await optedOut.clock.fastForward(5000);
  await expect(invitation).toHaveCount(0);
  expect(await reviewState()).toMatchObject({ outcome: "never", promptCount: 0, featureRequestShown: true });
  await optedOut.close();
  await visitEnded();

  // The toolbar viewer lives in a closed shadow root on the user's website.
  await page.bringToFront();
  const tabId = await worker.evaluate(async url => (await chrome.tabs.query({ url }))[0].id, page.url());
  await worker.evaluate(async tabId => {
    await chrome.storage.local.set({ mdvReviewPromptState: {} });
    await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      // The standalone checks above cover the exact delays. Only accelerate
      // those two timers in this fixture's isolated extension world.
      const wait = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => wait(fn, ms === 60_000 || ms === 5000 ? 120 : ms, ...args);
    } });
  }, tabId);
  const toggle = (mode, deviceId) => worker.evaluate(async ({ tabId, mode, deviceId }) => {
    const { url } = await chrome.tabs.get(tabId);
    return chrome.tabs.sendMessage(tabId, { type: "OPEN_SIMULATOR", url, sourceTabId: tabId, mode, deviceId }, { frameId: 0 });
  }, { tabId, mode, deviceId });
  const currentVisit = () => worker.evaluate(async () => (await chrome.storage.session.get("mdvPromptVisit")).mdvPromptVisit?.id);
  const featureLink = () => worker.evaluate(async tabId => {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func: () => {
      const host = document.getElementById("multi-device-viewer-overlay");
      const link = host && chrome.dom.openOrClosedShadowRoot(host)?.querySelector('[role="dialog"] a[href*="feature_request.yml"]');
      if (!link) return null;
      const box = link.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    } });
    return frame.result;
  }, tabId);
  expect((await toggle("workspace")).active).toBe(true);
  await expect.poll(featureLink).toBeTruthy();
  const firstVisit = await currentVisit();
  expect(firstVisit).toBeTruthy();
  const point = await featureLink();
  const [fromWebsite] = await Promise.all([context.waitForEvent("page"), page.mouse.click(point.x, point.y)]);
  await expect(fromWebsite).toHaveURL(form);
  await fromWebsite.close();
  await expect.poll(featureLink).toBeNull();
  const revision = (await reviewState()).revision;
  await page.reload();
  await expect.poll(async () => (await reviewState()).revision).toBeGreaterThan(revision);
  expect(await currentVisit()).toBe(firstVisit);
  expect((await toggle("floating", "google-pixel-8")).active).toBe(true);
  expect((await toggle("workspace")).active).toBe(true);
  expect(await currentVisit()).toBe(firstVisit);
  expect((await toggle()).active).toBe(false);
  await visitEnded();
  expect((await toggle("workspace")).active).toBe(true);
  await expect.poll(currentVisit).toEqual(expect.any(String));
  expect(await currentVisit()).not.toBe(firstVisit);
  expect((await reviewState()).featureRequestShown).toBe(true);
  expect((await toggle()).active).toBe(false);
  await visitEnded();
  console.log("Feature invitation passed: review priority, separate visits, quiet pause, permanent dismissal, responsive layout, toolbar reload and mode switching, and direct GitHub form from both viewers.");
}
