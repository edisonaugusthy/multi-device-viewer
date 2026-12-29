import { expect, test, type Page } from "@playwright/test";

async function expectScreenSize(screen: ReturnType<Page["locator"]>, width: number, height: number) {
  // The outer aperture retains photo geometry. Its child owns the exact
  // logical viewport used by browser chrome and the preview iframe.
  const logical = screen.locator("[data-device-logical-screen]");
  await expect(logical).toHaveCSS("width", `${width}px`);
  await expect(logical).toHaveCSS("height", `${height}px`);
}

async function dismissFirstRunGuide(page: Page) {
  const skipTour = page.getByRole("button", { name: "Skip feature tour" });
  if (await skipTour.isVisible().catch(() => false)) await skipTour.click();
}

async function revealControls(page: Page, index = 0) {
  const slot = page.locator("[data-preview-slot-id]").nth(index);
  await slot.locator("[data-device-caption]").hover({ force: true });
  await expect(slot.locator("[data-device-toolbar]")).toHaveCSS("opacity", "1");
}

async function openViewportActions(page: Page, index = 0) {
  await revealControls(page, index);
  const toggle = page.locator("[data-preview-slot-id]").nth(index).getByRole("button", { name: "Viewport options", exact: true });
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
}

async function switchDevice(page: Page, query: string, selector: string, index = 0) {
  await revealControls(page, index);
  await page.locator("[data-preview-slot-id]").nth(index).getByTestId("device-switcher-button").click();
  await page.getByRole("textbox", { name: "Search name, OS, type, or size" }).fill(query);
  await page.locator(selector).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("device-switcher-panel")).toHaveCount(0);
}

async function toggleTheme(page: Page) {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  const dark = settings.getByRole("button", { name: "Dark", exact: true });
  const pressed = await dark.getAttribute("aria-pressed") === "true";
  await settings.getByRole("button", { name: pressed ? "Light" : "Dark", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
}

// Recording lives in the Capture menu.
async function openRecordMenu(page: Page) {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Screenshot and annotate" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route(/^https:\/\/example\.(com|org)\//, route => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Example</title><h1>Example</h1>" }));
  await page.goto("/");
  const start = page.getByRole("button", { name: "Start developing" });
  await start.waitFor({ state: "visible", timeout: 1200 }).catch(() => undefined);
  if (await start.isVisible().catch(() => false)) await start.click();
  await dismissFirstRunGuide(page);
});

test("toggles only portrait and landscape with local hardware and saved rotation", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  const hardware = slot.locator('[data-device-frame="apple-iphone-18-pro-2026"] img');
  const screen = slot.locator('[data-device-screen="apple-iphone-18-pro-2026"]');
  const originalSrc = await hardware.getAttribute("src");
  expect(new URL(originalSrc!, page.url()).origin).toBe(new URL(page.url()).origin);
  expect(originalSrc).toContain("/mockups/apple-iphone-18-pro-2026.webp");
  for (let turn = 1; turn <= 4; turn++) {
    await revealControls(page);
    await slot.getByRole("button", { name: "Rotate", exact: true }).click();
    await expectScreenSize(screen, turn % 2 ? 874 : 402, turn % 2 ? 402 : 874);
    await expect.poll(() => hardware.evaluate(el => el.parentElement!.style.transform)).toContain(`rotate(${turn % 2 * 90}deg)`);
    await expect(hardware).toHaveAttribute("src", originalSrc!);
    await expect(slot.locator("iframe")).toHaveCSS("transform", "none");
    if (turn === 1) {
      await page.reload();
      await expect.poll(() => hardware.evaluate(el => el.parentElement!.style.transform)).toContain("rotate(90deg)");
      await expectScreenSize(screen, 874, 402);
    }
  }
});

test("resets orientation when switching between phones and wide unfolded devices", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  await revealControls(page);
  await slot.getByRole("button", { name: "Rotate", exact: true }).click();
  const cases = [
    ["Apple iPhone Duo (folded)", "apple-iphone-duo-folded-2026", 466, 678, true],
    ["Apple iPhone Duo (unfolded)", "apple-iphone-duo-unfolded-2026", 890, 626, true],
    ["Samsung Galaxy Z Fold8 (unfolded)", "samsung-galaxy-z-fold8-unfolded-2026", 979, 739, false],
    ["Google Pixel 10 Pro Fold", "google-pixel-10-pro-fold-2026", 412, 901, true],
    ["Apple iPhone 18 Pro", "apple-iphone-18-pro-2026", 402, 874, true],
  ] as const;
  for (const [name, id, width, height, rotatable] of cases) {
    await switchDevice(page, name, `button[title="${name}"]`);
    const screen = slot.locator(`[data-device-screen="${id}"]`);
    await expect(slot.locator("[data-device-caption]")).toHaveAttribute("title", `${name} · ${width}×${height}`);
    await expect.poll(() => screen.evaluate(el => parseFloat(getComputedStyle(el).width) > parseFloat(getComputedStyle(el).height))).toBe(width > height);
    await revealControls(page);
    if (!rotatable) {
      await expect(slot.getByRole("button", { name: "Rotate", exact: true })).toHaveCount(0);
      continue;
    }
    await slot.getByRole("button", { name: "Rotate", exact: true }).click();
    await expect(slot.locator("[data-device-caption]")).toHaveAttribute("title", `${name} · ${height}×${width}`);
    await expect.poll(() => screen.evaluate(el => parseFloat(getComputedStyle(el).width) > parseFloat(getComputedStyle(el).height))).toBe(height > width);
  }
  await page.reload();
  await expectScreenSize(slot.locator('[data-device-screen="apple-iphone-18-pro-2026"]'), 874, 402);
});

test("migrates saved four-direction rotations to portrait and landscape", async ({ page }) => {
  await expect(page.locator("[data-preview-slot-id]")).toHaveCount(3);
  await expect.poll(() => page.evaluate(() => Boolean(localStorage.getItem("mdvSimulatorSession")))).toBe(true);
  await page.evaluate(() => {
    const session = JSON.parse(localStorage.getItem("mdvSimulatorSession")!);
    session.slots[0].orientation = "portrait-inverted";
    session.slots[1].deviceId = "apple-iphone-duo-unfolded-2026";
    session.slots[1].orientation = "landscape-inverted";
    localStorage.setItem("mdvSimulatorSession", JSON.stringify(session));
  });
  await page.reload();
  await expectScreenSize(page.locator('[data-device-screen="apple-iphone-18-pro-2026"]'), 402, 874);
  await expectScreenSize(page.locator('[data-device-screen="apple-iphone-duo-unfolded-2026"]'), 890, 626);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("mdvSimulatorSession")!).slots.slice(0, 2).map((slot: { orientation: string }) => slot.orientation))).toEqual(["portrait", "landscape"]);
});

test("passes night mode to the preview without applying a color filter", async ({ page }) => {
  const layout = page.locator("[data-interface-layout]");
  if (!(await layout.getAttribute("class"))?.split(" ").includes("dark")) await toggleTheme(page);
  await expect(layout).toHaveClass(/\bdark\b/);
  const frame = page.locator("iframe").first();
  await expect(frame).toHaveCSS("color-scheme", "dark");
  await expect(frame).toHaveCSS("filter", "none");
});

test("shows the simplified navigation controls", async ({ page }) => {
  const toolbar = page.locator("[data-main-toolbar]");
  await toolbar.getByRole("button", { name: "Sync scrolling and pages" }).click();
  await expect(toolbar.getByRole("switch", { name: "Scroll and type together", exact: true })).toBeVisible();
  await expect(toolbar.getByRole("switch", { name: "Open pages on every device", exact: true })).toBeVisible();
  await toolbar.getByRole("switch", { name: "Open pages on every device", exact: true }).check();
  await expect(toolbar.getByRole("switch", { name: "Open pages on every device", exact: true })).toBeChecked();
  await expect(page.getByLabel("Page direction")).toHaveCount(0);
  await expect(page.getByLabel("Page color scheme")).toHaveCount(0);
  await expect(page.getByText("Responsive review", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Projects and pages", { exact: true })).toHaveCount(0);
});

test("opens the latest devices from startup and quick presets", async ({ page }) => {
  const slots = page.locator("[data-preview-slot-id]");
  await expect(slots).toHaveCount(3);
  await expect(slots.nth(0).locator('[data-device-frame="apple-iphone-18-pro-2026"]')).toBeVisible();
  await expect(slots.nth(1).locator('[data-device-frame="apple-iphone-duo-folded-2026"]')).toBeVisible();
  await expect(slots.nth(2).locator('[data-device-frame="apple-macbook-pro-14-m5-2025"]')).toBeVisible();
  const phoneScreen = slots.nth(0).locator('[data-device-screen="apple-iphone-18-pro-2026"]');
  await expectScreenSize(phoneScreen, 402, 874);
  const duoScreen = slots.nth(1).locator('[data-device-screen="apple-iphone-duo-folded-2026"]');
  await expectScreenSize(duoScreen, 466, 678);
  // The MacBook's notch hangs into a lit macOS menu bar directly above the page, as on the real Mac.
  const menuBar = slots.nth(2).locator('[data-mac-menu-bar="apple-macbook-pro-14-m5-2025"]');
  await expect(menuBar).toBeVisible();
  await expect(menuBar).toContainText("Safari");
  const barBox = (await menuBar.boundingBox())!;
  const macScreen = (await slots.nth(2).locator('[data-device-screen="apple-macbook-pro-14-m5-2025"]').boundingBox())!;
  expect(Math.abs(barBox.y + barBox.height - macScreen.y)).toBeLessThan(1);
  expect(Math.abs(barBox.width - macScreen.width)).toBeLessThan(1);
  expect(barBox.height).toBeGreaterThan(0);
  await expect(slots.nth(0).locator("[data-mac-menu-bar]")).toHaveCount(0);

  // A user's saved rotation must survive reopening the simulator.
  await revealControls(page, 1);
  await slots.nth(1).getByRole("button", { name: "Rotate", exact: true }).click();
  await expectScreenSize(duoScreen, 678, 466);
  await page.reload();
  await expectScreenSize(duoScreen, 678, 466);

  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  // Presets open from the picker footer.
  await page.getByTestId("device-switcher-panel").getByRole("button", { name: "Presets", exact: true }).click();
  await page.getByRole("button", { name: "iOS + Android", exact: true }).click();
  await expect(page.locator('[data-device-frame="apple-iphone-18-pro-2026"]')).toBeVisible();
  await expect(page.locator('[data-device-frame="samsung-galaxy-s26-ultra-2026"]')).toBeVisible();

  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  await page.getByTestId("device-switcher-panel").getByRole("button", { name: "Presets", exact: true }).click();
  await page.getByRole("button", { name: "Phone + tablet", exact: true }).click();
  await expect(page.locator('[data-device-frame="apple-iphone-18-pro-2026"]')).toBeVisible();
  await expect(page.locator('[data-device-frame="apple-ipad-pro-13-m4-2024"]')).toBeVisible();

  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  await page.getByTestId("device-switcher-panel").getByRole("button", { name: "Presets", exact: true }).click();
  await page.getByRole("button", { name: "Mobile + tablet + laptop", exact: true }).click();
  await expect(page.locator('[data-device-frame="apple-iphone-18-pro-2026"]')).toBeVisible();
  await expect(page.locator('[data-device-frame="apple-ipad-pro-13-m4-2024"]')).toBeVisible();
  await expect(page.locator('[data-device-frame="apple-macbook-pro-14-m5-2025"]')).toBeVisible();
});

test("selects Duo unfolded in landscape from a portrait phone and allows manual rotation", async ({ page }) => {
  // A busy browser must retain a keyboard-revealed toolbar through mouse-up.
  await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const slot = page.locator("[data-preview-slot-id]").first();
  const duoScreen = slot.locator('[data-device-screen="apple-iphone-duo-unfolded-2026"]');
  await switchDevice(page, "iPhone Duo", 'button[title="Apple iPhone Duo (unfolded)"]');
  await expectScreenSize(duoScreen, 890, 626);
  await revealControls(page);
  await slot.getByRole("button", { name: "Rotate", exact: true }).click();
  await expectScreenSize(duoScreen, 626, 890);
});

test("opens toolbar and device screenshots without duplicate Tools actions", async ({ page }) => {
  const viewports = page.locator("[data-preview-slot-id]");
  const viewportCount = await viewports.count();
  expect(viewportCount).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Focus this viewport" })).toHaveCount(0);

  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#0f766e";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: {
        runtime: {
          lastError: undefined,
          sendMessage: (_message: unknown, callback: (response: { dataUrl: string }) => void) => {
            callback({ dataUrl: canvas.toDataURL("image/png") });
          },
        },
      },
    });
  });

  await openViewportActions(page, Math.min(1, viewportCount - 1));
  await viewports.nth(Math.min(1, viewportCount - 1)).getByRole("button", { name: "Screenshot and annotate" }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
  const editorCanvas = page.locator("canvas");
  await expect(editorCanvas).toBeVisible();
  const captureSize = await editorCanvas.evaluate((canvas) => ({ width: canvas.width, height: canvas.height }));
  const windowSize = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
  expect(captureSize.width).toBeLessThan(windowSize.width);
  expect(captureSize.height).toBeLessThan(windowSize.height);

  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Screenshot and annotate" }).click();
  await page.getByRole("dialog", { name: "Capture", exact: true }).getByRole("button", { name: "Screenshot all devices", exact: true }).click();
  await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
  await expect(page.locator("canvas")).toBeVisible();
});

