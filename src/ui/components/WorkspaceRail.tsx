import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useI18n } from "../../app/i18n";
import { PRODUCT_SHORT_NAME } from "../../app/product";
import {
  AlertIcon,
  CameraIcon,
  CloseIcon,
  CompareIcon,
  EyeIcon,
  GridIcon,
  LinkIcon,
  MoreIcon,
  NavigationSyncIcon,
  PlusIcon,
  ReloadIcon,
  ScrollSyncIcon,
  SettingsIcon,
  ShiftIcon,
} from "../icons";
import { DeviceSilhouette, type GlyphKind } from "./DeviceGlyph";
import { cx, focusRing, Switch, Tooltip, useDismiss } from "./ui";

/** Sent when a menu from the controls opens, so a menu open on a device closes. */
export const BAR_MENU_EVENT = "mdv-bar-menu";

/** The controls stand down the side, or lie along the top where the window is narrow. */
export const RAIL_WIDTH = 58;
export const BAR_HEIGHT = 62;

export interface RailDevice {
  slotId: string;
  name: string;
  width: number;
  kind: GlyphKind;
}

export interface WorkspaceRailProps {
  narrow: boolean;
  /** The window, to know how many controls fit. */
  width: number;
  height: number;
  devices: RailDevice[];
  /** The enlarged device, or the one being compared. */
  leadSlotId: string | null;
  onDevice: (slotId: string) => void;
  catalogCount: number;
  scrollSync: boolean;
  navigationSync: boolean;
  compare: boolean;
  capturing: boolean;
  /** A tab video or a user flow is recording: a red dot on Capture, whose menu holds the controls. */
  recordingActive: boolean;
  /** Track changes is on: a dot on Capture, whose menu holds the switch. */
  tracking: boolean;
  problemsCount: number;
  problemsOpen: boolean;
  /** A layout check is running. */
  checking: boolean;
  addOpen: boolean;
  captureOpen: boolean;
  settingsOpen: boolean;
  /** A panel or menu is open, so the names stay folded away. */
  menuOpen: boolean;
  addRef: Ref<HTMLButtonElement>;
  captureRef: Ref<HTMLButtonElement>;
  problemsRef: Ref<HTMLButtonElement>;
  settingsRef: Ref<HTMLButtonElement>;
  onAdd: () => void;
  onReloadAll: () => void;
  onScrollSyncChange: (enabled: boolean) => void;
  onNavigationSyncChange: (enabled: boolean) => void;
  onCapture: () => void;
  onCompare: () => void;
  onProblems: () => void;
  onAllDevices: () => void;
  onHide: () => void;
  onSettings: () => void;
  onClose: () => void;
  /** Sync or More is about to open here, so any other panel closes. */
  onInnerMenuOpen: () => void;
}

type DataAttributes = { [key: `data-${string}`]: string | undefined };

interface RailTool {
  id: string;
  label: string;
  /** Said by a screen reader instead of the label, when the state matters. */
  ariaLabel?: string;
  icon: ReactNode;
  hint?: ReactNode;
  shortcut?: string;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
  data?: DataAttributes;
  /** Filled: on, or its panel is open. */
  on?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  badge?: number;
  dot?: string;
}

const NAMES_PAUSE = 450;
const TOOL_HEIGHT = 35;
const group = "flex rounded-[18px] p-1 gap-0.5";
const fold = (tool: RailTool) => ["hide", "settings", "all", "compare", "sync", "capture", "reload", "problems"].indexOf(tool.id);

/**
 * The workspace's controls: one chip per device, then the tools. They are a
 * slim strip of icons, because the space belongs to the devices; resting on it
 * shows every name and its key. Tools that do not fit go into More.
 */
