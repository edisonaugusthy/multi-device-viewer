import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useI18n } from "../../app/i18n";
import { getViewerEventTarget } from "../../app/viewer-context";
import type { Device, Orientation, Size } from "../../domain/device/device.types";
import type { LayoutRect } from "../../domain/simulator/workspace-layout";
import { AdjustIcon, CloseIcon, LinkIcon, PencilIcon, UploadIcon } from "../icons";
import { placeDesign, sizeDesign, type DesignFit, type DesignFrame, type DesignSize } from "../interactions/design-frame";
import { DeviceFrame, deviceSides, estimateDeviceFrameSize } from "./DeviceFrame";
import { tapeStyle } from "./DeviceTools";
import { barIcon, cx, focusRing, IconButton, PanelHeader, popoverPanel, primaryButton, Segmented, softButton, Switch } from "./ui";

export type CompareMode = "side-by-side" | "overlay";
export type CompareBlend = "normal" | "difference";

export function readDesignFile(file: File | undefined, onLoad: (image: string, name: string) => void) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => { if (typeof reader.result === "string") onLoad(reader.result, file.name); };
  reader.readAsDataURL(file);
}

/** The design, in the same device beside the live page; empty, it takes one by click, drop or paste. */
export function DesignPane({ image, device, viewport, orientation, framed, dark, rect, scrollTop, onImage, onAdd }: {
  image?: string;
  device: Device;
  viewport: Size;
  orientation: Orientation;
  framed: boolean;
  dark: boolean;
  rect: LayoutRect;
  /** Where the live page is scrolled to, in its own CSS pixels. */
  scrollTop?: number;
  onImage: (image: string, name: string) => void;
  onAdd: () => void;
}) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const frame = estimateDeviceFrameSize({ device, showFrame: framed, showStatusBar: false, showUrlBar: false, viewportSize: viewport });
  const scale = rect.width / frame.width;
  const { corner, inset } = deviceSides(device, frame, viewport, orientation, framed);

  useEffect(() => {
    if (image) return;
    const onPaste = (event: Event) => {
      const file = Array.from((event as ClipboardEvent).clipboardData?.files ?? []).find(candidate => candidate.type.startsWith("image/"));
      if (file) readDesignFile(file, onImage);
    };
    const target = getViewerEventTarget();
    target.addEventListener("paste", onPaste);
    return () => target.removeEventListener("paste", onPaste);
  }, [image, onImage]);

  useEffect(() => {
    if (scrollTop !== undefined && scrollRef.current) scrollRef.current.scrollTop = scrollTop;
  }, [scrollTop]);

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    readDesignFile(Array.from(event.dataTransfer.files).find(file => file.type.startsWith("image/")), onImage);
  }

  return (
    <div data-design-pane className="mdv-place absolute" style={{ insetInlineStart: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
      <div dir="ltr" className="absolute left-0 top-0" style={{ width: frame.width, height: frame.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <DeviceFrame device={device} showFrame={framed} showStatusBar={false} showBattery={false} showUrlBar={false} darkMode={dark} url="" viewportSize={viewport} orientation={orientation}
          pageSurfaces={image ? undefined : { top: "var(--mdv-surface)", bottom: "var(--mdv-surface)", topIsDark: dark, bottomIsDark: dark }}>
          {image ? (
            <div ref={scrollRef} className="size-full overflow-y-auto overflow-x-hidden bg-white [scrollbar-width:none]">
              <img src={image} alt={t("importedDesignReference")} draggable={false} className="block w-full" />
            </div>
          ) : <div className="size-full bg-surface" />}
        </DeviceFrame>
      </div>
      {!image && (
        <button type="button" data-add-design onClick={onAdd}
          onDragEnter={event => { event.preventDefault(); setDragging(true); }}
          onDragOver={event => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cx("absolute inset-0 grid place-content-center justify-items-center gap-2 rounded-3xl p-8 text-center text-[15px] font-[650] text-ink", dragging && "bg-press", focusRing)}>
          <UploadIcon size={24} />
          <span>{t("addDesignFor", { name: device.name })}</span>
          <span className="text-[13.5px] font-medium text-muted">{t("dropDesignHint")}</span>
        </button>
      )}
      <div className="absolute" style={{ insetInlineStart: inset * scale - 25, top: inset >= 40 ? 4 : Math.min(46, corner * scale + 8) }}>
        <span style={tapeStyle("paper")} className="block whitespace-nowrap rounded-[7px] pt-[9px] pb-[9px] font-condensed text-[13.5px] font-[650] leading-[22px] [writing-mode:vertical-rl]">{t("theDesign")}</span>
      </div>
    </div>
  );
}

/** Everything the comparison needs, in one panel that never covers the page or the design. */
export function ComparePanel({ rect, bottom, mode, opacity, blend, adjusting, scrollLinked, image, fileName,
  onModeChange, onOpacityChange, onBlendChange, onAdjustingChange, onScrollLinkedChange, onAddDesign, onMarkUp, onRemove, onClose, children }: {
  /** The room it may use; it stands on the floor beside the devices, or hangs below them. */
  rect: LayoutRect;
  /** Distance from the window's lower edge, where it stands on the floor. */
  bottom?: number;
  mode: CompareMode;
  opacity: number;
  blend: CompareBlend;
  adjusting: boolean;
  scrollLinked: boolean;
  image?: string;
  fileName?: string;
  onModeChange: (mode: CompareMode) => void;
  onOpacityChange: (opacity: number) => void;
  onBlendChange: (blend: CompareBlend) => void;
  onAdjustingChange: (adjusting: boolean) => void;
  onScrollLinkedChange: (linked: boolean) => void;
  onAddDesign: () => void;
  onMarkUp: (image: string) => void;
  onRemove: () => void;
  onClose: () => void;
  /** The exact position and size, while the design is being adjusted. */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section data-compare-panel aria-label={t("comparisonControls")} className={cx(popoverPanel, "absolute z-40")}
      style={{ insetInlineStart: rect.x, width: rect.width, maxHeight: rect.height, ...(bottom === undefined ? { top: rect.y } : { bottom }) }}>
      <PanelHeader title={t("compareTitle")} closeLabel={t("backToWorkspace")} onClose={onClose} />
      <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto px-[18px] pb-[18px] pt-1">
        <Segmented label={t("comparisonMode")} value={mode} onChange={onModeChange}
          options={[{ value: "side-by-side", label: t("sideBySide") }, { value: "overlay", label: t("overlay") }]} />
        {mode === "side-by-side" && (
          <div className="flex items-center justify-between gap-3 text-base font-semibold">
            <span>{t("scrollDesignWithPage")}</span>
            <Switch checked={scrollLinked} onChange={onScrollLinkedChange} label={t("scrollDesignWithPage")} />
          </div>
        )}
        {mode === "overlay" && image && <>
          <label className="flex items-center gap-3 text-base font-semibold">
            {t("opacity")}
            <input type="range" min={0} max={100} step={5} value={opacity} aria-label={t("designOverlayOpacity")}
              onChange={event => onOpacityChange(Number(event.target.value))} className="mdv-range min-w-0 flex-1" />
            <span className="w-11 text-end font-condensed text-[15px] font-medium tabular-nums">{opacity}%</span>
          </label>
          <Segmented size="sm" label={t("blend")} value={blend} onChange={onBlendChange}
            options={[{ value: "normal", label: t("normal") }, { value: "difference", label: t("difference"), title: t("differenceHint") }]} />
          {!adjusting && <button type="button" aria-pressed={false} title={t("adjustDesignHint")} onClick={() => onAdjustingChange(true)} className={softButton}><AdjustIcon size={16} />{t("adjustDesign")}</button>}
          {children}
        </>}
        {image ? (
          <div className="flex items-center gap-1">
            <span title={fileName} className="line-clamp-2 min-w-0 flex-1 text-[15px] font-medium leading-5 text-muted [overflow-wrap:anywhere]">{fileName}</span>
            <button type="button" onClick={() => onMarkUp(image)} aria-label={t("markFeedback")} title={t("markFeedback")} className={barIcon}><PencilIcon size={17} /></button>
            <button type="button" onClick={onRemove} aria-label={t("removeDesign")} title={t("removeDesign")} className={barIcon}><CloseIcon size={17} /></button>
            <button type="button" onClick={onAddDesign} className={cx(softButton, "ms-1")}><UploadIcon size={16} />{t("replaceDesign")}</button>
          </div>
        ) : mode === "overlay" && <button type="button" onClick={onAddDesign} className={primaryButton}><UploadIcon size={16} />{t("addDesignToOverlay")}</button>}
      </div>
    </section>
  );
}

/**
 * Exact control over the overlaid design while it is being adjusted: fit
 * presets, position and size in CSS pixels of the screen, and a reset.
 */
export function DesignAdjustPanel({ frame, screen, canReset, onFrameChange, onFit, onReset, onClose }: {
  frame: DesignFrame;
  screen: DesignSize;
  canReset: boolean;
  onFrameChange: (frame: DesignFrame) => void;
  onFit: (fit: DesignFit) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [keepRatio, setKeepRatio] = useState(true);
  const fits: Array<{ fit: DesignFit; label: string; hint: string }> = [
    { fit: "width", label: t("fitWidth"), hint: t("fitWidthHint") },
    { fit: "screen", label: t("fitScreen"), hint: t("fitScreenHint") },
    { fit: "stretch", label: t("stretchToScreen"), hint: t("stretchToScreenHint") },
  ];
  return (
    <section role="group" aria-label={t("adjustDesign")} title={t("designDragHint")} data-design-adjust-panel
      className="rounded-2xl bg-press p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-[650]">{t("adjustDesign")}</h3>
        <IconButton size="sm" label={t("done")} onClick={onClose}><CloseIcon size={14} /></IconButton>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {fits.map(({ fit, label, hint }) => (
          <button key={fit} type="button" data-design-fit={fit} title={hint} onClick={() => onFit(fit)}
            className={cx(softButton, "h-8 px-1 text-[13px]")}>
            {label}
          </button>
        ))}
      </div>
      <div title={t("designFrameUnits")} className="mt-3 grid grid-cols-[56px_1fr_1fr_28px] items-center gap-x-1.5 gap-y-2">
        <span className="text-[13px] font-semibold">{t("designPosition")}</span>
        <NumberField name={`${t("designPosition")} X`} prefix="X" value={frame.x} onChange={x => onFrameChange(placeDesign(frame, { x }, screen))} />
        <NumberField name={`${t("designPosition")} Y`} prefix="Y" value={frame.y} onChange={y => onFrameChange(placeDesign(frame, { y }, screen))} />
        <span />
        <span className="text-[13px] font-semibold">{t("designSize")}</span>
        <NumberField name={`${t("designSize")} W`} prefix="W" value={frame.width} onChange={width => onFrameChange(sizeDesign(frame, { width }, keepRatio))} />
        <NumberField name={`${t("designSize")} H`} prefix="H" value={frame.height} onChange={height => onFrameChange(sizeDesign(frame, { height }, keepRatio))} />
        <IconButton size="sm" label={t("keepProportions")} pressed={keepRatio} onClick={() => setKeepRatio(value => !value)}><LinkIcon size={13} /></IconButton>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button type="button" onClick={onReset} disabled={!canReset} title={t("resetOverlayHint")}
          className={cx("h-8 rounded-xl px-3 text-[14px] font-semibold text-ink hover:bg-press disabled:cursor-not-allowed disabled:opacity-40", focusRing)}>
          {t("reset")}
        </button>
        <button type="button" onClick={onClose} className={cx("h-8 rounded-xl bg-primary px-3.5 text-[14px] font-semibold text-on-primary hover:opacity-90", focusRing)}>{t("done")}</button>
      </div>
    </section>
  );
}

// Typing keeps the draft until it parses, so a cleared field does not snap back.
function NumberField({ name, prefix, value, onChange }: { name: string; prefix: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex h-8 min-w-0 items-center gap-1 rounded-[10px] bg-press px-2.5 focus-within:ring-2 focus-within:ring-line">
      <span aria-hidden="true" className="text-[13px] text-muted">{prefix}</span>
      <input
        type="number"
        step={1}
        inputMode="numeric"
        aria-label={name}
        value={draft ?? String(Math.round(value))}
        onChange={event => {
          setDraft(event.target.value);
          const next = Number(event.target.value);
          if (event.target.value.trim() !== "" && Number.isFinite(next)) onChange(next);
        }}
        onBlur={() => setDraft(null)}
        className="w-full min-w-0 bg-transparent font-condensed text-[14px] tabular-nums text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
    </label>
  );
}
