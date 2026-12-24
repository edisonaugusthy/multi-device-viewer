// Where each device goes in the workspace. Height is what runs out on a small
// laptop, so nothing is laid out above or below a device: names and tools use
// the gap beside it, and devices share one floor. Everything here is in CSS
// pixels; x runs from the reading start, so a right-to-left viewer mirrors it.

export interface LayoutDevice {
  /** The framed device at 100%. */
  width: number;
  height: number;
  /** How far the base of a laptop or monitor reaches past its lid, at 100%: the name uses that space. */
  inset?: number;
  phone?: boolean;
}

export interface LayoutArea {
  width: number;
  height: number;
  /** Where devices may start: after the controls down the side, or below the ones along the top. */
  start: number;
  top: number;
}

export interface LayoutRect { x: number; y: number; width: number; height: number }

export interface DeviceRect extends LayoutRect {
  /** One device is enlarged and there is no room worth having for this one. */
  hidden?: boolean;
  /** The device runs off the bottom edge at 100%. */
  overflows?: boolean;
  /** Stacked beside an enlarged one: its name starts higher. */
  stacked?: boolean;
}

export const EDGE = 10;
const GAP = 10;
/** Room beside a device for its name, and later its tools. */
const GUTTER = 26;
const LID_GUTTER = 7;
/** Below this a device beside an enlarged one says nothing. */
const MIN_BESIDE = 90;
const PANEL_MIN_WIDTH = 300;
const PANEL_MIN_HEIGHT = 250;

const aspect = (device: LayoutDevice) => device.width / device.height;
const gutter = (device: LayoutDevice) => (device.inset ?? 0) >= 40 ? LID_GUTTER : GUTTER;
// A wide screen has to be shrunk further than the others to fit, so it gets a little more.
const weight = (device: LayoutDevice) => aspect(device) > 1 ? 1.16 : 1;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Side by side on one floor: a device that reaches its full height takes only that width, and the rest share what is left. */
export function shareWidth(devices: LayoutDevice[], area: LayoutArea): DeviceRect[] {
  if (!devices.length) return [];
  const maxHeight = Math.max(80, area.height - area.top - EDGE);
  let free = Math.max(devices.length * 40, area.width - area.start - EDGE - sum(devices.map(gutter)) - (devices.length - 1) * GAP);
  const widths = new Array<number>(devices.length).fill(0);
  let sharing = devices.map((_, index) => index);
  while (sharing.length) {
    const total = sum(sharing.map(index => weight(devices[index])));
    const share = (index: number) => free * weight(devices[index]) / total;
    const full = (index: number) => Math.min(devices[index].width, aspect(devices[index]) * maxHeight);
    const settled = sharing.filter(index => full(index) <= share(index));
    if (!settled.length) {
      for (const index of sharing) widths[index] = share(index);
      free = 0;
      break;
    }
    for (const index of settled) widths[index] = full(index);
    free -= sum(settled.map(index => widths[index]));
    sharing = sharing.filter(index => !settled.includes(index));
  }
  // Every device at its full height: the spare width goes evenly around them.
  const spare = Math.max(0, free) / (devices.length + 1);
  let x = area.start + spare;
  return devices.map((device, index) => {
    x += gutter(device);
    const width = widths[index];
    const height = width / aspect(device);
    const rect = { x, y: area.height - EDGE - height, width, height };
    x += width + GAP + spare;
    return rect;
  });
}