test("cuts a device screenshot out of the workspace background", async ({ page }) => {
  await page.evaluate(() => {
    // Paint what the tab would show: the workspace, the backdrop currently
    // behind the device, and an opaque device inset from its box.
    const capture = () => {
      const canvas = document.createElement("canvas");
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#e9ecef";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const target = document.querySelector<HTMLElement>("[data-capture-matte]");
      if (target) {
        const box = target.getBoundingClientRect();
        context.fillStyle = target.dataset.captureMatte === "black" ? "#000" : "#fff";
        context.fillRect(box.left - 4, box.top - 4, box.width + 8, box.height + 8);
        context.fillStyle = "#0f766e";
        context.fillRect(box.left + box.width * 0.2, box.top + box.height * 0.2, box.width * 0.6, box.height * 0.6);
      }
      return canvas.toDataURL("image/png");
    };
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: {
        runtime: {
          lastError: undefined,
          sendMessage: (_message: unknown, callback: (response: { dataUrl: string }) => void) => callback({ dataUrl: capture() }),
        },
      },
    });
  });

  await openViewportActions(page);
  await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Screenshot and annotate" }).click();
  const editorCanvas = page.locator("canvas");
  await expect(editorCanvas).toBeVisible();
  const alpha = await editorCanvas.evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const at = (x: number, y: number) => pixels[(Math.floor(y) * canvas.width + Math.floor(x)) * 4 + 3];
    return { corner: at(2, 2), center: at(canvas.width / 2, canvas.height / 2) };
  });
  expect(alpha).toEqual({ corner: 0, center: 255 });
  await expect(page.locator("[data-capture-matte]")).toHaveCount(0);
});

test("retries a device screenshot when the tab capture returns a stale frame", async ({ page }) => {
  await page.evaluate(() => {
    let calls = 0;
    // The first frame predates the backdrop and still shows an open menu over
    // the device; later frames are current.
    const capture = () => {
      calls += 1;
      const canvas = document.createElement("canvas");
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#e9ecef";
      context.fillRect(0, 0, canvas.width, canvas.height);
      const target = document.querySelector<HTMLElement>("[data-capture-matte]");
      if (target) {
        const box = target.getBoundingClientRect();
        if (calls > 1) {
          context.fillStyle = target.dataset.captureMatte === "black" ? "#000" : "#fff";
          context.fillRect(box.left - 4, box.top - 4, box.width + 8, box.height + 8);
        }
        context.fillStyle = "#0f766e";
        context.fillRect(box.left + box.width * 0.2, box.top + box.height * 0.2, box.width * 0.6, box.height * 0.6);
        if (calls === 1) {
          context.fillStyle = "#fff";
          context.fillRect(box.left + box.width * 0.4, box.top + box.height * 0.25, box.width * 0.35, box.height * 0.1);
        }
      }
      return canvas.toDataURL("image/png");
    };
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: {
        runtime: {
          lastError: undefined,
          sendMessage: (_message: unknown, callback: (response: { dataUrl: string }) => void) => callback({ dataUrl: capture() }),
        },
      },
    });
  });

  await openViewportActions(page);
  await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Screenshot and annotate" }).click();
  const editorCanvas = page.locator("canvas");
  await expect(editorCanvas).toBeVisible();
  const pixels = await editorCanvas.evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const at = (x: number, y: number) => [...data.slice((Math.floor(y) * canvas.width + Math.floor(x)) * 4, (Math.floor(y) * canvas.width + Math.floor(x)) * 4 + 4)];
    return { corner: at(2, 2)[3], menuArea: at(canvas.width * 0.55, canvas.height * 0.3) };
  });
  expect(pixels.corner).toBe(0);
  expect(pixels.menuArea).toEqual([15, 118, 110, 255]);
});

test("reports a screenshot capture failure instead of leaving a dead button", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: {
        runtime: {
          lastError: undefined,
          sendMessage: (_message: unknown, callback: (response: { error: string }) => void) => {
            callback({ error: "Capture unavailable" });
          },
        },
      },
    });
  });

  await openViewportActions(page);
  await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Screenshot and annotate" }).click();
  await expect(page.getByRole("alert")).toHaveText("Capture unavailable");
});

test("keeps favorite controls separate from device selection buttons", async ({ page }) => {
  await revealControls(page);
  await page.getByTestId("device-switcher-button").first().click();

  const selection = page.locator('button[title="Apple iPhone 17"]');
  await expect(selection).toBeVisible();
  await expect(selection.locator("button, [role=button]")).toHaveCount(0);
  await expect(selection.locator("xpath=..").getByRole("button", { name: /favorites/ })).toHaveCount(1);

  await selection.locator("xpath=..").getByRole("button", { name: /favorites/ }).click();
  // Starring keeps keyboard focus on the star that was pressed.
  await expect(page.locator("[data-device-favorite]:focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("device-switcher-panel")).toHaveCount(0);
  await expect(page.getByTestId("device-switcher-button").first()).toBeFocused();
  await page.getByTestId("device-switcher-button").first().click();

  await page.getByRole("textbox", { name: "Search name, OS, type, or size" }).fill("Fold7 unfolded");
  await expect(page.locator('button[title="Samsung Galaxy Z Fold7 (unfolded)"]')).toBeVisible();
});

test("discovers expanded current and rugged device families", async ({ page }) => {
  await revealControls(page);
  await page.getByTestId("device-switcher-button").first().click();
  const search = page.getByRole("textbox", { name: "Search name, OS, type, or size" });
  const tabs = page.getByRole("tablist", { name: "Device type" }).getByRole("tab");
  const chooseType = async (name: string) => {
    await tabs.filter({ hasText: name }).first().click();
    await expect(tabs.filter({ hasText: name }).first()).toHaveAttribute("aria-selected", "true");
  };

  // Seven plain tabs in one row, New last.
  const tabBoxes = await tabs.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().top));
  expect(await tabs.allTextContents()).toEqual(["All", "iOS", "Android", "Tablets", "Computers", "Other", "New"]);
  expect(new Set(tabBoxes.map(top => Math.round(top))).size).toBe(1);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");

  await chooseType("Android");
  const rowLefts = await page.locator("[data-device-pick]").evaluateAll(elements => elements.slice(0, 4).map(element => Math.round(element.getBoundingClientRect().left)));
  expect(new Set(rowLefts).size).toBe(1);

  // Every name reads in full on one line; new devices are marked on their outline.
  await chooseType("All");
  const clipped = await page.locator("[data-device-pick]").evaluateAll(rows => rows.flatMap(row => {
    const name = row.querySelector<HTMLElement>(".truncate");
    return name && (name.scrollWidth > name.clientWidth + 0.5 || row.getBoundingClientRect().height > 40) ? [name.textContent] : [];
  }));
  expect(clipped).toEqual([]);
  await chooseType("New");
  await expect(page.locator("[data-device-pick]").first().locator("[data-device-new]")).toBeVisible();

  // Arrow keys move between types.
  await tabs.filter({ hasText: "Android" }).first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[role=tab]:focus")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[role=tab]:focus")).not.toContainText("Android");

  await chooseType("Android");
  await search.fill("XCover7 Pro");
  await expect(page.locator('button[title="Samsung Galaxy XCover7 Pro"]')).toBeVisible();

  await search.fill("");
  await chooseType("Tablets");
  await search.fill("iPad Pro 13 M4");
  await expect(page.locator('button[title="Apple iPad Pro 13-inch (M4)"]')).toBeVisible();

  await search.fill("");
  await chooseType("Computers");
  await search.fill("MacBook Air 13 inch");
  await expect(page.locator('button[title="Apple MacBook Air 13 inch"]')).toBeVisible();
});

test("renders every reported problem device with its verified viewport inside the frame", async ({ page }) => {
  test.setTimeout(60_000);
  const reportedDevices = [
    ["iPhone 11 Pro", "Apple iPhone 11 Pro", "apple-iphone-11-pro", 375, 812],
    ["iPhone 11 Pro Max", "Apple iPhone 11 Pro Max", "apple-iphone-11-pro-max", 414, 896],
    ["iPhone 17 Pro Max", "Apple iPhone 17 Pro Max (2025)", "apple-iphone-17-pro-max-2025", 440, 956],
    ["Huawei P30 Pro", "Huawei P30 Pro", "huawei-p30-pro", 360, 780],
    ["Galaxy S21 Ultra", "Samsung Galaxy S21 Ultra", "samsung-galaxy-s21-ultra", 360, 800],
    ["iPhone 15 Pro", "Apple iPhone 15 Pro", "apple-iphone-15-pro-2023", 393, 852],
    ["Duo", "Apple iPhone Duo (folded)", "apple-iphone-duo-folded-2026", 466, 678],
    ["Duo", "Apple iPhone Duo (unfolded)", "apple-iphone-duo-unfolded-2026", 890, 626],
    ["Pixel 10a", "Google Pixel 10a", "google-pixel-10a-2026", 412, 924],
    ["Pixel 8", "Google Pixel 8", "google-pixel-8", 412, 916],
    ["Pixel 6 Pro", "Google Pixel 6 Pro", "google-pixel-6-pro", 412, 892],
    ["Zebra MC330", "Zebra MC330", "zebra-mc330", 480, 800],
    ["Find X3 Pro", "OPPO Find X3 Pro", "oppo-find-x3-pro", 360, 804],
    ["Galaxy A12", "Samsung Galaxy A12", "samsung-galaxy-a12-2021", 360, 800],
    ["Watch", "Apple Watch Series 12 (46mm)", "apple-watch-series-12-46mm", 208, 248],
    ["Watch", "Apple Watch Ultra 4 (49mm)", "apple-watch-ultra-4", 211, 257],
    ["iPad Mini", "Apple iPad Mini (6th Gen)", "apple-ipad-mini-6", 744, 1133],
    ["Kiosk", "Self-service Kiosk", "self-service-kiosk", 1080, 1920],
    ["Sonoff", "Sonoff Nspanel Pro", "sonoff-nspanel-pro", 480, 480],
    ["Pixel 10 Pro XL", "Google Pixel 10 Pro XL", "google-pixel-10-pro-xl-2025", 448, 997],
    ["Motorola Edge 60 Pro", "Motorola Edge 60 Pro", "motorola-edge-60-pro-2025", 407, 904],
    ["XCover7 Pro", "Samsung Galaxy XCover7 Pro", "samsung-galaxy-xcover7-pro-2025", 360, 803],
    ["Galaxy Z Flip7", "Samsung Galaxy Z Flip7", "samsung-galaxy-z-flip7-2025", 360, 840],
    ["Galaxy Z Fold7", "Samsung Galaxy Z Fold7 (unfolded)", "samsung-galaxy-z-fold7-unfolded-2025", 787, 874],
    ["OnePlus Nord 2", "OnePlus Nord 2", "oneplus-nord-2", 412, 915],
    ["MacBook Pro 14", "Apple MacBook Pro 14-inch (M5)", "apple-macbook-pro-14-m5-2025", 1512, 982],
    ["Modern Laptop 15", "Modern Laptop 15 inch", "modern-laptop-15", 1440, 900],
    ["Surface", "Microsoft Surface Laptop 13.8-inch (8th Edition)", "microsoft-surface-laptop-8-13-8-2026", 1152, 768],
    ["iPhone 16e", "Apple iPhone 16e", "apple-iphone-16e-2025", 390, 844],
    ["iPhone 16 Pro", "Apple iPhone 16 Pro", "apple-iphone-16-pro-2024", 402, 874],
  ] as const;

  const slot = page.locator("[data-preview-slot-id]").first();
  for (const [query, name, id, width, height] of reportedDevices) {
    if (id === "self-service-kiosk" || id === "sonoff-nspanel-pro") {
      // Special hardware is classified as custom and omitted from the picker.
      // Exercise its saved-session rendering without changing that behavior.
      await page.evaluate((deviceId) => {
        const session = JSON.parse(localStorage.getItem("mdvSimulatorSession")!);
        Object.assign(session.slots[0], { deviceId, orientation: "portrait" });
        localStorage.setItem("mdvSimulatorSession", JSON.stringify(session));
      }, id);
      await page.reload();
    } else {
      await switchDevice(page, query, `button[title="${name}"]`);
    }

    const frame = slot.locator(`[data-device-frame="${id}"]`);
    const screen = slot.locator(`[data-device-screen="${id}"]`);
    await expect(frame, `${name} frame`).toBeVisible();
    await expect(screen, `${name} screen`).toBeVisible();
    await expect(slot.locator("[data-device-caption]")).toHaveAttribute("title", new RegExp(`${width}×${height}$`));
    await expectScreenSize(screen, width, height);

    const frameBox = await frame.boundingBox();
    const screenBox = await screen.boundingBox();
    expect(frameBox, `${name} frame bounds`).not.toBeNull();
    expect(screenBox, `${name} screen bounds`).not.toBeNull();
    expect(screenBox!.x, `${name} screen left`).toBeGreaterThanOrEqual(frameBox!.x - 1);
    expect(screenBox!.y, `${name} screen top`).toBeGreaterThanOrEqual(frameBox!.y - 1);
    expect(screenBox!.x + screenBox!.width, `${name} screen right`).toBeLessThanOrEqual(frameBox!.x + frameBox!.width + 1);
    expect(screenBox!.y + screenBox!.height, `${name} screen bottom`).toBeLessThanOrEqual(frameBox!.y + frameBox!.height + 1);
    if (id === "oppo-find-x3-pro") {
      // The photographed lens ends at cropped source x=114 in a 741px frame.
      // Keep the clock to its right instead of letting the frame cover "9:41".
      const clockBox = await screen.getByText("9:41", { exact: true }).boundingBox();
      expect(clockBox).not.toBeNull();
      expect(clockBox!.x).toBeGreaterThan(frameBox!.x + frameBox!.width * 114 / 741 + 2);
    }
    if (id.startsWith("apple-watch-") || id === "motorola-edge-60-pro-2025") {
      const contentBox = await screen.locator("[data-device-logical-screen]").boundingBox();
      expect(contentBox).not.toBeNull();
      // These measured openings must fit the logical content without visible
      // letterboxing; the old Motorola cut left extra space above and below it.
      expect(Math.abs(contentBox!.x - screenBox!.x)).toBeLessThan(1);
      expect(Math.abs(contentBox!.y - screenBox!.y)).toBeLessThan(1);
      expect(Math.abs(contentBox!.width - screenBox!.width)).toBeLessThan(1);
      expect(Math.abs(contentBox!.height - screenBox!.height)).toBeLessThan(1);
    }
  }
});

