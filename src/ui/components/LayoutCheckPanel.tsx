import { useContext, useEffect, useState } from "react";
import { useI18n } from "../../app/i18n";
import { formatOverflow, type LayoutProblemGroup } from "../../domain/layout-check/layout-check";
import { MAX_PROBLEMS } from "../../domain/layout-check/layout-check.types";
import type { LayoutCheckView } from "../hooks/useLayoutCheck";
import { formatCause } from "../../domain/layout-check/layout-cause";
import { AlertIcon, CheckIcon, CopyIcon, FixPromptIcon, ReloadIcon } from "../icons";
import { shortName } from "./PreviewCard";
import { ProblemsSwitch, type ProblemsSwitchProps } from "./ProblemsSwitch";
import { cx, focusRing, PanelHeader, PanelSlotContext, popoverPanel, primaryButton, slotStyle, softButton, Switch } from "./ui";
import { useFormatters } from "./VisualChecks";

/** The docked list of elements that make the page scroll sideways, one culprit per row with the devices it fails on. */
export function LayoutCheckPanel({ view, kinds, marks, onClose, onCheckAgain, onSelect, onFixPrompt, onFixAll, onAfterReloadChange }: {
  view: LayoutCheckView;
  /** The switch between errors and the layout check. */
  kinds: ProblemsSwitchProps;
  /** Each device's own colour and width, as on its name. */
  marks: Map<string, { tape: string; width: number }>;
  onClose: () => void;
  onCheckAgain: () => void;
  onSelect: (key: string | null) => void;
  onFixPrompt: (group: LayoutProblemGroup) => void;
  onFixAll: () => void;
  onAfterReloadChange: (on: boolean) => void;
}) {
  const { t } = useI18n();
  const slot = useContext(PanelSlotContext);
  const format = useFormatters();
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const { totals, checking, groups } = view;
  const when = view.checkedAt ? format.ago(view.checkedAt) : "";
  const checkedDevices = view.devices.filter(device => device.status === "done");
  const problemsLabel = totals.problems === 1 ? t("layoutProblemOne") : t("layoutProblemMany", { count: totals.problems });
  const subtitle = checking
    ? t("layoutCheckingDevices", { count: totals.total })
    : checkedDevices.length === 0
      ? t("layoutNotChecked")
      : totals.problems > 0
        ? t("layoutSummary", { problems: problemsLabel, affected: totals.affected, total: totals.total, when })
        : t("layoutCleanSummary", { count: checkedDevices.length, when });

  return (
    <aside data-layout-check-panel aria-label={t("layoutCheck")} className={cx(popoverPanel, "fixed z-40")} style={slot ? slotStyle(slot, true) : undefined}>
      <PanelHeader title={!checking && totals.problems > 0 ? problemsLabel : t("layoutCheck")} closeLabel={t("closeLayoutCheck")} onClose={onClose}>
        {!checking && groups.length > 1 && (
          <button type="button" data-layout-fix-all onClick={onFixAll} className={primaryButton}><FixPromptIcon size={17} />{t("problemsFixAll", { count: groups.length })}</button>
        )}
      </PanelHeader>
      <ProblemsSwitch {...kinds} />
      {/* With problems listed, the title, the marks beside the devices and the list already say this. */}
      <p role="status" className={groups.length > 0 && !checking ? "sr-only" : "shrink-0 px-[18px] pb-2 text-[13.5px] text-muted"}>{subtitle}</p>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {checking ? (
          <ol className="grid gap-1 p-3">
            {view.devices.map(device => (
              <li key={device.slotId} className="flex h-9 items-center gap-2.5 px-1.5 text-[14.5px]">
                {device.status === "checking"
                  ? <span aria-hidden="true" className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-accent-line border-t-accent motion-reduce:animate-none" />
                  : device.status === "done"
                    ? <span className="shrink-0 text-accent"><CheckIcon size={14} /></span>
                    : <span className="shrink-0 text-warn"><AlertIcon size={14} /></span>}
                <span className="font-semibold">{shortName(device.name)}</span>
                <span className="ms-auto text-muted">
                  {device.status === "checking" ? t("layoutChecking") : device.status === "done"
                    ? (device.count === 0 ? t("layoutFits") : device.count === 1 ? t("layoutProblemOne") : t("layoutProblemMany", { count: device.count }))
                    : t("layoutNotChecked")}
                </span>
              </li>
            ))}
          </ol>
        ) : groups.length > 0 ? (
          <ol className="grid gap-1 px-2 pb-2">
            {groups.map(group => {
              const on = view.selected === group.key;
              const cause = view.causes[group.key];
              return (
                <li key={group.key} className={cx("relative flex flex-col gap-2.5 rounded-2xl p-2.5", on && "bg-press")}>
                  <button type="button" aria-pressed={on} onClick={() => onSelect(on ? null : group.key)} className={cx("rounded-lg text-start", focusRing)}>
                    <span className="block text-[17px] font-[650] leading-[23px]">{t(group.overflowLeft ? "layoutOverflowLeft" : "layoutOverflowRight")}</span>
                    <span dir="ltr" className="mt-0.5 block truncate font-mono text-[13px] text-muted">{group.selector} · {Math.round(group.width)}×{Math.round(group.height)}</span>
                  </button>
                  <span className="flex flex-wrap gap-1.5">
                    {checkedDevices.map(device => {
                      const found = group.devices.find(item => item.slotId === device.slotId);
                      const mark = marks.get(device.slotId);
                      return (
                        <span key={device.slotId} title={shortName(device.name)} style={found && mark ? { background: mark.tape } : undefined}
                          className={cx("flex min-w-[88px] flex-1 items-center justify-between gap-2 rounded-[10px] px-2.5 py-[7px] font-condensed text-sm font-[650] leading-[18px]", found ? "text-on-tape" : "bg-press text-ink")}>
                          <span dir="ltr" className="tabular-nums">{mark?.width ?? shortName(device.name)}</span>
                          <span dir="ltr" className="font-medium">{found ? formatOverflow(found.overflow) : t("layoutFits")}</span>
                        </span>
                      );
                    })}
                  </span>
                  {cause && (
                    <span data-layout-cause className="grid min-w-0 font-mono text-[13px] leading-[19px]" title={t("layoutCausedBy")}>
                      <code dir="ltr" className="break-all">{formatCause(cause)}</code>
                      {cause.source && <span dir="ltr" title={cause.source} className="truncate text-muted">{cause.source}</span>}
                    </span>
                  )}
                  <span className="flex flex-wrap gap-2">
                    <button type="button" data-layout-fix onClick={() => onFixPrompt(group)} aria-label={t("problemsFixFor", { title: group.selector })} className={groups.length > 1 ? softButton : primaryButton}>
                      <FixPromptIcon size={16} />{t("problemsFix")}
                    </button>
                    <button type="button" className={softButton}
                      onClick={() => void navigator.clipboard.writeText(group.selector).then(() => setCopied(group.key)).catch(() => undefined)}>
                      {copied === group.key ? <CheckIcon size={16} /> : <CopyIcon size={16} />}{copied === group.key ? t("copied") : t("layoutCopySelector")}
                    </button>
                  </span>
                </li>
              );
            })}
            {view.truncated && (
              <li className="px-2.5 py-1.5 text-[13.5px] text-muted">{t("layoutTruncated", { count: MAX_PROBLEMS })}</li>
            )}
            {checkedDevices.filter(device => device.count === 0).map(device => (
              <li key={device.slotId} className="flex items-center gap-2 px-2.5 py-1.5 text-[13.5px] text-muted">
                <span className="text-accent"><CheckIcon size={13} /></span>
                {t("layoutDeviceFits", { name: shortName(device.name) })}
              </li>
            ))}
            {view.devices.filter(device => device.status === "failed").map(device => (
              <li key={device.slotId} className="flex items-start gap-2 px-2.5 py-1.5 text-[13.5px] text-muted">
                <span className="mt-px text-warn"><AlertIcon size={13} /></span>
                <span><b className="font-semibold text-ink-2">{shortName(device.name)}</b> · {t("layoutNotChecked")}. {t("layoutNotCheckedHelp")}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-5 py-8 text-center">
            {checkedDevices.length > 0 ? <>
              <span aria-hidden="true" className="mb-1 grid size-11 place-items-center rounded-full bg-accent-soft text-accent"><CheckIcon size={22} strokeWidth={2.6} /></span>
              <span role="status" className="text-[17px] font-[650]">{t("layoutCleanTitle")}</span>
              <span className="max-w-[30ch] text-[14px] leading-snug text-muted">{t("layoutCleanHelp", { count: checkedDevices.length })}</span>
            </> : <>
              <span aria-hidden="true" className="mb-1 grid size-11 place-items-center rounded-full bg-warn-soft text-warn"><AlertIcon size={20} /></span>
              <span role="status" className="text-[17px] font-[650]">{t("layoutNotChecked")}</span>
              <span className="max-w-[30ch] text-[14px] leading-snug text-muted">{t("layoutNotCheckedHelp")}</span>
            </>}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-line-soft px-[18px] py-2.5" title={t("layoutCheckHelp")}>
        <button type="button" onClick={onCheckAgain} disabled={checking} className={softButton}><ReloadIcon size={16} />{t("layoutCheckAgain")}</button>
        <span className="min-w-0 flex-1 text-end text-[13.5px] font-semibold leading-tight">{t("layoutAfterReload")}</span>
        <Switch checked={view.afterReload} onChange={onAfterReloadChange} label={t("layoutAfterReload")} />
      </div>
    </aside>
  );
}