export function WorkspaceRail(props: WorkspaceRailProps) {
  const { t } = useI18n();
  const { narrow, devices } = props;
  const navRef = useRef<HTMLElement>(null);
  const [resting, setResting] = useState(false);
  const [inner, setInner] = useState<"sync" | "more" | null>(null);
  const timer = useRef<number | undefined>(undefined);
  // Using a control folds the names away until the pointer comes back.
  const used = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const quiet = props.menuOpen || inner !== null;
  useEffect(() => { if (quiet) { window.clearTimeout(timer.current); setResting(false); window.dispatchEvent(new Event(BAR_MENU_EVENT)); } }, [quiet]);
  useEffect(() => { if (props.menuOpen) setInner(null); }, [props.menuOpen]);
  const names = resting && !narrow && !quiet;
  const rest = (open: boolean, delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResting(open), delay);
  };
  const toggleInner = (menu: "sync" | "more") => {
    if (inner !== menu) props.onInnerMenuOpen();
    setInner(current => current === menu ? null : menu);
  };
  const closeInner = useRef(() => setInner(null)).current;
  useDismiss(inner !== null, [navRef], closeInner);

  const synced = props.scrollSync || props.navigationSync;
  const captureLabel = props.tracking ? `${t("captureMenu")} · ${t("trackChanges")}` : t("captureAndAnnotate");
  const problemsLabel = props.problemsCount > 0 ? `${t("problemsTitle")} · ${props.problemsCount}` : t("problemsTitle");
  const all: RailTool[] = [
    { id: "reload", label: t("reloadAll"), icon: <ReloadIcon size={19} />, hint: <><ShiftIcon size={12} />R</>, shortcut: "Shift+R", onClick: props.onReloadAll },
    { id: "sync", label: t("syncBetweenDevices"), icon: <LinkIcon size={19} />, hint: "S", shortcut: "S", on: synced, pressed: synced, expanded: inner === "sync", data: { "data-tour": "sync", "data-sync-toggle": "" },
      onClick: () => { props.onScrollSyncChange(!synced); props.onNavigationSyncChange(!synced); if (inner !== "sync") toggleInner("sync"); } },
    { id: "capture", label: t("captureMenu"), ariaLabel: captureLabel, icon: <CameraIcon size={19} />, hint: "C", shortcut: "C", on: props.captureOpen, expanded: props.captureOpen, disabled: props.capturing, ref: props.captureRef,
      dot: props.recordingActive ? "var(--color-record)" : props.tracking ? "var(--color-design)" : undefined, data: { "data-tour": "screenshot", "data-capture-toggle": "" }, onClick: props.onCapture },
    { id: "compare", label: t("compareWithDesign"), icon: <CompareIcon size={19} />, hint: "D", shortcut: "D", on: props.compare, pressed: props.compare, data: { "data-tour": "design", "data-compare-toggle": "" }, onClick: props.onCompare },
    { id: "problems", label: t("problemsTitle"), ariaLabel: problemsLabel, hint: props.problemsCount || undefined, badge: props.problemsCount, on: props.problemsOpen, expanded: props.problemsOpen, ref: props.problemsRef, data: { "data-tour": "issues", "data-issues-toggle": "" }, onClick: props.onProblems,
      icon: props.checking ? <span aria-hidden="true" className="size-[19px] animate-spin rounded-full border-2 border-line border-t-ink motion-reduce:animate-none" /> : <AlertIcon size={19} /> },
    { id: "all", label: t("allDevices"), icon: <GridIcon size={19} />, hint: props.catalogCount, disabled: props.capturing, data: { "data-tour": "all-devices", "data-all-devices-toggle": "" }, onClick: props.onAllDevices },
    { id: "hide", label: t("hideControls"), icon: <EyeIcon size={19} />, hint: "F", shortcut: "F", data: { "data-view-only-toggle": "" }, onClick: props.onHide },
    { id: "settings", label: t("settings"), icon: <SettingsIcon size={19} />, hint: ",", shortcut: ",", on: props.settingsOpen, expanded: props.settingsOpen, ref: props.settingsRef, data: { "data-settings-toggle": "" }, onClick: props.onSettings },
  ];
  const close: RailTool = { id: "close", label: t("closeViewer"), icon: <CloseIcon size={19} />, hint: "Esc", data: { "data-close-viewer": "" }, onClick: props.onClose };

  // How many tools fit beside the device chips, before the rest move to More.
  const chipLength = (small: boolean) => narrow
    ? devices.reduce((total, device) => total + 38 + String(device.width).length * 7.5, 0) + 46
    : devices.length * (small ? 38 : 52) + 44;
  const room = (small: boolean) => (narrow ? props.width : props.height) - 20 - 12 - chipLength(small) - 8;
  const step = narrow ? 38 : TOOL_HEIGHT + 2;
  const fits = (small: boolean) => Math.floor((room(small) + 2) / step);
  const small = !narrow && fits(false) < all.length + 1;
  const count = fits(small);
  // Along the top, hiding the controls and the settings always sit in More.
  const kept = narrow ? all.length - 2 : all.length;
  const overflow = count >= all.length + 1 && !narrow ? 0 : Math.max(all.length - kept, all.length + 2 - Math.max(2, count));
  const folded = new Set([...all].sort((left, right) => fold(left) - fold(right)).slice(0, overflow).map(tool => tool.id));
  const menuTools = all.filter(tool => folded.has(tool.id));
  const more: RailTool | null = menuTools.length ? {
    id: "more", label: t("more"), icon: <MoreIcon size={19} />, on: inner === "more" || menuTools.some(tool => tool.on && tool.expanded), expanded: inner === "more",
    badge: menuTools.find(tool => tool.badge)?.badge, dot: menuTools.find(tool => tool.dot)?.dot, data: { "data-more-toggle": "" }, onClick: () => toggleInner("more"),
  } : null;
  const shown = [...all.filter(tool => !folded.has(tool.id)), ...(more ? [more] : []), close];
  const glass = names ? "mdv-panel" : "mdv-glass";

  const syncMenu = (
    <div role="group" aria-label={t("sync")} className="flex flex-col">
      <SyncRow icon={<ScrollSyncIcon size={17} />} label={t("syncTogether")} checked={props.scrollSync} onChange={props.onScrollSyncChange} />
      <SyncRow icon={<NavigationSyncIcon size={17} />} label={t("syncPages")} checked={props.navigationSync} onChange={props.onNavigationSyncChange} />
    </div>
  );
  return (
    <nav
      ref={navRef}
      data-main-toolbar
      data-names={names || undefined}
      aria-label={PRODUCT_SHORT_NAME}
      onPointerEnter={event => { if (event.pointerType === "mouse" && !used.current && !quiet) rest(true, NAMES_PAUSE); }}
      onPointerLeave={event => { if (event.pointerType === "mouse") { used.current = false; rest(false, 160); } }}
      onClick={() => { used.current = true; window.clearTimeout(timer.current); setResting(false); }}
      onKeyUp={event => { if (event.key === "Tab") rest(true, 0); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) rest(false, 0); }}
      className={cx("absolute z-50 flex justify-between text-ink",
        narrow ? "inset-x-2.5 top-2 h-11" : "inset-y-2.5 start-2 flex-col transition-[width] duration-200 ease-out motion-reduce:transition-none", !narrow && (names ? "w-[250px]" : "w-11"))}
    >
      <div role="group" aria-label={t("devices")} data-tour="views" className={cx(glass, group, !narrow && "flex-col overflow-hidden")}>
        {devices.map((device, index) => (
          <Chip key={device.slotId} device={device} tape={`var(--mdv-tape-${index % 4})`} on={props.leadSlotId === device.slotId} narrow={narrow} small={small} names={names}
            label={`${device.name}, ${device.width}`} title={t(props.leadSlotId === device.slotId ? "showAllDevices" : "focusDevice")} onClick={() => props.onDevice(device.slotId)} />
        ))}
        <ToolButton narrow={narrow} names={names} quiet={quiet} height={36} align="start"
          tool={{ id: "add", label: t("addADevice"), ariaLabel: t("addDevice"), icon: <PlusIcon size={19} strokeWidth={2} />, hint: "A", shortcut: "A", on: props.addOpen, expanded: props.addOpen, ref: props.addRef, data: { "data-tour": "add-viewport" }, onClick: props.onAdd }} />
      </div>
      <div className="relative">
        <div className={cx(glass, group, !narrow && "flex-col overflow-hidden", narrow && "h-11")}>
          {shown.map((tool, index) => <ToolButton key={tool.id} tool={tool} narrow={narrow} names={names} quiet={quiet} height={narrow ? 36 : TOOL_HEIGHT} align={index > shown.length - 3 ? "end" : "center"} />)}
        </div>
        {inner && (
          <div data-rail-menu={inner} className={cx("mdv-panel absolute z-10 flex flex-col rounded-[20px] p-1.5", narrow ? "end-0 top-full mt-2" : "start-full ms-2",
            !narrow && (inner === "sync" && !folded.has("sync") ? "top-0" : "bottom-0"), inner === "sync" ? "w-[290px]" : "w-[270px]")}>
            {inner === "sync" ? syncMenu : menuTools.map(tool => (
              <ToolButton key={tool.id} narrow={false} names quiet height={38}
                tool={{ ...tool, onClick: () => { if (tool.id !== "sync") setInner(null); tool.onClick(); } }} />
            ))}
          </div>
        )}
      </div>
    </nav>
  );
}

