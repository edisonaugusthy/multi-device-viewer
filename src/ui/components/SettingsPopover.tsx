import { useCallback, useRef, type ReactNode, type RefObject } from "react";
import { SUPPORTED_LOCALES, useI18n, type AppLocale } from "../../app/i18n";
import { HelpIcon, LockIcon, TourIcon, WhatsNewIcon } from "../icons";
import { cx, Dropdown, focusRing, PanelHeader, positionStyle, popoverPanel, Segmented, Switch, useAnchoredPosition, useDismiss } from "./ui";

export type BrowserBarPosition = "bottom" | "top";
export type Theme = "light" | "dark" | "system";

export function SettingsPopover({
  open, anchorRef, theme, browserBar, freeView, autoReload, solidControls, onClose, onThemeChange, onBrowserBarChange, onFreeViewChange, onAutoReloadChange, onSolidControlsChange, onHelp, onTour, onWhatsNew, onPermissions,
}: {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  theme: Theme;
  browserBar: BrowserBarPosition;
  /** Device frames (Device) or bare pages (Free); absent where the switch lives elsewhere. */
  freeView?: boolean;
  /** Reload the devices when a local site's files change. */
  autoReload: boolean;
  /** The controls without their glass look. */
  solidControls: boolean;
  onClose: () => void;
  onThemeChange: (theme: Theme) => void;
  onBrowserBarChange: (position: BrowserBarPosition) => void;
  onFreeViewChange?: (free: boolean) => void;
  onAutoReloadChange: (enabled: boolean) => void;
  onSolidControlsChange: (solid: boolean) => void;
  onHelp: () => void;
  onTour: () => void;
  onWhatsNew?: () => void;
  onPermissions: () => void;
}) {
  const { locale, setLocale, t } = useI18n();
  const panelRef = useRef<HTMLDivElement>(null);
  const position = useAnchoredPosition(anchorRef, open, 340, "center");
  const dismiss = useCallback(() => onClose(), [onClose]);
  useDismiss(open, [panelRef, anchorRef], dismiss);
  if (!open) return null;

  const run = (action: () => void) => () => { onClose(); action(); };

  return (
    <div ref={panelRef} role="dialog" aria-label={t("settings")} className={cx(popoverPanel, "fixed")} style={positionStyle(position)}>
      <PanelHeader title={t("settings")} closeLabel={t("close")} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-2 pt-0.5">
        <Segmented label={t("theme")} value={theme} onChange={onThemeChange} className="mb-2"
          options={[{ value: "light", label: t("light") }, { value: "dark", label: t("dark") }, { value: "system", label: t("systemTheme") }]} />
        <SettingRow label={t("autoReload")} title={t("tipAutoReload")}>
          <Switch checked={autoReload} onChange={onAutoReloadChange} label={t("autoReload")} />
        </SettingRow>
        <SettingRow label={t("browserBar")}>
          <Segmented size="sm" label={t("browserBar")} value={browserBar} onChange={onBrowserBarChange}
            options={[{ value: "bottom", label: t("bottomBrowser") }, { value: "top", label: t("topBrowser") }]} />
        </SettingRow>
        {onFreeViewChange && (
          <SettingRow label={t("deviceFrames")} title={t(freeView ? "tipFreeView" : "tipDeviceView")}>
            <Switch checked={!freeView} onChange={frames => onFreeViewChange(!frames)} label={t("deviceFrames")} />
          </SettingRow>
        )}
        <SettingRow label={t("solidControls")}>
          <Switch checked={solidControls} onChange={onSolidControlsChange} label={t("solidControls")} />
        </SettingRow>
        <SettingRow label={t("language")}>
          <Dropdown up label={t("language")} value={locale} onChange={setLocale} className="min-w-0 max-w-[190px]" options={SUPPORTED_LOCALES.map(option => ({ value: option.code as AppLocale, label: option.name }))} />
        </SettingRow>
        <div className="-mx-2.5 mt-1.5 flex flex-wrap gap-0.5 border-t border-line-soft pt-1.5">
        <FooterAction icon={<HelpIcon size={15} />} label={t("helpAndFeedback")} onClick={run(onHelp)} />
        <FooterAction icon={<TourIcon size={15} />} label={t("featureTour")} onClick={run(onTour)} />
        {onWhatsNew && <FooterAction icon={<WhatsNewIcon size={15} />} label={t("whatsNew")} onClick={run(onWhatsNew)} />}
        <FooterAction icon={<LockIcon size={15} strokeWidth={2} />} label={t("permissions")} onClick={run(onPermissions)} />
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, title, children }: { label: ReactNode; title?: string; children: ReactNode }) {
  return (
    <div title={title} className="flex min-h-10 items-center justify-between gap-3">
      <span className="text-base font-semibold leading-tight">{label}</span>
      {children}
    </div>
  );
}

function FooterAction({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cx("flex h-9 min-w-0 items-center gap-2 rounded-xl px-2.5 text-start text-[14px] font-semibold text-ink hover:bg-press [&>svg]:shrink-0", focusRing)}>
      {icon}<span className="truncate">{label}</span>
    </button>
  );
}