test("keeps the Galaxy Z Flip7 camera hole inside the display in both orientations", async ({ page }) => {
  await switchDevice(page, "Galaxy Z Flip7", 'button[title="Samsung Galaxy Z Flip7"]');

  const slot = page.locator("[data-preview-slot-id]").first();
  const frame = slot.locator('[data-device-frame="samsung-galaxy-z-flip7-2025"]');
  const screen = slot.locator('[data-device-screen="samsung-galaxy-z-flip7-2025"]');
  const expectScreenInsideFrame = async () => {
    const frameBox = await frame.boundingBox();
    const screenBox = await screen.boundingBox();
    expect(frameBox).not.toBeNull();
    expect(screenBox).not.toBeNull();
    expect(screenBox!.x).toBeGreaterThanOrEqual(frameBox!.x - 1);
    expect(screenBox!.y).toBeGreaterThanOrEqual(frameBox!.y - 1);
    expect(screenBox!.x + screenBox!.width).toBeLessThanOrEqual(frameBox!.x + frameBox!.width + 1);
    expect(screenBox!.y + screenBox!.height).toBeLessThanOrEqual(frameBox!.y + frameBox!.height + 1);
  };

  await expect(screen).toHaveCSS("clip-path", /path\(/);
  await expectScreenInsideFrame();
  await revealControls(page);
  await page.getByRole("button", { name: "Rotate" }).first().click();
  await expect(slot.locator("[data-device-caption]")).toHaveAttribute("title", /840×360$/);
  await expect(screen).toHaveCSS("clip-path", /path\(/);
  await expectScreenInsideFrame();
});

test("keeps the Pixel 10a display and Android status row balanced inside its frame", async ({ page }) => {
  await switchDevice(page, "Pixel 10a", 'button[title="Google Pixel 10a"]');

  const slot = page.locator("[data-preview-slot-id]").first();
  const frame = slot.locator('[data-device-frame="google-pixel-10a-2026"]');
  const screen = slot.locator('[data-device-screen="google-pixel-10a-2026"]');
  const time = slot.getByText("9:41", { exact: true });
  await expect(frame).toBeVisible();
  await expect(screen).toBeVisible();
  await expect(time).toBeVisible();

  const frameBox = await frame.boundingBox();
  const screenBox = await screen.boundingBox();
  const timeBox = await time.boundingBox();
  expect(frameBox).not.toBeNull();
  expect(screenBox).not.toBeNull();
  expect(timeBox).not.toBeNull();

  const leftInset = screenBox!.x - frameBox!.x;
  const rightInset = frameBox!.x + frameBox!.width - screenBox!.x - screenBox!.width;
  const topInset = screenBox!.y - frameBox!.y;
  const bottomInset = frameBox!.y + frameBox!.height - screenBox!.y - screenBox!.height;
  expect(Math.abs(leftInset - rightInset)).toBeLessThanOrEqual(3);
  expect(Math.abs(topInset - bottomInset)).toBeLessThanOrEqual(3);
  expect(timeBox!.x).toBeGreaterThanOrEqual(screenBox!.x);
  expect(timeBox!.y).toBeGreaterThanOrEqual(screenBox!.y);
  expect(timeBox!.x + timeBox!.width).toBeLessThanOrEqual(screenBox!.x + screenBox!.width);
  expect(timeBox!.y + timeBox!.height).toBeLessThanOrEqual(screenBox!.y + screenBox!.height);
});

test("aligns the iPhone 17e Liquid Glass header color with its notch opening", async ({ page }) => {
  await switchDevice(page, "iPhone 17e", 'button[title="Apple iPhone 17e"]');

  const slot = page.locator("[data-preview-slot-id]").first();
  const frame = slot.locator('[data-device-frame="apple-iphone-17e-2026"]');
  const screen = slot.locator('[data-device-screen="apple-iphone-17e-2026"]');
  const topSurface = slot.locator('[data-ios-top-surface="apple-iphone-17e-2026"]');
  await expect(frame).toBeVisible();
  await expect(screen).toBeVisible();
  await expect(topSurface).toBeVisible();

  const preview = slot.locator("iframe");
  const frameName = await preview.getAttribute("name");
  const slotId = frameName?.replace("mdv-mobile-preview-", "");
  expect(slotId).toBeTruthy();
  const previewHandle = await preview.elementHandle();
  const previewFrame = await previewHandle?.contentFrame();
  expect(previewFrame).not.toBeNull();
  await previewFrame!.evaluate((currentSlotId) => {
    window.parent.postMessage({
      type: "MDV_PAGE_SURFACE_COLORS",
      slotId: currentSlotId,
      topColor: "rgb(18, 96, 180)",
      bottomColor: "rgb(240, 240, 242)",
      topIsDark: true,
      bottomIsDark: false,
    }, "*");
  }, slotId!);

  await expect(topSurface).toHaveCSS("background-color", "rgb(18, 96, 180)");
  const screenBox = await screen.boundingBox();
  const surfaceBox = await topSurface.boundingBox();
  expect(screenBox).not.toBeNull();
  expect(surfaceBox).not.toBeNull();
  expect(Math.abs(surfaceBox!.x - screenBox!.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(surfaceBox!.width - screenBox!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(surfaceBox!.y - screenBox!.y)).toBeLessThanOrEqual(1);
});

for (const [name, fixture, color, narrow] of [
  ["an inner layer (Wix)", "painted-layer-header.html", "rgb(255, 246, 242)", (doc: Document) => { (doc.querySelector("header .bg") as HTMLElement).style.width = "50%"; }],
  ["a ::before layer (Shopify themes)", "pseudo-layer-header.html", "rgb(255, 255, 255)", (doc: Document) => { doc.head.insertAdjacentHTML("beforeend", "<style>header::before{right:50%!important}</style>"); }],
] as const) {
  test(`seals pinned headers painted by ${name}`, async ({ page }) => {
    await page.locator("[data-preview-slot-id]").first().waitFor();
    await page.evaluate((fixture) => {
      const url = `${location.origin}/tests/e2e/fixtures/${fixture}`;
      localStorage.setItem("mdvSimulatorSession", JSON.stringify({
        slots: ["apple-iphone-18-pro-2026", "apple-iphone-duo-folded-2026"].map((deviceId, i) => ({
          id: `layer-${i}`, deviceId, url, orientation: "portrait", zoom: .86, zoomMode: "custom", reloadToken: 0, showFrame: true,
        })),
        activeSlotId: "layer-0", display: { scrollSync: false, navigationSync: false, darkMode: false, previewStyle: "device" },
      }));
    }, fixture);
    await page.goto("/");
    const cards = page.locator("[data-preview-slot-id]");
    await expect(cards).toHaveCount(2);
    for (const card of await cards.all()) {
      const top = card.locator('[data-preview-edge="top"]');
      const frame = await (await card.locator("iframe").elementHandle())!.contentFrame();
      await frame!.evaluate(() => window.scrollTo(0, 400));
      // The pinned header itself is transparent; the full-width layer that paints it seals the edge.
      await expect(top).toHaveCSS("background-color", color);
      // A layer that does not span the edge is not treated as the header surface.
      await frame!.evaluate(`(${narrow.toString()})(document); window.scrollBy(0, 1);`);
      await expect(top).toHaveCount(0);
    }
  });
}

test("seals translucent pinned headers on the new iPhones without sealing transparent or scrolling content", async ({ page }) => {
  await page.locator("[data-preview-slot-id]").first().waitFor();
  await page.evaluate(() => {
    const url = `${location.origin}/tests/e2e/fixtures/translucent.html`;
    localStorage.setItem("mdvSimulatorSession", JSON.stringify({
      slots: ["apple-iphone-18-pro-2026", "apple-iphone-18-pro-max-2026", "apple-iphone-duo-folded-2026", "apple-iphone-duo-unfolded-2026"].map((deviceId, i) => ({
        id: `glass-${i}`, deviceId, url, orientation: "portrait", zoom: .58, zoomMode: "fit", reloadToken: 0, showFrame: true,
      })),
      activeSlotId: "glass-0", display: { scrollSync: false, navigationSync: false, darkMode: false, previewStyle: "device" },
    }));
  });
  await page.goto("/");
  const cards = page.locator("[data-preview-slot-id]");
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    const top = card.locator('[data-preview-edge="top"]');
    const bottom = card.locator('[data-preview-edge="bottom"]');
    await expect(top).toHaveCSS("background-color", "rgb(3, 7, 18)");
    await expect(bottom).toHaveCSS("background-color", "rgb(3, 7, 18)");
    const frame = await (await card.locator("iframe").elementHandle())!.contentFrame();
    await frame!.evaluate(() => window.scrollTo(0, 130));
    await expect(top).toHaveCSS("background-color", "rgb(3, 7, 18)");
    await frame!.getByPlaceholder("Search demo").fill("header stays interactive");
    await expect(frame!.getByPlaceholder("Search demo")).toHaveValue("header stays interactive");

    await frame!.evaluate(() => { document.querySelector("header")!.style.backgroundColor = "rgb(3 7 18 / .5)"; });
    await expect(top).toHaveCount(0);
    await frame!.evaluate(() => { document.querySelector("header")!.style.backgroundColor = "rgb(3 7 18 / .95)"; });
    await expect(top).toHaveCount(1);
    await frame!.evaluate(() => { document.querySelector("header")!.style.position = "static"; });
    await expect(top).toHaveCount(0);
  }
});

for (const model of ["iPhone 18 Pro", "iPhone 18 Pro Max"]) {
  test(`${model} follows page surface colors through scrolling and rotation`, async ({ page }) => {
    await switchDevice(page, model, `button[title="Apple ${model}"]`);
    const slot = page.locator("[data-preview-slot-id]").first();
    const iframe = slot.locator("iframe");
    const top = slot.locator("[data-ios-top-surface]");
    const bottom = slot.locator("[data-ios-bottom-surface]");
    const address = slot.locator('[data-browser-control="bottom-address"]');

    for (let rotation = 0; rotation < 2; rotation++) {
      if (rotation) {
        await revealControls(page);
        await slot.getByRole("button", { name: "Rotate", exact: true }).click();
      }
      const embedded = await (await iframe.elementHandle())!.contentFrame();
      // Exercise the real iframe-to-preview message boundary. Swap light/dark
      // edges while scrolling so neither chrome surface can use the shell theme.
      for (const collapsed of [false, true]) {
        const colors = collapsed
          ? { topColor: "rgb(242, 231, 218)", bottomColor: "rgb(92, 24, 47)", topIsDark: false, bottomIsDark: true }
          : { topColor: "rgb(18, 96, 180)", bottomColor: "rgb(240, 240, 242)", topIsDark: true, bottomIsDark: false };
        await embedded!.evaluate(({ colors, collapsed }) => {
          const slotId = window.name.replace(/^mdv-(?:mobile-)?preview-/, "");
          parent.postMessage({ type: "MDV_PAGE_SURFACE_COLORS", slotId, ...colors, viewportFit: "cover" }, "*");
          parent.postMessage({ type: "MDV_BROWSER_SCROLL", slotId, scrollTop: collapsed ? 800 : 0, deltaTop: collapsed ? 40 : -40 }, "*");
        }, { colors, collapsed });
        await expect(top).toHaveCSS("background-color", colors.topColor);
        await expect(bottom).toHaveCSS("background-color", colors.bottomColor);
        await expect(iframe).toHaveCSS("background-color", colors.topColor);
        await expect(address).toHaveCSS("color", collapsed ? "rgb(243, 244, 246)" : "rgb(38, 49, 66)");
        await expect(slot.locator("[data-safari-style]")).toHaveAttribute("data-browser-collapsed", String(collapsed));
        // A scrolling accent can tint the browser but must not paint a stripe
        // over the page. Only opaque pinned page edges may get seam guards.
        await expect(slot.locator("[data-preview-edge]")).toHaveCount(0);
        const bounds = await slot.evaluate(el => {
          const content = el.querySelector("iframe")!.getBoundingClientRect();
          const header = el.querySelector("[data-ios-top-surface]")!.getBoundingClientRect();
          const footer = el.querySelector("[data-ios-bottom-surface]")!.getBoundingClientRect();
          return { topGap: content.top - header.bottom, bottomGap: footer.top - content.bottom };
        });
        expect(Math.abs(bounds.topGap)).toBeLessThan(1);
        expect(Math.abs(bounds.bottomGap)).toBeLessThan(1);
        if (!rotation) {
          const clock = slot.locator("[data-status-clock]");
          if (collapsed) await expect(clock).not.toHaveCSS("color", "rgb(255, 255, 255)");
          else await expect(clock).toHaveCSS("color", "rgb(255, 255, 255)");
        }
        await toggleTheme(page);
        await expect(top).toHaveCSS("background-color", colors.topColor);
        await expect(bottom).toHaveCSS("background-color", colors.bottomColor);
      }
    }
  });
}

test("keeps the Modern Laptop display below the webcam and uses Windows browser controls", async ({ page }) => {
  await switchDevice(page, "Modern Laptop 15", 'button[title="Modern Laptop 15 inch"]');

  const slot = page.locator("[data-preview-slot-id]").first();
  const frame = slot.locator('[data-device-frame="modern-laptop-15"]');
  const screen = slot.locator('[data-device-screen="modern-laptop-15"]');
  await expect(frame).toBeVisible();
  await expect(screen).toBeVisible();
  await expect(slot.locator('[data-desktop-chrome="windows"]')).toBeVisible();
  await expect(slot.getByRole("button", { name: "Rotate" })).toHaveCount(0);

  const frameBox = await frame.boundingBox();
  const screenBox = await screen.boundingBox();
  expect(frameBox).not.toBeNull();
  expect(screenBox).not.toBeNull();
  expect(screenBox!.x).toBeGreaterThan(frameBox!.x);
  expect(screenBox!.y).toBeGreaterThan(frameBox!.y);
  expect(screenBox!.x + screenBox!.width).toBeLessThan(frameBox!.x + frameBox!.width);
  expect(screenBox!.y + screenBox!.height).toBeLessThan(frameBox!.y + frameBox!.height);
});

test("keeps native-landscape foldables and their hardware inside the preview canvas", async ({ page }) => {
  await switchDevice(page, "Fold8", 'button[title="Samsung Galaxy Z Fold8 (unfolded)"]');

  const frame = page.locator('[data-device-frame="samsung-galaxy-z-fold8-unfolded-2026"]');
  const screen = page.locator('[data-device-screen="samsung-galaxy-z-fold8-unfolded-2026"]');
  await expect(frame).toBeVisible();
  await expect(screen).toBeVisible();
  await expect(screen).toHaveCSS("clip-path", /path\(/);

  const frameBox = await frame.boundingBox();
  const canvasBox = await frame.locator("xpath=ancestor::*[@data-design-overlay-surface]").boundingBox();
  expect(frameBox).not.toBeNull();
  expect(canvasBox).not.toBeNull();
  expect(frameBox!.x).toBeGreaterThanOrEqual(canvasBox!.x - 1);
  expect(frameBox!.y).toBeGreaterThanOrEqual(canvasBox!.y - 1);
  expect(frameBox!.x + frameBox!.width).toBeLessThanOrEqual(canvasBox!.x + canvasBox!.width + 1);
  expect(frameBox!.y + frameBox!.height).toBeLessThanOrEqual(canvasBox!.y + canvasBox!.height + 1);
});

test("runs Safari on the unfolded Duo with one top bar in either orientation, as on an iPad", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  await switchDevice(page, "iPhone Duo", 'button[title="Apple iPhone Duo (unfolded)"]');
  for (let rotation = 0; rotation < 2; rotation++) {
    if (rotation) {
      await revealControls(page);
      await slot.getByRole("button", { name: "Rotate", exact: true }).click();
    }
    const bar = slot.locator('[data-safari-style="duo-top"] [data-browser-control="top-address"]');
    await expect(bar).toBeVisible();
    await expect(slot.locator('[data-browser-control="side-toolbar"], [data-browser-control="bottom-address"], [data-browser-control="compact-address"], [data-duo-side-surface]')).toHaveCount(0);
    for (const group of ["back", "bookmarks", "address", "tabs"]) await expect(bar.locator(`[data-duo-glass-group="${group}"]`)).toBeVisible();
    await expect(bar.locator('[data-browser-control="duo-status"]')).toBeVisible();
    // The page keeps the whole width under the bar and does not move when the page scrolls.
    const iframe = slot.locator("iframe");
    const pageBox = (await iframe.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    const screenBox = (await slot.locator("[data-device-logical-screen]").boundingBox())!;
    expect(pageBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
    expect(Math.abs(pageBox.width - screenBox.width)).toBeLessThan(2);
    const embedded = await (await iframe.elementHandle())!.contentFrame();
    await embedded!.evaluate(() => {
      parent.postMessage({ type: "MDV_BROWSER_SCROLL", slotId: window.name.replace(/^mdv-(?:mobile-)?preview-/, ""), scrollTop: 800, deltaTop: 40 }, "*");
    });
    await page.waitForTimeout(300);
    expect(await bar.boundingBox()).toEqual(barBox);
    expect(await iframe.boundingBox()).toEqual(pageBox);
  }
});

test("resizes Duo side controls with the address bar without moving their anchors or covering the page", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  for (const posture of ["folded"]) {
    await switchDevice(page, "iPhone Duo", `button[title="Apple iPhone Duo (${posture})"]`);
    for (let rotation = 0; rotation < 2; rotation++) {
      if (rotation) {
        await revealControls(page);
        await slot.getByRole("button", { name: "Rotate", exact: true }).click();
      }
      const iframe = slot.locator("iframe");
      const expanded = slot.locator('[data-browser-control="bottom-address"]');
      const compact = slot.locator('[data-browser-control="compact-address"]');
      await expect(expanded).toBeVisible();
      await expect(slot.locator('[data-browser-control="bottom-toolbar"]')).toHaveCount(0);
      // Glass is local to floating controls, never a full screen-edge panel.
      await expect(slot.locator('[data-duo-background-extension], [data-duo-glass]')).toHaveCount(0);
      await expect(slot.locator('[data-duo-control-group="status"]')).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      const sideToolbar = slot.locator('[data-browser-control="side-toolbar"]');
      if (await sideToolbar.count()) {
        await expect(sideToolbar).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
        await expect(sideToolbar.locator('[data-duo-glass-group="back"]')).toHaveCSS("border-radius", "50%");
        await expect(sideToolbar.locator('[data-duo-glass-group="bookmarks"]')).toHaveCSS("border-radius", "50%");
        await expect(sideToolbar.locator('[data-duo-glass-group="tabs"] [data-browser-control]')).toHaveCount(2);
        const contentBox = (await iframe.boundingBox())!;
        const screenBox = (await slot.locator('[data-device-screen]').boundingBox())!;
        expect(contentBox.x + contentBox.width).toBeLessThan(screenBox.x + screenBox.width - 20);
        const controlsBox = (await sideToolbar.boundingBox())!;
        expect(controlsBox.x).toBeGreaterThanOrEqual(contentBox.x + contentBox.width);
        const upper = (await sideToolbar.locator('[data-duo-glass-group="bookmarks"]').boundingBox())!;
        const lower = (await sideToolbar.locator('[data-duo-glass-group="tabs"]').boundingBox())!;
        expect(lower.y).toBeGreaterThan(upper.y + upper.height + 10);
      }
      const addressGlass = slot.locator('[data-duo-glass-group="address"]');
      await expect(addressGlass).toHaveCSS("border-radius", "999px");
      const addressBounds = (await addressGlass.boundingBox())!;
      const expandedBounds = (await expanded.boundingBox())!;
      expect(addressBounds.width).toBeLessThan(expandedBounds.width * .9);
      expect(addressBounds.x).toBeGreaterThan(expandedBounds.x);
      const originalSize = await iframe.evaluate(el => ({ width: el.clientWidth, height: el.clientHeight }));
      const sideControls = slot.locator('[data-browser-control="side-toolbar"], [data-browser-control="duo-status"]');
      const readSidePositions = () => sideControls.evaluateAll(elements => elements.map(el => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }));
      const originalPositions = await readSidePositions();
      const embedded = await (await iframe.elementHandle())!.contentFrame();
      const sendScroll = (scrollTop: number, deltaTop: number) => embedded!.evaluate(({ scrollTop, deltaTop }) => {
        parent.postMessage({ type: "MDV_BROWSER_SCROLL", slotId: window.name.replace(/^mdv-(?:mobile-)?preview-/, ""), scrollTop, deltaTop }, "*");
      }, { scrollTop, deltaTop });
      const expectSideSize = async (small: boolean) => {
        if (!(await sideToolbar.count())) return;
        await expect(sideToolbar).toHaveAttribute("data-controls-size", small ? "compact" : "expanded");
        for (const group of ["back", "bookmarks", "tabs"]) {
          const control = sideToolbar.locator(`[data-duo-glass-group="${group}"]`);
          await expect(control).toHaveCSS("transform", small ? "matrix(0.7, 0, 0, 0.7, 0, 0)" : "matrix(1, 0, 0, 1, 0, 0)");
          await expect(control).toHaveCSS("opacity", "1");
        }
        await expect(slot.locator('[data-browser-control="duo-status"]')).toBeVisible();
      };
      await sendScroll(800, 40);
      await expectSideSize(true);
      await expect(compact).toBeVisible();
      await expect(expanded).toHaveCount(0);
      await expect(slot.locator('[data-duo-glass="right"]')).toHaveCount(0);
      const compactSize = await iframe.evaluate(el => ({ width: el.clientWidth, height: el.clientHeight }));
      expect(compactSize.width).toBe(originalSize.width);
      expect(compactSize.height).toBeGreaterThan(originalSize.height);
      expect(await readSidePositions()).toEqual(originalPositions);
      const pageBox = (await iframe.boundingBox())!;
      const barBox = (await compact.boundingBox())!;
      expect(barBox.y).toBeGreaterThanOrEqual(pageBox.y + pageBox.height - 1);
      await sendScroll(800, 0);
      // Stopping longer than the former idle timer and tiny direction changes
      // must keep the side actions in the same compact state as the address.
      await page.waitForTimeout(450);
      await sendScroll(801, 1);
      await sendScroll(800, -1);
      await expect(compact).toBeVisible();
      await expectSideSize(true);
      // Rapid reversals interrupt the visual transition, not the shared state.
      await sendScroll(760, -40);
      await sendScroll(840, 40);
      await expectSideSize(true);
      await sendScroll(760, -40);
      await expectSideSize(false);
      await expect(expanded).toBeVisible();
      await expect(compact).toHaveCount(0);
      await expect(slot.locator('[data-browser-control="bottom-toolbar"]')).toHaveCount(0);
      expect(await iframe.evaluate(el => ({ width: el.clientWidth, height: el.clientHeight }))).toEqual(originalSize);
      expect(await readSidePositions()).toEqual(originalPositions);
      if (await sideToolbar.count()) {
        let previousTint = "";
        for (const dark of [true, false]) {
          const bottomColor = dark ? "rgb(24, 35, 65)" : "rgb(226, 238, 220)";
          await embedded!.evaluate(({ bottomColor, dark }) => {
            parent.postMessage({ type: "MDV_PAGE_SURFACE_COLORS", slotId: window.name.replace(/^mdv-(?:mobile-)?preview-/, ""),
              topColor: dark ? "rgb(245, 245, 245)" : "rgb(20, 20, 20)", topIsDark: !dark,
              bottomColor, bottomIsDark: dark }, "*");
          }, { bottomColor, dark });
          await expect(slot.locator('[data-ios-bottom-surface]')).toHaveCSS("background-color", bottomColor);
          const tint = await addressGlass.evaluate(el => getComputedStyle(el).backgroundColor);
          expect(tint).not.toBe(previousTint);
          previousTint = tint;
          for (const group of ["back", "bookmarks", "tabs"]) {
            await expect(sideToolbar.locator(`[data-duo-glass-group="${group}"]`)).toHaveCSS("background-color", tint);
            await expect(sideToolbar.locator(`[data-duo-glass-group="${group}"]`)).toHaveCSS("color", dark ? "rgb(243, 244, 246)" : "rgb(38, 49, 66)");
          }
        }
      }
    }
  }
});

test("continues Duo page sections into the right gutter and adapts control contrast", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  for (const posture of ["folded", "unfolded"]) {
    await switchDevice(page, "iPhone Duo", `button[title="Apple iPhone Duo (${posture})"]`);
    for (let rotation = 0; rotation < 2; rotation++) {
      if (rotation) {
        await revealControls(page);
        await slot.getByRole("button", { name: "Rotate", exact: true }).click();
      }
      if (!(await slot.locator('[data-browser-control="side-toolbar"]').count())) continue;
      const iframe = slot.locator("iframe");
      const embedded = await (await iframe.elementHandle())!.contentFrame();
      await embedded!.goto(new URL("/tests/e2e/fixtures/duo-surfaces.html", page.url()).href);
      const surface = slot.locator("[data-duo-side-surface]");
      await expect(surface).toHaveCSS("background-image", /rgb\(241, 245, 249\)/);
      const readLightBoundary = () => surface.evaluate(el => {
        const match = (el as HTMLElement).style.backgroundImage.match(/rgb\(241, 245, 249\) ([\d.]+)%/);
        return match ? Number(match[1]) / 100 * el.clientHeight : -1;
      });
      await expect.poll(async () => Math.abs(await readLightBoundary() - 300)).toBeLessThan(1);
      const back = slot.locator('[data-duo-glass-group="back"]');
      const tabs = slot.locator('[data-duo-glass-group="tabs"]');
      await expect(back).toHaveCSS("color", "rgb(243, 244, 246)");
      await expect(tabs).toHaveCSS("color", "rgb(38, 49, 66)");
      await embedded!.evaluate(() => window.scrollTo(0, 260));
      // The pinned header stays dark; the light section starts just below it.
      await expect.poll(async () => Math.abs(await readLightBoundary() - 76)).toBeLessThan(1);
      await expect(back).toHaveCSS("color", "rgb(38, 49, 66)");
      await expect(tabs).toHaveCSS("color", "rgb(38, 49, 66)");
      const bodyWidth = await iframe.evaluate(el => el.clientWidth);
      await embedded!.evaluate(() => window.scrollTo(0, 220));
      await expect(slot.locator('[data-browser-control="bottom-address"]')).toBeVisible();
      expect(await iframe.evaluate(el => el.clientWidth)).toBe(bodyWidth);
    }
  }
});

test("does not report standalone previews as blocked when no extension bridge is present", async ({ page }) => {
  await expect(page.locator("iframe").first()).toBeVisible();
  await page.waitForTimeout(6200);
  await expect(page.getByText("This site blocks iframe preview.")).toHaveCount(0);
  await expect(page.locator("iframe").first()).toBeVisible();
  await page.addInitScript(() => {
    const registered = window as Window & { previewMessages?: string[] };
    registered.previewMessages = [];
    window.addEventListener("message", event => {
      if (event.source === window.parent && typeof event.data?.type === "string") registered.previewMessages!.push(event.data.type);
    });
  });
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Sync scrolling and pages" }).click();
  await page.locator("[data-main-toolbar]").getByRole("switch", { name: "Scroll and type together", exact: true }).check();
  const slot = page.locator("[data-preview-slot-id]").first();
  const original = await (await slot.locator("iframe").elementHandle())!.contentFrame();
  await original!.evaluate(() => window.parent.postMessage({
    type: "MDV_PREVIEW_BLOCKED_OR_UNAVAILABLE", slotId: window.name.replace(/^mdv-(?:mobile-)?preview-/, ""),
  }, "*"));
  await expect(slot.getByText("This site blocks iframe preview.")).toBeVisible();
  await page.keyboard.press("Escape");
  await revealControls(page);
  await slot.getByRole("button", { name: "Reload preview", exact: true }).first().click();
  await expect(slot.locator("iframe")).toBeVisible();
  const reloaded = await (await slot.locator("iframe").elementHandle())!.contentFrame();
  await expect.poll(() => reloaded!.evaluate(() => (window as Window & { previewMessages?: string[] }).previewMessages ?? [])).toContain("MDV_SCROLL_SYNC_ENABLE");
});

test("uses focus mode as a clean canvas without reloading previews", async ({ page }) => {
  const deviceCount = await page.locator("[data-preview-slot-id]").count();
  await expect(page.locator("[data-main-toolbar]")).toHaveCount(1);
  await expect(page.locator("[data-device-toolbar]")).toHaveCount(deviceCount);

  const originalFrame = await (await page.locator("iframe").first().elementHandle())!.contentFrame();
  const token = await originalFrame!.evaluate(() => {
    (window as Window & { continuity?: string }).continuity = "view-only-draft";
    return (window as Window & { continuity?: string }).continuity;
  });
  await page.getByRole("button", { name: "Hide controls", exact: true }).click();

  await expect(page.locator("[data-main-toolbar]")).toHaveCount(0);
  await expect(page.locator("[data-device-toolbar]")).toHaveCount(0);
  await expect(page.locator("[data-device-caption]")).toHaveCount(deviceCount);
  await expect(page.getByRole("separator", { name: "Resize adjacent viewports" })).toHaveCount(0);
  await expect(page.getByRole("toolbar", { name: "Focus mode controls" })).toBeAttached();

  const exit = page.locator("[data-exit-view-only]");
  await expect(page.getByRole("button", { name: "One", exact: true })).toBeHidden();
  await exit.hover();
  await page.getByRole("button", { name: "One", exact: true }).click();
  await expect(page.locator("[data-preview-slot-id]:visible")).toHaveCount(1);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("[data-preview-slot-id]:visible")).toHaveCount(deviceCount);

  await page.mouse.move(page.viewportSize()!.width / 2, 8);
  await expect(page.getByRole("button", { name: "All", exact: true })).toBeHidden();
  await expect(exit).toBeVisible();

  await page.keyboard.press("Escape");
  await expect.poll(() => originalFrame!.evaluate(() => (window as Window & { continuity?: string }).continuity)).toBe(token);
  await expect(page.locator("[data-main-toolbar]")).toHaveCount(1);
  await expect(page.locator("[data-device-toolbar]")).toHaveCount(deviceCount);
});

test("builds an actionable AI fix prompt with optional context", async ({ page }) => {
  // The fix prompt is one of the tools in Problems.
  await page.locator("[data-main-toolbar]").getByRole("button", { name: /^Problems/ }).click();
  await page.getByRole("button", { name: "Write a fix prompt", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Fix prompt" });
  await expect(dialog.getByRole("heading", { name: "Fix prompt" })).toBeVisible();

  const copy = dialog.getByRole("button", { name: "Copy prompt" });
  await expect(copy).toBeEnabled();
  await dialog.getByLabel("What's wrong?").fill("Navigation overlaps the hero");
  await dialog.getByRole("button", { name: /More details/ }).click();
  await dialog.getByLabel("Reproduction steps").fill("Open the page and use Pixel 10.");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();

  await expect(copy).toBeEnabled();
  const preview = dialog.getByLabel("Prompt preview");
  await expect(preview).toContainText("Inspect the existing implementation and styling conventions before editing");
  await expect(preview).toContainText("Run the relevant type, unit, and browser checks");
  await expect(preview).toContainText("Navigation overlaps the hero");
  await expect(preview).toContainText("Open the page and use Pixel 10.");
  await expect(dialog.getByRole("heading", { name: "Fix prompt" })).toHaveAttribute("title", /Nothing is sent from here/);

  const dialogBox = await dialog.boundingBox();
  const previewBox = await preview.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(previewBox).not.toBeNull();
  expect(previewBox!.x).toBeGreaterThanOrEqual(dialogBox!.x);
  expect(previewBox!.x + previewBox!.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width + 1);
});

test("shows a persistent source-tab recording indicator", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: {
        runtime: {
          lastError: undefined,
          sendMessage: (_message: unknown, callback: (response: { ok: boolean }) => void) => callback({ ok: true }),
        },
      },
    });
  });
  await page.goto("/?sourceTabId=17");
  const start = page.getByRole("button", { name: "Start developing" });
  if (await start.isVisible().catch(() => false)) await start.click();
  await dismissFirstRunGuide(page);

  await openRecordMenu(page);
  await page.getByRole("button", { name: "Record this tab" }).click();
  // The menu closes and a bar under the toolbar shows the time and how to stop.
  await expect(page.getByRole("dialog", { name: "Capture" })).toHaveCount(0);
  const bar = page.getByRole("group", { name: "Recording this tab" });
  await expect(bar).toContainText("00:0");
  await bar.getByRole("button", { name: "Stop and save video" }).click();
  await expect(bar).toHaveCount(0);
});