/** One device enlarged, the others live beside it. */
export function enlargeDevice(devices: LayoutDevice[], lead: number, area: LayoutArea): DeviceRect[] {
  const device = devices[lead];
  if (!device) return shareWidth(devices, area);
  const maxHeight = Math.max(80, area.height - area.top - EDGE);
  const others = devices.map((_, index) => index).filter(index => index !== lead);
  const alone = () => {
    const width = Math.min(device.width, area.width - area.start - gutter(device) - EDGE, device.phone && aspect(device) < 1 ? Infinity : maxHeight * aspect(device));
    return place(width, area.start + gutter(device) + Math.max(0, (area.width - area.start - gutter(device) - EDGE - width) / 2));
  };
  const place = (width: number, x: number): DeviceRect => {
    const height = width / aspect(device);
    return height > maxHeight + 1 ? { x, y: area.top, width, height, overflows: true } : { x, y: area.height - EDGE - height, width, height };
  };
  const result: DeviceRect[] = new Array(devices.length);
  const hideOthers = () => {
    const shared = shareWidth(devices, area);
    for (const index of others) result[index] = { ...shared[index], hidden: true };
    result[lead] = alone();
    return result;
  };
  if (!others.length) return hideOthers();

  if (aspect(device) > 1) {
    // A wide screen takes the width; the others stand in a column after it.
    const fullColumn = (maxHeight - GAP * (others.length - 1)) / sum(others.map(index => 1 / aspect(devices[index])));
    const column = Math.min(fullColumn, (area.width - area.start) * 0.26, ...others.map(index => devices[index].width));
    const x = area.start + gutter(device);
    const width = Math.min(device.width, maxHeight * aspect(device), area.width - x - GAP - GUTTER - column - EDGE);
    if (column < MIN_BESIDE || width < shareWidth(devices, area)[lead].width * 1.15) return hideOthers();
    result[lead] = place(width, x);
    const from = x + width + GAP + GUTTER;
    const columnX = from + Math.max(0, (area.width - EDGE - from - column) / 2);
    let y = area.height - EDGE - sum(others.map(index => column / aspect(devices[index]))) - GAP * (others.length - 1);
    for (const index of others) {
      const height = column / aspect(devices[index]);
      result[index] = { x: columnX, y, width: column, height, stacked: true };
      y += height + GAP;
    }
    return result;
  }

  const lone = alone();
  const x = area.start + gutter(device);
  // A phone is shown at 100%, even where that runs off the bottom.
  const next = shareWidth(others.map(index => devices[index]), { ...area, start: x + lone.width + GAP });
  if (next.some(rect => rect.width < MIN_BESIDE) || area.width - x - lone.width < MIN_BESIDE) return hideOthers();
  result[lead] = place(lone.width, x);
  others.forEach((index, position) => { result[index] = next[position]; });
  return result;
}

/**
 * A panel never covers a page: it opens above the shortest device, or, where
 * there is no such space, the devices move over to make room for it.
 */
export function layoutWorkspace(devices: LayoutDevice[], area: LayoutArea, { lead = -1, panel = false }: { lead?: number; panel?: boolean } = {}): { devices: DeviceRect[]; panel: LayoutRect | null } {
  const arrange = (within: LayoutArea) => lead >= 0 ? enlargeDevice(devices, lead, within) : shareWidth(devices, within);
  const rects = arrange(area);
  if (!panel) return { devices: rects, panel: null };
  const above = rects
    .filter(rect => !rect.hidden && !rect.stacked && rect.width >= PANEL_MIN_WIDTH && rect.y - area.top - EDGE >= PANEL_MIN_HEIGHT)
    .sort((left, right) => right.y - left.y)[0];
  if (above) return { devices: rects, panel: { x: above.x - 2, y: area.top, width: above.width + 2, height: above.y - area.top - EDGE } };
  const width = Math.min(area.width - area.start - EDGE, Math.max(PANEL_MIN_WIDTH, Math.min(380, area.width * 0.3)));
  const beside = area.width - area.start - EDGE - width;
  const box = { x: area.width - EDGE - width, y: area.top, width, height: area.height - area.top - EDGE };
  // In a window too small for both, the panel comes first and closes again with one tap.
  return beside < 140 ? { devices: rects, panel: box } : { devices: arrange({ ...area, width: area.width - width - GAP }), panel: box };
}

/** The live page, its design beside it (`pair`), and the comparison's own panel. */
export function layoutCompare(device: LayoutDevice, area: LayoutArea, pair: boolean): { page: LayoutRect; design: LayoutRect | null; panel: LayoutRect; beside: boolean } {
  const between = 60;
  const beforePanel = 44;
  const lowPanel = 232;
  const count = pair ? 2 : 1;
  const maxHeight = area.height - area.top - EDGE;
  const x = area.start + GUTTER;
  const used = pair ? between : 0;
  const widthFor = (height: number, width: number) => Math.max(60, Math.min(device.width, height * aspect(device), width / count));
  const besideWidth = widthFor(maxHeight, area.width - x - used - beforePanel - PANEL_MIN_WIDTH - EDGE);
  const aboveWidth = widthFor(maxHeight - lowPanel - EDGE, area.width - x - used - EDGE);
  const beside = besideWidth >= aboveWidth;
  const width = beside ? besideWidth : aboveWidth;
  const height = width / aspect(device);
  const spare = area.width - x - used - width * count - EDGE - (beside ? beforePanel + PANEL_MIN_WIDTH : 0);
  const from = x + Math.max(0, beside ? Math.min(54, spare / 2) : spare / 2);
  const y = beside ? area.height - EDGE - height : area.top;
  const page = { x: from, y, width, height };
  const design = pair ? { x: from + width + between, y, width, height } : null;
  const end = (design ?? page).x + width;
  const panelWidth = Math.min(440, area.width - EDGE - (beside ? end + beforePanel : area.start + EDGE));
  return {
    page, design, beside,
    panel: { x: area.width - EDGE - panelWidth, y: beside ? area.top : y + height + EDGE, width: panelWidth, height: beside ? maxHeight : area.height - EDGE - (y + height + EDGE) },
  };
}