function Chip({ device, tape, on, narrow, small, names, label, title, onClick }: {
  device: RailDevice; tape: string; on: boolean; narrow: boolean; small: boolean; names: boolean; label: string; title: string; onClick: () => void;
}) {
  const number = <span dir="ltr" className="font-condensed text-xs font-bold leading-3 tabular-nums">{device.width}</span>;
  return (
    <button type="button" data-device-chip={device.slotId} aria-pressed={on} aria-label={`${label}. ${title}`} title={names ? undefined : `${device.name} · ${title}`} onClick={onClick}
      style={on ? { background: tape, color: "var(--mdv-on-tape)" } : undefined}
      className={cx("relative flex shrink-0 items-center rounded-[14px]", !on && "hover:bg-press", focusRing,
        narrow ? "h-9 gap-[7px] px-2.5" : names ? cx("gap-2.5 pe-3 ps-1", small ? "h-9" : "h-[50px]") : cx("w-9 flex-col justify-center gap-1", small ? "h-9" : "h-[50px]"))}>
      {narrow ? <>
        <span aria-hidden="true" className="size-[9px] rounded-[3px] shadow-[0_0_0_1px_rgb(18_24_26/0.25)]" style={{ background: tape }} />
        <span dir="ltr" className="font-condensed text-sm font-bold tabular-nums">{device.width}</span>
      </> : names ? <>
        <span className={cx("grid w-7 shrink-0 place-items-center", small && "scale-90")}><DeviceSilhouette kind={device.kind} /></span>
        <span dir="auto" className="min-w-0 truncate text-[15px] font-semibold">{device.name}</span>
        <span className="flex-1" />
        <span dir="ltr" className="rounded-md px-1.5 py-0.5 font-condensed text-[13px] font-[650] leading-4 tabular-nums text-on-tape" style={{ background: on ? "transparent" : tape }}>{device.width}</span>
      </> : <>
        <span className={small ? "scale-90" : undefined}><DeviceSilhouette kind={device.kind} /></span>
        {!small && number}
        {!on && <span aria-hidden="true" className="absolute end-[3px] top-1 size-2 rounded-[3px] shadow-[0_0_0_1px_rgb(18_24_26/0.25)]" style={{ background: tape }} />}
      </>}
    </button>
  );
}