test("shows that a user flow is recording and how to stop it", async ({ page }) => {
  await openRecordMenu(page);
  await page.getByRole("button", { name: "Record clicks to replay" }).click();
  await expect(page.getByRole("dialog", { name: "Capture" })).toHaveCount(0);
  // Until the first step, any device can be used.
  const bar = page.getByRole("group", { name: /^Recording clicks and typing/ });
  await expect(bar).toContainText("use any device");
  await expect(bar).toContainText("0 steps");
  await bar.getByRole("button", { name: "Stop and save", exact: true }).click();
  await expect(bar).toHaveCount(0);
});

test("reruns a saved flow without refreshing the previews", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("mdvRecordedFlow", JSON.stringify([
      { id: "step-1", kind: "input", selector: "#email", value: "person@example.com", url: "https://example.com" },
      { id: "step-2", kind: "click", selector: "#continue", url: "https://example.com" },
    ]));
  });
  await page.reload();
  const start = page.getByRole("button", { name: "Start developing" });
  if (await start.isVisible().catch(() => false)) await start.click();
  await dismissFirstRunGuide(page);

  const originalPreview = page.locator("iframe").first();
  await originalPreview.evaluate((iframe) => iframe.setAttribute("data-replay-preview", "original"));
  await openRecordMenu(page);
  await page.getByRole("button", { name: "Rerun · 2 steps", exact: true }).click();
  await page.waitForTimeout(400);

  await expect(page.locator('iframe[data-replay-preview="original"]')).toHaveCount(1);
});

