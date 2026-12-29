import { describe, expect, it } from "vitest";
import { enlargeDevice, layoutCompare, layoutWorkspace, shareWidth, type DeviceRect, type LayoutArea, type LayoutDevice } from "./workspace-layout";

const phone: LayoutDevice = { width: 426, height: 898, phone: true };
const tablet: LayoutDevice = { width: 888, height: 1248 };
const laptop: LayoutDevice = { width: 1745, height: 1166, inset: 88 };
const watch: LayoutDevice = { width: 240, height: 290 };
const wide: LayoutArea = { width: 1280, height: 680, start: 58, top: 10 };
const half: LayoutArea = { width: 640, height: 680, start: 2, top: 62 };

function expectInside(rects: DeviceRect[], area: LayoutArea) {
  for (const rect of rects.filter(item => !item.hidden)) {
    expect(rect.x).toBeGreaterThanOrEqual(area.start);
    expect(rect.x + rect.width).toBeLessThanOrEqual(area.width - 10 + 0.01);
    expect(rect.y).toBeGreaterThanOrEqual(area.top - 0.01);
    if (!rect.overflows) expect(rect.y + rect.height).toBeCloseTo(area.height - 10, 5);
  }
}
const overlap = (a: DeviceRect, b: DeviceRect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("devices side by side", () => {
  it("gives a phone its full height and splits the rest, on one floor", () => {
    const rects = shareWidth([phone, tablet, laptop], wide);
    expectInside(rects, wide);
    expect(rects[0].height).toBeCloseTo(660);
    expect(rects[2].width / rects[1].width).toBeCloseTo(1.16);
    expect(rects[2].x + rects[2].width).toBeCloseTo(1270);
  });

  it("keeps two phones large in half a window", () => {
    const rects = shareWidth([phone, phone], half);
    expectInside(rects, half);
    expect(rects[0].width).toBeGreaterThan(270);
  });

  it("never enlarges a small device past 100%, and centres one device", () => {
    const [rect] = shareWidth([watch], wide);
    expect(rect.width).toBe(240);
    expect(rect.x - 26 - 58).toBeCloseTo(1270 - rect.x - rect.width);
  });

  it("fits four devices in a small window without overlap", () => {
    const area = { width: 700, height: 420, start: 2, top: 62 };
    const rects = shareWidth([phone, phone, tablet, laptop], area);
    expectInside(rects, area);
    rects.forEach((rect, index) => rects.slice(index + 1).forEach(other => expect(overlap(rect, other)).toBe(false)));
  });
});

describe("one device enlarged", () => {
  it("gives a laptop the width and stacks the others beside it", () => {
    const rects = enlargeDevice([phone, tablet, laptop], 2, wide);
    expectInside([rects[2]], wide);
    expect(rects[2].width).toBeGreaterThan(shareWidth([phone, tablet, laptop], wide)[2].width * 1.8);
    expect(rects[0].x).toBeCloseTo(rects[1].x);
    expect(rects[0].y).toBeCloseTo(10);
    expect(rects[1].y + rects[1].height).toBeCloseTo(670);
  });

  it("shows a phone at 100%, running off the bottom, with the others still beside it", () => {
    const rects = enlargeDevice([phone, tablet, laptop], 0, wide);
    expect(rects[0]).toMatchObject({ width: 426, y: 10, overflows: true });
    expect(rects.every(rect => !rect.hidden)).toBe(true);
    expectInside(rects, wide);
  });

  it("hides the others when what is left would be too small to read", () => {
    const narrow = { width: 480, height: 680, start: 2, top: 62 };
    const rects = enlargeDevice([phone, tablet], 0, narrow);
    expect(rects[1].hidden).toBe(true);
    expect(rects[0].x + rects[0].width).toBeLessThanOrEqual(470);
  });
});

describe("panels", () => {
  const cases = [[[phone, phone], half, -1], [[phone, tablet, laptop], wide, -1], [[phone, tablet, laptop], wide, 2], [[tablet], wide, -1]] as const;

  it.each(cases)("opens right beside the controls and moves the devices over", (devices, area, lead) => {
    const { devices: rects, panel } = layoutWorkspace([...devices], area, { panel: "start", lead });
    expect(panel!.x).toBe(area.start);
    for (const rect of rects.filter(item => !item.hidden)) {
      expect(rect.x).toBeGreaterThanOrEqual(panel!.x + panel!.width);
      expect(rect.x + rect.width).toBeLessThanOrEqual(area.width);
    }
  });

  it.each(cases)("opens at the far end for a control that is there", (devices, area, lead) => {
    const { devices: rects, panel } = layoutWorkspace([...devices], area, { panel: "end", lead });
    expect(panel!.x + panel!.width).toBe(area.width - 10);
    for (const rect of rects.filter(item => !item.hidden)) expect(rect.x + rect.width).toBeLessThanOrEqual(panel!.x);
  });

  it("covers the devices only when no room would be left for them", () => {
    const area = { width: 420, height: 680, start: 2, top: 62 };
    expect(layoutWorkspace([phone], area, { panel: "start" }).devices).toEqual(layoutWorkspace([phone], area).devices);
  });
});

describe("compare", () => {
  it("puts the page, the design and the panel beside each other", () => {
    const { page, design, panel, beside } = layoutCompare(phone, wide, true);
    expect(beside).toBe(true);
    expect(page.height).toBeCloseTo(660);
    expect(design!.x).toBeGreaterThan(page.x + page.width);
    expect(panel.x).toBeGreaterThanOrEqual(design!.x + design!.width);
    expect(panel.width).toBeGreaterThanOrEqual(300);
  });

  it.each([[laptop, wide], [phone, half]])("moves the panel below when that leaves larger devices", (device, area) => {
    const { page, panel, beside } = layoutCompare(device, area, true);
    expect(beside).toBe(false);
    expect(panel.y).toBeGreaterThanOrEqual(page.y + page.height);
    expect(panel.height).toBeGreaterThanOrEqual(222);
  });
});
