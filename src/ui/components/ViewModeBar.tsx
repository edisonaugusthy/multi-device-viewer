import { useI18n } from "../../app/i18n";
import { ChevronLeftIcon, ChevronRightIcon, EyeIcon, GridIcon, MinusIcon, PlusIcon } from "../icons";
import { barButton, barDivider, barIcon, cx } from "./ui";

/**
 * Hiding the controls leaves the devices, their names and one small button in
 * the corner. It brings the controls back; resting on it, or reaching it with
 * the keyboard, also offers one device or all, stepping and zoom.
 */
export function ViewModeBar({ single, position, canStep, onShowAll, onShowOne, onPrevious, onNext, onExit, showModes = true, zoomLabel, onZoomOut, onZoomIn, onZoomReset }: {
  showModes?: boolean;
  zoomLabel?: string;
  onZoomOut?: () => void;
  onZoomIn?: () => void;
  onZoomReset?: () => void;
  single: boolean;
  position: string;
  canStep: boolean;
  onShowAll: () => void;
  onShowOne: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onExit: () => void;
}) {
  const { t } = useI18n();
  return (
    <div role="toolbar" aria-label={t("viewModeControls")} data-view-mode-bar
      className="group/viewbar mdv-glass absolute bottom-1.5 start-1.5 z-50 flex max-w-[calc(100%-12px)] items-center rounded-2xl p-0.5 text-ink">
      <button type="button" data-exit-view-only aria-label={t("showControls")} aria-keyshortcuts="Escape" title={t("showControls")} onClick={onExit} className={barIcon}><EyeIcon size={19} /></button>
      <div className="hidden min-w-0 items-center gap-0.5 overflow-x-auto ps-0.5 [scrollbar-width:none] group-hover/viewbar:flex group-has-[:focus-visible]/viewbar:flex">
        {showModes && (
          <button type="button" aria-pressed={single} onClick={single ? onShowAll : onShowOne} className={barButton}>
            {single && <GridIcon size={16} />}{t(single ? "viewAll" : "viewOne")}
          </button>
        )}
        {single && canStep && <>
          <button type="button" onClick={onPrevious} aria-label={t("previousDevice")} title={t("previousDevice")} className={barIcon}><ChevronLeftIcon size={17} className="rtl:rotate-180" /></button>
          <span dir="ltr" className="min-w-9 text-center font-condensed text-sm font-[650] tabular-nums">{position}</span>
          <button type="button" onClick={onNext} aria-label={t("nextDevice")} title={t("nextDevice")} className={barIcon}><ChevronRightIcon size={17} className="rtl:rotate-180" /></button>
        </>}
        {single && onZoomOut && onZoomIn && <>
          <span aria-hidden="true" className={barDivider} />
          <button type="button" onClick={onZoomOut} aria-label={t("zoomOut")} title={t("zoomOut")} className={barIcon}><MinusIcon size={17} strokeWidth={2} /></button>
          <button type="button" onClick={onZoomReset} title={t("resetFit")} className={cx(barButton, "min-w-12 justify-center px-1 font-condensed tabular-nums")}>{zoomLabel}</button>
          <button type="button" onClick={onZoomIn} aria-label={t("zoomIn")} title={t("zoomIn")} className={barIcon}><PlusIcon size={17} strokeWidth={2} /></button>
        </>}
      </div>
    </div>
  );
}