test("returns a moved preview to the recorded flow start page", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("mdvRecordedFlow", JSON.stringify([
      { id: "step-1", kind: "click", selector: "#start", url: "https://example.org" },
    ]));
  });
  await page.reload();
  const start = page.getByRole("button", { name: "Start developing" });
  if (await start.isVisible().catch(() => false)) await start.click();
  await dismissFirstRunGuide(page);

  const preview = page.locator("iframe").first();
  await expect(preview).toHaveAttribute("src", "https://example.com");
  await openRecordMenu(page);
  await page.getByRole("button", { name: "Rerun · 1 steps", exact: true }).click();
  await expect(preview).toHaveAttribute("src", "https://example.org");
});

test("moves a device over another and draws the one moved on top", async ({ page }) => {
  const slots = page.locator("[data-preview-slot-id]");
  const layer = (index: number) => slots.nth(index).evaluate(slot => Number(slot.closest("[data-canvas-layer]")?.getAttribute("data-canvas-layer")));
  await revealControls(page, 0);
  const grip = slots.nth(0).locator("[data-device-enlarge]");
  const box = (await grip.boundingBox())!;
  const before = (await slots.nth(0).locator("[data-device-capture]").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + 30, { steps: 8 });
  await page.mouse.up();
  // The device crossed into its neighbour's space and is drawn above it.
  const after = (await slots.nth(0).locator("[data-device-capture]").boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(200);
  expect(await layer(0)).toBeGreaterThan(await layer(1));
  // Touching the other device brings that one forward instead.
  const frame = (await slots.nth(1).locator("[data-device-capture]").boundingBox())!;
  await page.mouse.click(frame.x + frame.width - 3, frame.y + frame.height / 2);
  expect(await layer(1)).toBeGreaterThan(await layer(0));
});

test("keeps the controls and each device's tools beside the devices, never above or over them", async ({ page }) => {
  const rail = (await page.locator("[data-main-toolbar]").boundingBox())!;
  const height = page.viewportSize()!.height;
  const devices = page.locator("[data-preview-slot-id] [data-device-capture]");
  const boxes = await Promise.all([0, 1, 2].map(async index => (await devices.nth(index).boundingBox())!));
  for (const box of boxes) {
    expect(box.x).toBeGreaterThan(rail.x + rail.width);
    expect(Math.abs(box.y + box.height - (height - 10))).toBeLessThan(2);
  }
  expect(Math.max(...boxes.map(box => box.height))).toBeGreaterThan(height * 0.85);
  for (const index of [0, 1, 2]) {
    await revealControls(page, index);
    const tools = (await page.locator("[data-preview-slot-id]").nth(index).locator("[role=toolbar]").boundingBox())!;
    const screen = (await page.locator("[data-preview-slot-id]").nth(index).locator("[data-device-logical-screen]").boundingBox())!;
    expect(tools.x + tools.width).toBeLessThanOrEqual(screen.x + 1);
    expect(tools.y).toBeGreaterThanOrEqual(0);
    expect(tools.y + tools.height).toBeLessThanOrEqual(height);
  }
  // The name shows the width; the full size is in its tooltip.
  await expect(page.locator("[data-device-caption]").first()).not.toContainText("×");
  await expect(page.locator("[data-device-caption]").first()).toContainText("402");
});

test("makes one device bigger from its chip while the others stay live beside it", async ({ page }) => {
  const nav = page.locator("[data-main-toolbar]");
  const railBox = await nav.boundingBox();
  const chips = nav.locator("[data-device-chip]");
  const laptop = page.locator("[data-preview-slot-id]").nth(2).locator("[data-device-capture]");
  const before = (await laptop.boundingBox())!;
  const originalFrame = await (await page.locator("iframe").first().elementHandle())!.contentFrame();
  await originalFrame!.evaluate(() => { (window as Window & { continuity?: string }).continuity = "kept"; });

  await chips.nth(2).click();
  await expect(chips.nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await laptop.boundingBox())!.width).toBeGreaterThan(before.width * 1.5);
  await expect(page.locator("[data-preview-slot-id]:visible")).toHaveCount(3);
  expect(await originalFrame!.evaluate(() => (window as Window & { continuity?: string }).continuity)).toBe("kept");
  expect(await nav.boundingBox()).toEqual(railBox);

  await chips.nth(2).click();
  await expect(chips.nth(2)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => Math.abs((await laptop.boundingBox())!.width - before.width)).toBeLessThan(1);
  await chips.nth(0).click();
  await expect(chips.nth(0)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(chips.nth(0)).toHaveAttribute("aria-pressed", "false");
});

test("shows one device's tools at a time, always inside the window", async ({ page }) => {
  const slots = page.locator("[data-preview-slot-id]");
  const toolbar = (index: number) => slots.nth(index).locator("[data-device-toolbar]");
  await revealControls(page, 0);
  // Moving onto the next device hands the toolbar over instead of showing two.
  await revealControls(page, 1);
  await expect(toolbar(0)).toHaveCSS("opacity", "0");
  await revealControls(page, 0);
  const grip = (await slots.nth(0).locator("[data-device-enlarge]").boundingBox())!;
  const device = (await slots.nth(0).locator("[data-device-capture]").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 40, grip.y - device.y - 300, { steps: 8 });
  await page.mouse.up();
  await revealControls(page, 0);
  const moved = (await slots.nth(0).locator("[data-device-capture]").boundingBox())!;
  const bar = (await toolbar(0).boundingBox())!;
  expect(moved.x).toBeGreaterThan(device.x);
  expect(bar.y).toBeGreaterThanOrEqual(0);
  expect(bar.y + bar.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test("keeps a moved device where it was left after a reload", async ({ page }) => {
  const slot = () => page.locator("[data-preview-slot-id]").first();
  await revealControls(page, 0);
  const grip = (await slot().locator("[data-device-enlarge]").boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 180, grip.y + 40, { steps: 8 });
  await page.mouse.up();
  const moved = (await slot().locator("[data-device-capture]").boundingBox())!;

  await page.waitForTimeout(400);
  await page.reload();
  await dismissFirstRunGuide(page);
  const restored = (await slot().locator("[data-device-capture]").boundingBox())!;
  expect(Math.abs(restored.x - moved.x)).toBeLessThan(3);
  expect(Math.abs(restored.y - moved.y)).toBeLessThan(3);
  // It is still drawn in front of the device it was moved over.
  const layer = (index: number) => page.locator("[data-preview-slot-id]").nth(index).evaluate(element => Number(element.closest("[data-canvas-layer]")?.getAttribute("data-canvas-layer")));
  expect(await layer(0)).toBeGreaterThan(await layer(1));

  // Double-clicking the device's frame returns it to its default spot, and that is kept too.
  await slot().locator("[data-device-capture]").dblclick({ position: { x: 2, y: 2 } });
  const home = (await slot().locator("[data-device-capture]").boundingBox())!;
  expect(home.x).toBeLessThan(moved.x - 100);
});

test("resizes a device by dragging its corner", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  const device = slot.locator("[data-device-capture]");
  await openViewportActions(page, 0);
  const zoom = slot.locator("[data-zoom-reset]");
  const zoomBefore = await zoom.textContent();
  await page.keyboard.press("Escape");
  const handle = slot.locator("[data-resize-handle]");
  const before = (await device.boundingBox())!;
  const corner = (await handle.boundingBox())!;
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x - 60, corner.y - 120, { steps: 8 });
  await page.mouse.up();
  const after = (await device.boundingBox())!;
  expect(after.height).toBeLessThan(before.height - 60);
  // The top-left corner stays put while the device shrinks.
  expect(Math.abs(after.x - before.x)).toBeLessThan(3);
  expect(Math.abs(after.y - before.y)).toBeLessThan(3);
  // The new size is kept as the device's zoom.
  await openViewportActions(page, 0);
  await expect(zoom).not.toHaveText(zoomBefore!);
});

test("steps through devices of the same type from the device menu", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  const caption = slot.locator("[data-device-caption]");
  await openViewportActions(page);
  const next = slot.getByTestId("next-device-button");
  const nextName = (await next.getAttribute("aria-label"))!.split(": ")[1];
  const start = await caption.textContent();

  await next.click();
  await expect(caption).toContainText(nextName.replace(/^Apple /, ""));
  await openViewportActions(page);
  await slot.getByTestId("previous-device-button").click();
  await expect(caption).toHaveText(start!);
});

test("names the controls while the pointer rests on them, without moving a device", async ({ page }) => {
  const rail = page.locator("[data-main-toolbar]");
  const device = page.locator("[data-preview-slot-id] [data-device-capture]").first();
  const before = await device.boundingBox();
  const hide = rail.getByRole("button", { name: "Hide controls", exact: true });
  await expect(rail.getByText("Hide controls", { exact: true })).toHaveCount(0);
  await hide.hover();
  await expect(rail.getByText("Hide controls", { exact: true })).toBeVisible();
  await expect(rail.getByText("iPhone 18 Pro", { exact: true })).toBeVisible();
  expect(await device.boundingBox()).toEqual(before);

  await rail.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await expect(rail.getByText("Hide controls", { exact: true })).toHaveCount(0);
  await rail.getByRole("button", { name: "Reload all", exact: true }).hover();
  await page.waitForTimeout(700);
  await expect(rail.getByText("Hide controls", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await revealControls(page, 0);
  await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Reload preview", exact: true }).hover();
  await expect(page.getByRole("tooltip").filter({ hasText: "Reload preview" })).toBeVisible();
});

test("scrolls All devices up and down only, with a scrollbar for mouse users", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  await expect(page.locator("[data-gallery-device-id]").first()).toBeVisible();
  // The cards are live pages that take the mouse wheel for themselves, so the
  // scrollbar is the sure way along for a mouse. Headless Chromium never draws
  // scrollbars, so check the style that would hide it.
  const grid = page.locator("[data-gallery-scroll]");
  const { scrollbarWidth, overflows } = await grid.evaluate(element => ({
    scrollbarWidth: getComputedStyle(element).scrollbarWidth,
    overflows: element.scrollHeight > element.clientHeight * 2 && element.scrollWidth <= element.clientWidth,
  }));
  expect(overflows).toBe(true);
  expect(scrollbarWidth).not.toBe("none");
});

test("shows All devices in rows that fill the width, and reaches every device by scrolling down", async ({ page }) => {
  const nav = page.locator("[data-all-devices-view] nav");
  const cards = page.locator("[data-gallery-device-id]");
  const scroller = page.locator("[data-gallery-scroll]");
  const boxes = () => cards.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON() as DOMRect));
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.locator("[data-all-devices-toggle]").click();
  await expect(cards.first()).toBeVisible();
  for (const [width, height] of [[1280, 680], [1600, 900], [640, 680]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => Math.max(...(await boxes()).map(box => box.right)), { message: `${width} px wide` }).toBeGreaterThan(width - 40);
    const all = await boxes();
    expect(all.every(box => box.left >= 0 && box.right <= width && box.height <= height)).toBe(true);
    const firstRow = all.filter(box => Math.abs(box.bottom - all[0].bottom) < 2);
    expect(firstRow.length).toBeGreaterThanOrEqual(width === 640 ? 2 : 4);
    expect(all.some(box => box.top > all[0].bottom && box.top < height)).toBe(true);
  }
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.mouse.move(94, 400);
  await page.mouse.wheel(0, 700);
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBeGreaterThan(400);
  await scroller.evaluate(element => element.scrollTo(0, element.scrollHeight));
  await expect(cards.last()).toBeInViewport({ ratio: 1 });
  const count = await cards.count();
  await expect(page.locator("[data-gallery-load-progress]")).toHaveText(`${count} of ${count}`);

  for (const name of [/^Tablets/, /^Laptops/, /^TVs/, /^Watches/]) {
    await nav.getByRole("button", { name }).click();
    await expect(cards.first()).toBeVisible();
    expect((await boxes()).every(box => box.left >= 0 && box.right <= 1280 && box.height <= 680)).toBe(true);
  }
});

