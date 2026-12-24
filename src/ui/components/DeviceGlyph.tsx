import type { Device } from "../../domain/device/device.types";
import { cx } from "./ui";

export type GlyphKind = "phone" | "tablet" | "laptop" | "desktop" | "tv" | "watch" | "custom" | "all" | "starred";

const GLYPH_CLASSES: Record<GlyphKind, string> = {
  phone: "h-4 w-[9px] rounded-[2px]",
  tablet: "h-[17px] w-[13px] rounded-[2px]",
  laptop: "h-[13px] w-5 rounded-[2px]",
  desktop: "h-3.5 w-5 rounded-[1px]",
  tv: "h-[11px] w-[18px] rounded-[1px]",
  watch: "h-[11px] w-[9px] rounded-[3px]",
  custom: "h-3.5 w-2.5 rounded-[1px] border-dashed",
  all: "size-3 rounded-[3px]",
  starred: "size-3 rounded-full",
};

const SMALL_GLYPH_CLASSES: Record<GlyphKind, string> = {
  phone: "h-[13px] w-[7px] rounded-[2px]",
  tablet: "h-3.5 w-2.5 rounded-[2px]",
  laptop: "h-2.5 w-4 rounded-[2px]",
  desktop: "h-[11px] w-4 rounded-[1px]",
  tv: "h-[9px] w-3.5 rounded-[1px]",
  watch: "h-[9px] w-[7px] rounded-[2px]",
  custom: "h-[11px] w-2 rounded-[1px] border-dashed",
  all: "size-2.5 rounded-[2px]",
  starred: "size-2.5 rounded-full",
};

export function glyphKindFor(device: Device): GlyphKind {
  if (device.brand === "Custom") return "custom";
  switch (device.type) {
    case "tablet": return "tablet";
    case "laptop": return "laptop";
    case "desktop": return "desktop";
    case "tv": return "tv";
    case "watch": return "watch";
    case "custom": return "custom";
    default: return "phone";
  }
}

// A small outline of a device's shape, used in lists and set summaries.
export function DeviceGlyph({ kind, small = false, className }: { kind: GlyphKind; small?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx("block shrink-0 border-[1.5px] border-current", small ? SMALL_GLYPH_CLASSES[kind] : GLYPH_CLASSES[kind], className)}
    />
  );
}

/** A device's outline for the controls: the same drawing on every system. */
export function DeviceSilhouette({ kind }: { kind: GlyphKind }) {
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (kind === "laptop") return <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden="true" {...line}><rect x="3" y="1" width="20" height="13" rx="2" /><path d="M1 16.5h24" /></svg>;
  if (kind === "desktop" || kind === "tv") return <svg width="26" height="20" viewBox="0 0 26 20" aria-hidden="true" {...line}><rect x="2" y="1" width="22" height="13" rx="2" /><path d="M13 14v4M8.5 18.5h9" /></svg>;
  if (kind === "watch") return <svg width="18" height="24" viewBox="0 0 18 24" aria-hidden="true" {...line}><rect x="2" y="5" width="14" height="14" rx="4" /><path d="M5 5V1h8v4M5 19v4h8v-4" /></svg>;
  if (kind === "tablet") return <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true" {...line}><rect x="1" y="1" width="16" height="20" rx="3" /></svg>;
  return <svg width="14" height="24" viewBox="0 0 14 24" aria-hidden="true" {...line} strokeDasharray={kind === "custom" ? "3 3.5" : undefined}><rect x="1" y="1" width="12" height="22" rx="3" /></svg>;
}