function ToolButton({ tool, narrow, names, quiet, height, align = "center" }: { tool: RailTool; narrow: boolean; names: boolean; quiet: boolean; height: number; align?: "start" | "center" | "end" }) {
  const button = (
    <button
      ref={tool.ref}
      type="button"
      aria-label={tool.ariaLabel ?? tool.label}
      aria-pressed={tool.pressed}
      aria-expanded={tool.expanded}
      aria-keyshortcuts={tool.shortcut}
      disabled={tool.disabled}
      onClick={tool.onClick}
      {...tool.data}
      style={{ height }}
      className={cx("relative flex shrink-0 items-center rounded-[14px] text-ink hover:bg-press disabled:opacity-40", names ? "w-full gap-[13px] pe-3 ps-[9px]" : "w-9 justify-center", tool.on && "bg-press", focusRing)}
    >
      <span className="relative grid size-[19px] shrink-0 place-items-center">
        {tool.icon}
        {tool.dot && <span aria-hidden="true" data-track-dot className="absolute -end-1 -top-1 size-2 rounded-full" style={{ background: tool.dot }} />}
      </span>
      {names ? <>
        <span className="min-w-0 flex-1 truncate text-start text-[15px] font-semibold">{tool.label}</span>
        {tool.hint !== undefined && <span dir="ltr" className="flex items-center gap-px text-[13px] font-medium text-muted">{tool.hint}</span>}
      </> : tool.badge ? (
        <span aria-hidden="true" className="absolute end-px top-0 h-4 min-w-4 rounded-full bg-primary px-0.5 text-center text-[11px] font-bold leading-4 text-on-primary">{tool.badge}</span>
      ) : null}
    </button>
  );
  if (names || !narrow) return button;
  return <Tooltip title={tool.ariaLabel ?? tool.label} hint={typeof tool.hint === "string" ? tool.hint : undefined} align={align} quiet={quiet}>{button}</Tooltip>;
}

/** One kind of sync, named for what it does, with a switch. */
export function SyncRow({ icon, label, checked, onChange }: { icon: ReactNode; label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex min-h-10 items-center gap-2.5 rounded-xl px-2.5 py-1 hover:bg-press">
      <span aria-hidden="true" className="grid w-5 shrink-0 place-items-center">{icon}</span>
      <span aria-hidden="true" onClick={() => onChange(!checked)} className="min-w-0 flex-1 cursor-pointer text-[15px] font-semibold leading-tight">{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** The size of the viewer, which decides how the workspace is laid out. */
export function useSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setSize(current => current.width === element.clientWidth && current.height === element.clientHeight ? current : { width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}