test("keeps a device's tools on screen when its top is scrolled away", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.locator("[data-all-devices-toggle]").click();
  const card = page.locator("[data-gallery-device-id]").nth(1);
  await expect(card.locator("[data-device-capture]")).toBeVisible();
  await page.locator("[data-gallery-scroll]").evaluate(element => element.scrollTo(0, 200));
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40);
  const tools = card.locator("[data-device-toolbar]");
  await expect(tools).toHaveCSS("opacity", "1");
  await expect(tools).toBeInViewport({ ratio: 1 });
});

test("shows an enlarged All devices preview above the backdrop", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  const card = page.locator("[data-gallery-device-id]").nth(1);
  // Enlarging from the hover toolbar leaves the pointer over the card, which
  // must not keep the popup beneath the backdrop.
  await card.locator("[data-device-caption]").hover({ force: true });
  await expect(card.locator("[data-device-toolbar]")).toHaveCSS("opacity", "1");
  await card.locator("[data-device-enlarge]").click();

  const popup = page.locator("[data-gallery-expanded]");
  await expect(popup).toBeVisible();
  const box = (await popup.boundingBox())!;
  const topmost = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element?.closest("[data-gallery-expanded]") ? "popup" : element?.hasAttribute("data-gallery-backdrop") ? "backdrop" : element?.tagName;
  }, { x: box.x + box.width / 2, y: box.y + 30 });
  expect(topmost).toBe("popup");

  await popup.getByRole("button", { name: "Back to gallery" }).click();
  await expect(popup).toHaveCount(0);
});

test("moves and resizes All devices previews like workspace devices, each named without its size", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  const cards = page.locator("[data-gallery-device-id]");
  const card = cards.first();
  const device = card.locator("[data-device-capture]");
  const caption = card.locator("[data-gallery-enlarge]");
  await expect(device).toBeVisible();
  // Just the name; the size is in its tooltip.
  await expect(caption).not.toContainText("×");
  await expect(caption).toHaveAttribute("title", /\d+×\d+$/);

  await device.hover();
  const grip = card.locator("[data-device-enlarge]");
  const box = (await grip.boundingBox())!;
  const before = (await device.boundingBox())!;
  const captionBefore = (await caption.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  const after = (await device.boundingBox())!;
  expect(after.x - before.x).toBeGreaterThan(200);
  // Its name moves with it, and it stays in front of the device it now covers.
  expect((await caption.boundingBox())!.x - captionBefore.x).toBeGreaterThan(200);
  await page.mouse.move(0, 0);
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("[data-gallery-device-id]")?.getAttribute("data-gallery-device-id"),
    [after.x + after.width - 8, after.y + after.height / 2])).toBe(await card.getAttribute("data-gallery-device-id"));

  await device.hover();
  const corner = (await card.locator("[data-resize-handle]").boundingBox())!;
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x - 40, corner.y - 80, { steps: 8 });
  await page.mouse.up();
  const resized = (await device.boundingBox())!;
  expect(resized.height).toBeLessThan(after.height - 40);
  expect(Math.abs(resized.x - after.x)).toBeLessThan(3);
});

test("moves an All devices preview up over the row above it, and no further than the top", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  const card = page.locator("[data-gallery-device-id]").nth(4);
  const device = card.locator("[data-device-capture]");
  await expect(device).toBeVisible();
  await device.hover();
  const grip = (await card.locator("[data-device-enlarge]").boundingBox())!;
  const before = (await device.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y - 600, { steps: 10 });
  await page.mouse.up();
  const after = (await device.boundingBox())!;
  expect(after.y).toBeLessThan(before.y - 100);
  const scrolled = await page.locator("[data-gallery-scroll]").evaluate(element => element.scrollTop);
  expect(after.y + scrolled).toBeGreaterThanOrEqual(0);
});

test("steps through the category from the enlarged All devices preview", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  const cards = page.locator("[data-gallery-device-id]");
  const ids = await cards.evaluateAll(elements => elements.map(element => element.getAttribute("data-gallery-device-id")));
  const firstCard = cards.first();
  await firstCard.locator("[data-gallery-enlarge]").scrollIntoViewIfNeeded();
  const before = await firstCard.boundingBox();
  await firstCard.locator("[data-gallery-enlarge]").click({ force: true });

  const popup = page.locator("[data-gallery-expanded]");
  const previous = popup.getByRole("button", { name: "Previous device of this type" });
  const next = popup.getByRole("button", { name: "Next device of this type" });
  await expect(popup).toHaveAttribute("data-gallery-popup-device", ids[0]!);
  await expect(popup.getByRole("group", { name: `1 of ${ids.length}` })).toBeVisible();
  await expect(previous).toBeDisabled();
  // The enlarged device can be captured on its own, like a workspace device.
  await expect(popup.getByRole("button", { name: "Screenshot and annotate" })).toBeEnabled();
  // The device stays in the gallery behind the popup, exactly where it was.
  expect(await firstCard.boundingBox()).toEqual(before);
  await expect(firstCard.locator("[data-device-frame]")).toBeVisible();
  const popupSize = await popup.boundingBox();

  await next.click();
  await expect(popup).toHaveAttribute("data-gallery-popup-device", ids[1]!);
  // Focus follows the step button, so pressing it again keeps going.
  await expect(next).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(popup).toHaveAttribute("data-gallery-popup-device", ids[2]!);
  await expect(popup.getByRole("group", { name: `3 of ${ids.length}` })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(popup).toHaveAttribute("data-gallery-popup-device", ids[1]!);
  await expect(popup).toHaveCount(1);
  expect(await popup.boundingBox()).toEqual(popupSize);

  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  expect(await firstCard.boundingBox()).toEqual(before);
});

test("keeps the enlarged popup the same size for every device and posture, with Add to workspace visible", async ({ page }) => {
  await page.locator("[data-all-devices-toggle]").click();
  await page.locator("[data-gallery-device-id]").first().locator("[data-gallery-enlarge]").click({ force: true });
  const popup = page.locator("[data-gallery-expanded]");
  const add = popup.getByRole("button", { name: "Add to workspace" });
  const size = await popup.boundingBox();
  await expect(add).toBeInViewport();

  await popup.getByRole("button", { name: "Rotate" }).click();
  expect(await popup.boundingBox()).toEqual(size);
  await popup.getByRole("button", { name: "Zoom in" }).click();
  expect(await popup.boundingBox()).toEqual(size);

  await page.keyboard.press("Escape");
  const categories = page.getByRole("combobox", { name: "Device categories" });
  if (await categories.isVisible()) await categories.selectOption("laptop");
  else await page.locator('[data-gallery-page] nav button', { hasText: "Laptops" }).click();
  await expect(page.locator("[data-gallery-page]")).toHaveAttribute("data-gallery-page", "laptop");
  await page.locator("[data-gallery-device-id]").first().locator("[data-gallery-enlarge]").click({ force: true });
  expect(await popup.boundingBox()).toEqual(size);
  await expect(add).toBeInViewport();

  for (const width of [900, 700]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(add).toBeInViewport({ ratio: 1 });
    await expect(popup.getByRole("button", { name: "Back to gallery" })).toBeInViewport({ ratio: 1 });
  }
});

test("opens the Add device picker beside the devices and keeps every page in view", async ({ page }) => {
  const add = page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true });
  const panel = page.getByTestId("device-switcher-panel");
  await add.click();
  await expect(panel).toBeVisible();
  await expect(add).toHaveAttribute("aria-expanded", "true");
  const devices = page.locator("[data-preview-slot-id] [data-device-capture]");
  const overlaps = async () => {
    const box = (await panel.boundingBox())!;
    const boxes = await devices.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()));
    return boxes.filter(device => device.x < box.x + box.width - 1 && device.x + device.width > box.x + 1 && device.y < box.y + box.height - 1 && device.y + device.height > box.y + 1).length;
  };
  await expect.poll(overlaps).toBe(0);

  const before = await devices.count();
  await panel.locator("[data-device-pick]:not([data-added]):not(:disabled)").first().click();
  await expect(devices).toHaveCount(before + 1);
  await expect.poll(overlaps).toBe(0);

  await add.click();
  await expect(panel).toHaveCount(0);
  await expect(add).toHaveAttribute("aria-expanded", "false");
});

