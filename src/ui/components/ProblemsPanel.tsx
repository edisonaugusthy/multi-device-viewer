import { getViewerRoot } from "../../app/viewer-context";
import { copyText } from "../../app/copy-text";
import { useEffect, useState, useRef } from "react";
import { useI18n, type TranslationKey } from "../../app/i18n";
import type { ProblemKind } from "../../domain/simulator/preview-diagnostics";
import type { ProblemGroup } from "../hooks/useProblems";
import { CheckIcon, CopyIcon, FixPromptIcon } from "../icons";
import { shortName } from "./PreviewCard";
import { ProblemsSwitch, type ProblemsSwitchProps } from "./ProblemsSwitch";
import { cx, Dropdown, focusRing, PanelHeader, popoverPanel, primaryButton, softButton, useSlotStyle } from "./ui";

const KIND_FILTERS: Array<[ProblemKind, TranslationKey]> = [["error", "problemsErrors"], ["request", "problemsRequests"], ["warning", "problemsWarnings"]];

/**
 * The Problems panel, in the room the workspace made for it: errors and failed
 * requests per device. One row picks the kinds and the device, and each
 * problem has its own Fix.
 */
export function ProblemsPanel({ view, kinds, onClose, onFix, onFixAll }: {
  view: {
    device: string | null; kinds: ReadonlySet<ProblemKind>; counts: Record<ProblemKind, number>; groups: ProblemGroup[]; total: number;
    clean: Array<{ slotId: string; name: string }>;
    devices: Array<{ slotId: string; name: string; count: number }>;
    setDevice: (slotId: string | null) => void; toggleKind: (kind: ProblemKind) => void;
  };
  kinds: ProblemsSwitchProps;
  onClose: () => void;
  onFix: (group: ProblemGroup) => void;
  onFixAll: () => void;
}) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLElement>(null);
  const style = useSlotStyle(panelRef, () => getViewerRoot().querySelector<HTMLElement>("[data-issues-toggle]"));
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const deviceName = view.device ? view.groups.flatMap(group => group.devices).find(item => item.slotId === view.device)?.name ?? view.clean.find(item => item.slotId === view.device)?.name : undefined;
  const filtered = view.device !== null && !view.devices.some(device => device.slotId === view.device);

  return (
    <aside ref={panelRef} data-problems-panel aria-label={t("problemsTitle")} className={cx(popoverPanel, "fixed z-40")} style={style}>
      <PanelHeader title={<>{t("problemsTitle")}{view.total > 0 && <span className="ms-2 font-condensed font-medium tabular-nums">{view.total}</span>}</>} closeLabel={t("problemsClose")} onClose={onClose}>
        {view.groups.length > 0 && (
          <button type="button" onClick={onFixAll} className={primaryButton}><FixPromptIcon size={17} />{t("problemsFixAll", { count: view.groups.length })}</button>
        )}
      </PanelHeader>
      <ProblemsSwitch {...kinds} />

      <div className="flex shrink-0 flex-wrap items-center gap-1 px-[18px] pb-2.5">
        <div role="group" aria-label={t("problemsShow")} className="flex min-w-0 flex-1 flex-wrap gap-1">
          {KIND_FILTERS.map(([kind, label]) => {
            const on = view.kinds.has(kind);
            return (
              <button key={kind} type="button" aria-pressed={on} onClick={() => view.toggleKind(kind)}
                className={cx("inline-flex h-8 items-center gap-1.5 rounded-[11px] px-2.5 text-[13.5px] font-semibold", on ? "bg-press text-ink" : "text-muted hover:text-ink", focusRing)}>
                <span aria-hidden="true" className={cx("size-2 rounded-[3px]", !on ? "bg-line" : kind === "warning" ? "bg-warn" : "bg-danger")} />
                {t(label)}<span className="font-condensed font-medium tabular-nums">{view.counts[kind]}</span>
              </button>
            );
          })}
        </div>
        {/* Every device's problems, or one device's. */}
        {(view.devices.length > 1 || view.device) && (
          <Dropdown label={t("devices")} value={view.device ?? ""} onChange={value => view.setDevice(value || null)} className="min-w-0 max-w-[190px]"
            options={[
              { value: "", label: t("allDevices") },
              ...view.devices.map(device => ({ value: device.slotId, label: `${shortName(device.name)} · ${device.count}` })),
              ...(filtered && deviceName ? [{ value: view.device!, label: shortName(deviceName) }] : []),
            ]} />
        )}
      </div>

      <ol className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain border-t border-line-soft px-2.5 py-1">
        {view.groups.map(group => {
          const expanded = open === group.key;
          const hasDetail = Boolean(group.stack?.length || group.response);
          const devices = group.devices.map(device => `${shortName(device.name)}${device.count > 1 ? ` ×${device.count}` : ""}`).join(", ");
          return (
            <li key={group.key} className="border-b border-line-soft py-1 last:border-b-0">
              <div className="flex items-start gap-1">
                <button type="button" aria-expanded={hasDetail ? expanded : undefined} disabled={!hasDetail}
                  onClick={() => setOpen(expanded ? null : group.key)}
                  className={cx("grid min-w-0 flex-1 grid-cols-[32px_minmax(0,1fr)] items-start gap-2.5 rounded-xl px-2 py-2 text-start", hasDetail && "hover:bg-press", focusRing)}>
                  <span aria-hidden="true" className={cx("grid h-5 place-items-center rounded-md text-[11.5px] font-bold",
                    group.kind === "warning" ? "bg-warn-soft text-warn" : "bg-red-500/10 text-danger")}>
                    {group.kind === "request" ? (group.status ?? "!") : group.kind === "warning" ? "!" : "JS"}
                  </span>
                  <span className="grid min-w-0 gap-1">
                    {/* Long addresses wrap anywhere and stop at two lines until opened. */}
                    <span dir="ltr" title={group.title}
                      className={cx("font-mono text-[13px] font-semibold leading-snug [overflow-wrap:anywhere]", !expanded && "line-clamp-2")}>{group.title}</span>
                    <span className="truncate text-[13px] text-muted">
                      {group.where && <span dir="ltr">{group.where} · </span>}{devices}
                    </span>
                  </span>
                </button>
                <button type="button" onClick={() => onFix(group)} aria-label={t("problemsFixFor", { title: group.title })} title={t("problemsFixFor", { title: group.title })}
                  className={cx("mt-1.5 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[11px] px-2.5 text-[13.5px] font-semibold text-ink hover:bg-press", focusRing)}>
                  <FixPromptIcon size={14} />{t("problemsFix")}
                </button>
              </div>
              {expanded && (
                <div className="grid gap-2 pb-2 pe-2 ps-[46px]">
                  <pre dir="ltr" className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 px-2.5 py-2 font-mono text-[12px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{[...group.stack ?? [], group.response ?? ""].filter(Boolean).join("\n")}</pre>
                  <button type="button" className={cx(softButton, "justify-self-start")}
                    onClick={() => void copyText([group.title, group.where, ...group.stack ?? [], group.response ?? ""].filter(Boolean).join("\n")).then(() => setCopied(group.key)).catch(() => undefined)}>
                    {copied === group.key ? <CheckIcon size={13} /> : <CopyIcon size={13} />}{copied === group.key ? t("copied") : t("problemsCopy")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
        {view.groups.length === 0 && (
          <li role="status" className="flex flex-col items-center gap-1.5 px-5 py-8 text-center">
            <span aria-hidden="true" className="mb-1 grid size-11 place-items-center rounded-full bg-accent-soft text-accent"><CheckIcon size={22} strokeWidth={2.6} /></span>
            <span className="text-[17px] font-[650]">{t("problemsNone")}</span>
          </li>
        )}
        {!view.device && view.groups.length > 0 && view.clean.map(device => (
          <li key={device.slotId} className="flex items-center gap-2 px-2 py-2 text-[13.5px] text-muted">
            <span className="text-accent"><CheckIcon size={13} /></span>{t("problemsDeviceClean", { name: shortName(device.name) })}
          </li>
        ))}
      </ol>

    </aside>
  );
}