test("keeps the device picker's list and height steady until a category is activated", async ({ page }) => {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const panel = page.getByTestId("device-switcher-panel");
  // Opened downward from the top bar, the search and tabs sit at its top, nearest the pointer.
  const [tabs, list, search] = await Promise.all([panel.getByRole("tablist").boundingBox(), panel.locator("[data-device-pick]").first().boundingBox(), panel.getByRole("textbox").boundingBox()]);
  expect(tabs!.y).toBeLessThan(list!.y);
  expect(search!.y).toBeLessThan(tabs!.y);
  const all = panel.getByRole("tab", { name: "All", exact: true });
  const rows = panel.locator("[data-device-pick]");
  const count = await rows.count();
  const box = await panel.boundingBox();
  for (const tab of await panel.getByRole("tab").all()) {
    await tab.hover();
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect(rows).toHaveCount(count);
    expect(await panel.boundingBox()).toEqual(box);
    expect((await panel.getByRole("tablist").boundingBox())!.y).toBe(tabs!.y);
  }
  const other = panel.locator('[data-picker-type="other"]');
  await other.click();
  await expect(other).toHaveAttribute("aria-selected", "true");
  expect(await rows.count()).toBeLessThan(count);
  const filteredBox = await panel.boundingBox();
  await all.hover();
  await expect(other).toHaveAttribute("aria-selected", "true");
  expect(await panel.boundingBox()).toEqual(filteredBox);
});

test("applies a preset from the Add device picker in two clicks", async ({ page }) => {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const presets = page.getByTestId("device-switcher-panel").getByRole("button", { name: "Presets", exact: true });
  await presets.click();
  const chip = page.getByTestId("device-switcher-panel").locator("[data-preset-chip]").first();
  const count = (await chip.getAttribute("title"))!.split(" · ").length;
  await chip.click();
  await expect(page.locator("[data-preview-slot-id]")).toHaveCount(count);
  // Opened again, the picker shows that preset as the one in use.
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  await presets.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
});

test("keeps the browser appearance panel inside its menu", async ({ page }) => {
  await switchDevice(page, "iPad Pro 13", 'button[title="Apple iPad Pro 13-inch (M4)"]');
  const slot = page.locator("[data-preview-slot-id]").first();
  await revealControls(page);
  await slot.getByRole("button", { name: "Viewport options", exact: true }).click();
  await page.locator("[data-viewport-actions]").getByRole("button", { name: "Safari bar and toolbar" }).click();
  const menu = page.locator("[data-viewport-actions]");
  await expect(menu.getByText("Browser layout")).toBeVisible();
  // The note wraps instead of widening the menu with a sideways scrollbar.
  const size = await menu.evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth }));
  expect(size.scroll).toBeLessThanOrEqual(size.client);
});

test("toggles devices in the Add device picker and explains the four-device limit", async ({ page }) => {
  const devices = page.locator("[data-preview-slot-id]");
  const start = await devices.count();
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const panel = page.getByTestId("device-switcher-panel");

  // Devices on screen are shown selected; clicking one again deselects it.
  await expect(panel.locator("[data-device-pick][data-added]").first()).toHaveAttribute("aria-pressed", "true");
  await panel.locator("[data-device-pick][data-added]").first().click();
  await expect(devices).toHaveCount(start - 1);
  await expect(panel).toBeVisible();

  while (await devices.count() < 4) {
    await panel.locator("[data-device-pick]:not([data-added]):not(:disabled)").first().click();
  }
  await expect(panel.getByRole("status")).toHaveText("You can compare up to 4 devices. Remove one to add another.");
  await expect(panel.locator("[data-device-pick]:not([data-added])").first()).toBeDisabled();

  // The devices on screen can be saved as a preset from the Presets footer button.
  await panel.getByRole("button", { name: "Presets", exact: true }).click();
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByRole("region", { name: "Your presets" }).getByRole("button", { name: "Preset 1", exact: true })).toContainText("In use");
});

test("pins the devices on screen in the picker and changes one device in a single click", async ({ page }) => {
  const panel = page.getByTestId("device-switcher-panel");
  const slots = page.locator("[data-preview-slot-id]");
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const onScreen = panel.getByRole("region", { name: "On screen" });
  await expect(onScreen.locator("[data-device-pick]")).toHaveCount(await slots.count());
  await expect(onScreen.locator('[data-device-pick][aria-pressed="true"]')).toHaveCount(await slots.count());

  // A picked device shows up under Recent while nothing is starred.
  await panel.getByRole("region", { name: "All devices" }).locator("[data-device-pick]").first().click();
  await onScreen.locator("[data-device-pick]").last().click();
  await expect(panel.getByRole("region", { name: "Recent" }).locator("[data-device-pick]")).not.toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // From a device's own button the list uses radios; one click swaps the device and closes the picker.
  const first = slots.first();
  await revealControls(page);
  await first.getByTestId("device-switcher-button").click();
  await expect(panel.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
  await expect(panel.locator("[data-device-pick][aria-current]")).toHaveCount(1);
  const pick = panel.getByRole("region", { name: "All devices" }).locator("[data-device-pick]").first();
  const id = await pick.getAttribute("data-device-pick");
  await pick.click();
  await expect(panel).toHaveCount(0);
  await expect(first.locator(`[data-device-frame="${id}"]`)).toBeVisible();
});

test("keeps a dragged device in place when stepping devices and resets it when showing one", async ({ page }) => {
  const slot = page.locator("[data-preview-slot-id]").first();
  const device = slot.locator("[data-device-capture]");
  const offset = () => device.evaluate(element => element.style.transform.match(/translate\(([^)]*)\)/)?.[1]);

  await revealControls(page);
  const grip = (await slot.locator("[data-device-enlarge]").boundingBox())!;
  await page.mouse.move(grip.x + 5, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x + 45, grip.y - 55, { steps: 6 });
  await page.mouse.up();
  const dragged = await offset();
  expect(dragged).not.toBe("0px, 0px");

  await openViewportActions(page);
  await slot.getByTestId("next-device-button").click();
  await expect.poll(offset).toBe(dragged);
  const toolbar = (await slot.locator("[data-device-toolbar]").boundingBox())!;
  expect(toolbar.x).toBeGreaterThanOrEqual(0);
  expect(toolbar.x + toolbar.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  await page.getByRole("button", { name: "Hide controls", exact: true }).click();
  await page.locator("[data-exit-view-only]").hover();
  await page.getByRole("button", { name: "One", exact: true }).click();
  await expect.poll(() => page.locator("[data-preview-slot-id]:visible [data-device-capture]").evaluate(element => element.style.transform.match(/translate\(([^)]*)\)/)?.[1])).toBe("0px, 0px");
});

test("unchecks the last device in the Add device picker and replaces it with the next pick", async ({ page }) => {
  const devices = page.locator("[data-preview-slot-id]");
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const panel = page.getByTestId("device-switcher-panel");
  while (await devices.count() > 1) {
    const before = await devices.count();
    await panel.locator("[data-device-pick][data-added]").first().click();
    await expect(devices).toHaveCount(before - 1);
  }

  const last = panel.locator("[data-device-pick][data-added]").first();
  const lastName = (await last.getAttribute("title"))!;
  await last.click();
  await expect(panel.getByRole("status")).toHaveText(`Replacing ${lastName}`);
  await expect(devices).toHaveCount(1);

  await panel.locator("[data-device-pick]:not([data-added])").filter({ hasNot: page.locator(`[title="${lastName}"]`) }).nth(1).click();
  await expect(devices).toHaveCount(1);
  await expect(page.locator(`[data-device-frame]`).first()).toBeVisible();
  await expect(panel.getByRole("status")).toHaveCount(0);
  await expect.poll(async () => new Set(await panel.locator("[data-device-pick][data-added]").evaluateAll(rows => rows.map(row => row.getAttribute("data-device-pick")))).size).toBe(1);
  await expect(panel.locator(`[data-device-pick][data-added][title="${lastName}"]`)).toHaveCount(0);
});

test("shows a tidy Problems panel beside the devices: long addresses wrap in their rows, one device at a time, Fix all at its top", async ({ page }) => {
  const devices = page.locator("[data-preview-slot-id] [data-device-capture]");
  await expect(devices.first()).toBeVisible();
  // Each preview reports problems, as its page's script would; the first a very long address.
  await page.evaluate(() => {
    document.querySelectorAll<HTMLIFrameElement>("[data-preview-slot-id] iframe").forEach((frame, index) => {
      const slotId = frame.closest<HTMLElement>("[data-preview-slot-id]")!.dataset.previewSlotId;
      const send = (data: object) => window.dispatchEvent(new MessageEvent("message", { data: { slotId, documentId: "test", ...data }, source: frame.contentWindow }));
      send({ type: "MDV_PAGE_PROBLEMS_START" });
      if (index === 0) send({ type: "MDV_PAGE_PROBLEM", problem: { key: "long", kind: "request", title: `GET tracker.example/action/0?${"sid=58add9c0d57911f1b2e3197&".repeat(8)}`, where: "Failed to load" } });
      for (let n = 0; n < index; n++) send({ type: "MDV_PAGE_PROBLEM", problem: { key: `${index}-${n}`, kind: "error", title: `TypeError ${index}-${n}`, where: "app.js:1" } });
    });
  });
  await page.locator("[data-main-toolbar]").getByRole("button", { name: /^Problems/ }).click();
  const panel = page.locator("[data-problems-panel]");
  await expect(panel).toBeVisible();
  const panelBox = (await panel.boundingBox())!;
  await expect.poll(async () => (await devices.first().boundingBox())!.x).toBeGreaterThanOrEqual(panelBox.x + panelBox.width);
  // Nothing runs past the panel's edge, and Fix all is one line at the top.
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  const fixAll = panel.getByRole("button", { name: /^Fix all/ });
  await expect(fixAll).toHaveText("Fix all · 4");
  expect((await fixAll.boundingBox())!.height).toBeLessThanOrEqual(40);
  expect((await fixAll.boundingBox())!.y).toBeLessThan((await panel.getByRole("listitem").first().boundingBox())!.y);

  await panel.getByRole("button", { name: /^Devices/ }).click();
  await page.getByRole("option", { name: "MacBook Pro 14-inch (M5) · 2" }).click();
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(fixAll).toHaveText("Fix all · 2");
});

test("compares beside its own panel and gives All devices the whole window, each closing back to the workspace", async ({ page }) => {
  const rail = page.locator("[data-main-toolbar]");
  const slots = page.locator("[data-preview-slot-id]:visible");
  await rail.getByRole("button", { name: "Compare with a design" }).click();
  const panel = page.locator("[data-compare-panel]");
  await expect(panel).toBeVisible();
  await expect(rail).toBeVisible();
  await expect(slots).toHaveCount(1);
  await expect(page.getByText("Your page", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("The design", { exact: true })).toBeVisible();
  await expect.poll(async () => {
    const [live, design, box] = await Promise.all([slots.locator("[data-device-capture]").boundingBox(), page.locator("[data-design-pane]").boundingBox(), panel.boundingBox()]);
    return [Math.abs(live!.width - design!.width) < 1, Math.abs(live!.height - design!.height) < 1, box!.x >= design!.x + design!.width, design!.x > live!.x + live!.width];
  }).toEqual([true, true, true, true]);
  await rail.locator("[data-device-chip]").nth(1).click();
  await expect(rail.locator("[data-device-chip]").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Back to workspace" }).click();
  await expect(panel).toHaveCount(0);
  await expect(slots).toHaveCount(3);

  await page.locator("[data-all-devices-toggle]").click();
  const gallery = page.locator("[data-all-devices-view]");
  await expect(gallery).toBeVisible();
  await expect(gallery.locator("[data-gallery-load-progress]")).toBeVisible();
  await page.getByRole("button", { name: "Back to workspace" }).click();
  await expect(gallery).toHaveCount(0);
  await expect(slots).toHaveCount(3);
});

test("comes back from All devices to the whole workspace, not the device enlarged before it", async ({ page }) => {
  const chip = page.locator("[data-device-chip]").nth(2);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-all-devices-toggle]").click();
  const gallery = page.locator("[data-all-devices-view]");
  await expect(gallery).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gallery).toHaveCount(0);
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("[data-preview-slot-id]:visible")).toHaveCount(3);
});

// A solid design image drawn in the page, so no fixture file is needed.
async function designPng(page: Page, width: number, height: number) {
  const base64 = await page.evaluate(([width, height]) => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#4f46e5";
    context.fillRect(0, 0, width, height);
    return canvas.toDataURL("image/png").split(",")[1];
  }, [width, height]);
  return { name: "home-top.png", mimeType: "image/png", buffer: Buffer.from(base64, "base64") };
}

test("overlays a design on the screen at its own proportions and lets it be moved, resized, and reset", async ({ page }) => {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Compare with a design" }).click();
  // A design that covers only the top of the 402 × 874 screen, like a component mock.
  await page.locator('input[type="file"]').first().setInputFiles(await designPng(page, 402, 520));
  await page.locator("[data-compare-panel]").getByRole("button", { name: "Overlay" }).click();

  const screen = page.locator("[data-device-logical-screen]").first();
  const frame = page.locator("[data-design-frame]");
  await expect(frame).toBeVisible();
  const screenBox = (await screen.boundingBox())!;
  const scale = screenBox.width / 402;
  const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThan(1.5);
  let frameBox = (await frame.boundingBox())!;
  near(frameBox.x, screenBox.x);
  near(frameBox.y, screenBox.y);
  near(frameBox.width, screenBox.width);
  near(frameBox.height, 520 * scale);

  // Adjusting is on as soon as the design is overlaid; Done ends it and one button starts it again.
  const controls = page.locator("[data-compare-panel]");
  const adjust = controls.getByRole("button", { name: "Adjust design" });
  const panel = page.getByRole("group", { name: "Adjust design" });
  await expect(panel).toBeVisible();
  await expect(adjust).toHaveCount(0);
  await expect(page.locator("[data-design-handle]")).toHaveCount(8);
  await panel.getByRole("button", { name: "Done" }).last().click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-design-handle]")).toHaveCount(0);
  await adjust.click();
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Size W")).toHaveValue("402");
  await expect(panel.getByLabel("Size H")).toHaveValue("520");
  await expect(panel.getByRole("button", { name: "Reset" })).toBeDisabled();

  // A corner keeps the proportions; the opposite corner stays put.
  const corner = (await page.locator('[data-design-handle="se"]').boundingBox())!;
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x + corner.width / 2 - 100 * scale, corner.y + corner.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(panel.getByLabel("Size W")).toHaveValue("302");
  await expect(panel.getByLabel("Size H")).toHaveValue(String(Math.round(302 * 520 / 402)));
  frameBox = (await frame.boundingBox())!;
  near(frameBox.x, screenBox.x);
  near(frameBox.y, screenBox.y);

  // Typed values move it, in CSS pixels of the screen.
  await panel.getByLabel("Position Y").fill("354");
  frameBox = (await frame.boundingBox())!;
  near(frameBox.y, screenBox.y + 354 * scale);
  await expect(page.locator("[data-design-frame-size]")).toHaveText(/302 × 391 · 0, 354/);

  // Clicking the design keeps the keyboard on it, so arrow keys nudge it straight away.
  await frame.click({ position: { x: 40, y: 40 } });
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("[data-design-frame-size]")).toHaveText(/302 × 391 · 1, 354/);

  // Stretch covers the whole screen; Fit screen shows the whole design inside it.
  await panel.getByRole("button", { name: "Stretch" }).click();
  frameBox = (await frame.boundingBox())!;
  near(frameBox.width, screenBox.width);
  near(frameBox.height, screenBox.height);
  await panel.getByRole("button", { name: "Fit screen" }).click();
  await expect(panel.getByLabel("Size H")).toHaveValue("520");
  await expect(panel.getByLabel("Position Y")).toHaveValue("177");

  // Reset returns to the default fit, Escape finishes adjusting without leaving
  // Compare, and the frame survives a reload, where adjusting starts again.
  await panel.getByRole("button", { name: "Reset" }).click();
  await expect(panel.getByLabel("Position Y")).toHaveValue("0");
  await panel.getByLabel("Position X").fill("40");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator("[data-design-handle]")).toHaveCount(0);
  await expect(page.locator("[data-compare-panel]")).toBeVisible();
  await page.waitForTimeout(400);
  await page.reload();
  await dismissFirstRunGuide(page);
  await expect(page.getByRole("group", { name: "Adjust design" })).toBeVisible();
  frameBox = (await page.locator("[data-design-frame]").boundingBox())!;
  near(frameBox.x, screenBox.x + 40 * scale);
});

test("keeps a design's adjustment per screen size, so a turned device starts from the fit and turning back restores it", async ({ page }) => {
  const compare = page.locator("[data-main-toolbar]").getByRole("button", { name: "Compare with a design" });
  await compare.click();
  await page.locator('input[type="file"]').first().setInputFiles(await designPng(page, 402, 520));
  await page.locator("[data-compare-panel]").getByRole("button", { name: "Overlay" }).click();
  const panel = page.getByRole("group", { name: "Adjust design" });
  const label = page.locator("[data-design-frame-size]");
  await panel.getByLabel("Position Y").fill("354");
  await expect(label).toHaveText(/402 × 520 · 0, 354/);

  const rotate = async () => {
    await page.locator("[data-compare-panel]").getByRole("button", { name: "Back to workspace" }).click();
    await revealControls(page);
    await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Rotate", exact: true }).click();
    await compare.click();
  };
  // Sideways, the 874 × 402 screen gets the default fit, not a frame measured for portrait.
  await rotate();
  await expect(label).toHaveText(/874 × 1131 · 0, 0/);
  await expect(panel.getByRole("button", { name: "Reset" })).toBeDisabled();
  await rotate();
  await expect(label).toHaveText(/402 × 520 · 0, 354/);
  await expect(panel.getByRole("button", { name: "Reset" })).toBeEnabled();
});

test("forgets a removed device's design instead of keeping it in the saved workspace", async ({ page }) => {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Compare with a design" }).click();
  await page.locator('input[type="file"]').first().setInputFiles(await designPng(page, 402, 520));
  await expect(page.locator("[data-compare-panel]").getByText("home-top.png")).toBeVisible();
  const savedDesigns = () => page.evaluate(() => {
    const view = JSON.parse(localStorage.getItem("mdvWorkspaceView") ?? "{}");
    return [view.designReferences, view.designNames].map((map) => Object.keys(map ?? {}).length);
  });
  await expect.poll(savedDesigns).toEqual([1, 1]);

  await page.locator("[data-compare-panel]").getByRole("button", { name: "Back to workspace" }).click();
  await revealControls(page);
  await page.locator("[data-preview-slot-id]").first().getByRole("button", { name: "Remove device" }).click();
  await expect(page.locator("[data-preview-slot-id]")).toHaveCount(2);
  await expect.poll(savedDesigns).toEqual([0, 0]);
});

test("keeps the TV resize grip at the display corner as the screen grows above its stand", async ({ page }) => {
  await switchDevice(page, "Neo QLED", '[data-device-pick="samsung-neo-qled-4k-55"]');
  const slot = page.locator("[data-preview-slot-id]").first();
  const screen = slot.locator("[data-device-screen]");
  const grip = slot.locator("[data-resize-handle]");
  async function checkCorner() {
    const box = (await screen.boundingBox())!;
    const handle = (await grip.boundingBox())!;
    expect(Math.abs(handle.x + handle.width / 2 - box.x - box.width - 8)).toBeLessThan(1);
    expect(Math.abs(handle.y + handle.height / 2 - box.y - box.height - 8)).toBeLessThan(1);
    return box.width;
  }
  await expect(screen).toBeVisible();
  const before = await checkCorner();
  const handle = (await grip.boundingBox())!;
  const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 70, y + 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await screen.boundingBox())!.width).toBeGreaterThan(before + 30);
  await checkCorner();
});

test("points the feature tour at a control that shows up after the tour opened", async ({ page }) => {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const late = await page.addStyleTag({ content: '[data-tour="views"] { display: none !important; }' });
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Feature tour" }).click();
  await expect(page.getByRole("dialog", { name: "Your devices" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("tour-highlight")).toHaveCount(0);
  await late.evaluate(style => (style as HTMLStyleElement).remove());
  await expect(page.getByTestId("tour-highlight")).toBeVisible();
});

test("walks the feature tour down the controls, then a device's tools, never covering the controls", async ({ page }) => {
  const rail = page.locator("[data-main-toolbar]");
  await rail.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Feature tour" }).click();
  const tour = page.getByRole("dialog", { name: "Your devices" });
  await expect(tour).toBeVisible();
  const card = page.locator("[role=dialog][aria-labelledby=first-run-title] section");
  const highlight = page.getByTestId("tour-highlight");
  const railBox = (await rail.boundingBox())!;
  const titles = ["Your devices", "Add device", "Sync scrolling and pages", "Capture", "Compare with a design", "Problems", "All devices", "Hide controls", "Move and change devices", "Before & after"];
  let lastTop = -Infinity;
  for (const [index, title] of titles.entries()) {
    await expect(card.getByRole("heading", { name: title })).toBeVisible();
    await page.waitForTimeout(300);
    const spot = (await highlight.boundingBox())!;
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
    if (index < 8) {
      expect(spot.x).toBeLessThan(railBox.x + railBox.width);
      expect(spot.y).toBeGreaterThan(lastTop);
      lastTop = spot.y;
    } else {
      // Then the first device's tools, beside them.
      expect(spot.x + spot.width / 2).toBeGreaterThan(railBox.x + railBox.width);
    }
    if (index < titles.length - 1) await card.getByRole("button", { name: index === 0 ? "Show me" : "Next" }).click();
  }
  await card.getByRole("button", { name: "Start testing" }).click();
  await expect(card).toHaveCount(0);
});

test("crops a screenshot to exactly the chosen part, without the selection lines", async ({ page }) => {
  await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#0f766e";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL();
    Object.defineProperty(window, "chrome", {
      configurable: true,
      value: { runtime: { lastError: undefined, sendMessage: (_message: unknown, callback: (response: { dataUrl: string }) => void) => callback({ dataUrl }) } },
    });
  });
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Screenshot and annotate" }).click();
  await page.getByRole("dialog", { name: "Capture", exact: true }).getByRole("button", { name: "Screenshot all devices", exact: true }).click();
  const editor = page.locator("canvas");
  await expect(editor).toBeVisible();
  const before = await editor.evaluate((canvas: HTMLCanvasElement) => canvas.width);
  const select = async () => {
    await page.getByRole("button", { name: "Crop", exact: true }).click();
    const box = (await editor.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75, { steps: 4 });
    await page.mouse.up();
  };
  await select();
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await undo.click();
  await expect(page.getByRole("button", { name: "Apply crop" })).toHaveCount(0);
  await select();
  await page.getByRole("button", { name: "Apply crop" }).click();
  const result = await editor.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set<string>();
    for (let i = 0; i < data.length; i += 4) colors.add(data.slice(i, i + 4).join());
    return { width: canvas.width, colors: [...colors].slice(0, 5) };
  });
  expect(result.width).toBeLessThan(before * 0.6);
  expect(result.colors).toEqual(["15,118,110,255"]);
});

test("brings the enlarged device back after a reload", async ({ page }) => {
  const id = await page.locator("[data-preview-slot-id]").nth(1).getAttribute("data-preview-slot-id");
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem("mdvSimulatorSession") ?? "{}").slots ?? []).length)).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  await page.evaluate((id) => {
    const view = JSON.parse(localStorage.getItem("mdvWorkspaceView") ?? "{}");
    localStorage.setItem("mdvWorkspaceView", JSON.stringify({ ...view, focusedSlotId: id }));
  }, id);
  await page.reload();
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mdvWorkspaceView") ?? "{}").focusedSlotId)).toBe(id);
});

test("opens every menu right beside the control that was clicked, clear of the devices", async ({ page }) => {
  const rail = page.locator("[data-main-toolbar]");
  const devices = page.locator("[data-preview-slot-id]:visible [data-device-capture]");
  const menus = [
    ["Add device", '[data-testid="device-switcher-panel"]'],
    ["Sync scrolling and pages", '[data-rail-menu="sync"]'],
    ["Screenshot and annotate", "[data-capture-menu]"],
    ["Problems", "[data-problems-panel], [data-layout-check-panel]"],
    ["Settings", '[role="dialog"][aria-label="Settings"]'],
  ];
  for (const [width, height] of [[1280, 680], [1600, 900], [1100, 480], [640, 680]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    for (const [name, selector] of menus) {
      let control = rail.getByRole("button", { name, exact: name !== "Problems" }).first();
      if (!await control.isVisible()) {
        await rail.locator("[data-more-toggle]").click();
        control = page.locator('[data-rail-menu="more"]').getByRole("button", { name }).first();
      }
      const button = (await control.boundingBox())!;
      const pointer = { x: button.x + Math.min(18, button.width / 2), y: button.y + button.height / 2 };
      await page.mouse.click(pointer.x, pointer.y);
      const menu = page.locator(selector);
      await expect(menu, `${name} at ${width}`).toBeVisible();
      await expect.poll(async () => {
        const box = (await menu.boundingBox())!;
        const x = Math.max(0, box.x - pointer.x, pointer.x - box.x - box.width);
        const y = Math.max(0, box.y - pointer.y, pointer.y - box.y - box.height);
        return Math.hypot(x, y);
      }, { message: `${name} at ${width}` }).toBeLessThan(60);
      const box = (await menu.boundingBox())!;
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);
      if (name !== "Sync scrolling and pages" && width > 1000) await expect.poll(async () => (await devices.first().boundingBox())!.x).toBeGreaterThanOrEqual(box.x + box.width);
      await page.keyboard.press("Escape");
      if (await menu.isVisible()) await menu.getByRole("button", { name: /close/i }).first().click();
      await expect(menu).toHaveCount(0);
      await page.mouse.move(width / 2, 4);
    }
  }
});

test("opens a device's own picker on that device's side", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const slots = page.locator("[data-preview-slot-id]:visible");
  const picker = page.getByTestId("device-switcher-panel");
  await expect(slots).toHaveCount(3);
  for (const [index, side] of [[0, "start"], [2, "end"]] as const) {
    await revealControls(page, index);
    await slots.nth(index).getByTestId("device-switcher-button").click();
    await expect(picker).toBeVisible();
    const box = (await picker.boundingBox())!;
    expect(side === "start" ? box.x < 80 : box.x + box.width > 1420).toBe(true);
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await page.mouse.move(700, 4);
    await page.waitForTimeout(300);
  }
});

test("opens the All devices menus beside their buttons", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 680 });
  await page.locator("[data-all-devices-toggle]").click();
  const nav = page.locator("[data-all-devices-view] nav");
  const progress = nav.locator("[data-gallery-load-progress]");
  await progress.click();
  await nav.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  const [box, button] = await Promise.all([settings.boundingBox(), progress.boundingBox()]);
  expect(box!.x - button!.x - button!.width).toBeLessThan(30);
  expect(box!.y).toBeLessThan(button!.y + button!.height);
  expect(box!.y + box!.height).toBeGreaterThan(button!.y);
});

test("keeps the device picker where it opened while its category changes", async ({ page }) => {
  await page.locator("[data-main-toolbar]").getByRole("button", { name: "Add device", exact: true }).click();
  const picker = page.getByRole("dialog").filter({ has: page.locator("[data-picker-type]") });
  await expect(picker).toBeVisible();
  const top = (await picker.boundingBox())!.y;
  for (const type of ["other", "all"]) {
    await picker.locator(`[data-picker-type="${type}"]`).click();
    await page.waitForTimeout(200);
    expect((await picker.boundingBox())!.y).toBe(top);
  }
});
