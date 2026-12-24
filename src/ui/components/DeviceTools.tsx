import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, Ref } from "react";
import { useI18n } from "../../app/i18n";
import type { LayoutRect } from "../../domain/simulator/workspace-layout";
import {
  CameraIcon,
  ChangeDeviceIcon,
  CloseIcon,
  LayoutCheckIcon,
  MinusIcon,
  MoreIcon,
  PlusIcon,
  PopOutIcon,
  ReloadIcon,
  RotateIcon,
  SideBySideIcon,
} from "../icons";
import { cx, focusRing, Tooltip } from "./ui";

/** A device's own colour, or plain ink or paper where devices are not told apart by colour. */
export type Tape = number | "ink" | "paper";

export const tapeStyle = (tape: Tape): CSSProperties =>
  tape === "ink" ? { background: "#12181a", color: "#ffffff" }
    : { background: tape === "paper" ? "#ffffff" : `var(--mdv-tape-${tape % 4})`, color: "var(--mdv-on-tape)" };

/** Where the workspace put a device, and how its name looks there. */
export interface DevicePlace {
  rect: LayoutRect;
  /** The space devices have, in the same coordinates. */
  area: { width: number; height: number; start: number; top: number };
  tape: Tape;
  /** Shown instead of the device's name, such as "Your page". */
  label?: string;
  enlarged?: boolean;
  /** Stands in a column beside an enlarged device. */
  stacked?: boolean;
  /** Runs off the bottom at 100%: whether its lower end is the part showing. */
  peek?: "top" | "end";
  /** Script errors, failed requests and layout problems on this device. */
  problems?: number;
}

const vertical = "[writing-mode:vertical-rl]";

/** The device's name, written down the gap beside it. A tap enlarges the device; dragging moves it. */
export function DeviceTab({ name, width, tape, problems, maxHeight, attributes, ...props }: {
  name: string;
  width?: number;
  tape: Tape;
  problems?: number;
  maxHeight: number;
  pressed?: boolean;
  label: string;
  title: string;
  attributes?: Record<string, string>;
  onClick: () => void;
  onPointerDown?: (event: ReactPointerEvent) => void;
}) {
  return (
    <button type="button" dir="ltr" data-device-caption data-move-handle {...attributes} aria-label={props.label} aria-pressed={props.pressed} title={props.title}
      onClick={props.onClick} onPointerDown={props.onPointerDown}
      style={{ ...tapeStyle(tape), maxHeight }}
      className={cx("pointer-events-auto flex w-[22px] touch-none items-center gap-2 whitespace-nowrap rounded-[7px] pt-[9px] pb-[9px] font-condensed text-[13.5px] font-[650] leading-[22px]", vertical, focusRing)}>
      <span className="min-h-0 overflow-hidden text-ellipsis">{name}</span>
      {width !== undefined && <span dir="ltr" className="shrink-0 font-medium tabular-nums">{width}</span>}
      {problems ? (
        <span data-device-problems className="h-4 min-w-4 shrink-0 rounded-full bg-[#12181a] px-0.5 text-center font-sans text-[11px] font-bold leading-4 text-white [writing-mode:horizontal-tb]">{problems}</span>
      ) : null}
    </button>
  );
}

/** A status under the name, such as the device's own language or a guest session. */
export function DeviceMark({ children, className, title, label, onClick, ...data }: {
  children: ReactNode; className?: string; title?: string; label?: string; onClick?: () => void; [key: `data-${string}`]: string | number | undefined;
}) {
  return (
    <button type="button" title={title} aria-label={label} onClick={onClick} {...data}
      className={cx("pointer-events-auto flex w-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-[7px] bg-surface pt-2 pb-2 font-condensed text-[12.5px] font-semibold leading-[22px] text-ink", vertical, focusRing, className)}>
      {children}
    </button>
  );
}

export interface DeviceToolsProps {
  ref?: Ref<HTMLDivElement>;
  deviceName: string;
  label: string;
  width?: number;
  tape: Tape;
  enlarged?: boolean;
  enlargeLabel: string;
  /** Height the strip may use. */
  room: number;
  visible: boolean;
  tourTarget?: string;
  canRotate: boolean;
  reloading: boolean;
  removable: boolean;
  screenshotPending?: boolean;
  menuOpen: boolean;
  menu?: ReactNode;
  onEnlarge?: () => void;
  onMoveStart?: (event: ReactPointerEvent) => void;
  onChangeDevice?: () => void;
  onRotate: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReload: () => void;
  onScreenshot?: () => void;
  onPopOut?: () => void;
  /** Shown once this page has a "before" picture. */
  onCompareBefore?: () => void;
  /** Shown once a layout check found problems on this device. */
  onLayoutProblems?: () => void;
  layoutProblemCount?: number;
  onMenu: () => void;
  onRemove: () => void;
}

const TOOL = 36;

/**
 * A device's tools, in a glass strip in the gap beside it, so they never cover
 * its page. The strip starts with the device's name, which enlarges it.
 */
export function DeviceTools(props: DeviceToolsProps) {
  const { t } = useI18n();
  const tools: ReactNode[] = [
    props.onChangeDevice && <Tool key="change" label={t("changeDevice")} testId="device-switcher-button" onClick={props.onChangeDevice}><ChangeDeviceIcon size={19} /></Tool>,
    <Tool key="rotate" label={t("rotate")} hint="R" disabled={!props.canRotate} onClick={props.onRotate}><RotateIcon size={19} /></Tool>,
    <Tool key="in" label={t("zoomIn")} onClick={props.onZoomIn}><PlusIcon size={19} strokeWidth={2} /></Tool>,
    <Tool key="out" label={t("zoomOut")} onClick={props.onZoomOut}><MinusIcon size={19} strokeWidth={2} /></Tool>,
    <Tool key="reload" label={t("reloadPreview")} onClick={props.onReload}><ReloadIcon size={19} className={props.reloading ? "animate-spin motion-reduce:animate-none" : undefined} /></Tool>,
    props.onScreenshot && <Tool key="shot" label={t("captureAndAnnotate")} disabled={props.screenshotPending} onClick={props.onScreenshot}><CameraIcon size={19} /></Tool>,
    props.onPopOut && <Tool key="pop" label={t("popOut")} testId="pop-out-button" onClick={props.onPopOut}><PopOutIcon size={19} /></Tool>,
    props.onCompareBefore && <Tool key="before" label={t("visualCompareButton")} onClick={props.onCompareBefore}><SideBySideIcon size={19} /></Tool>,
    props.onLayoutProblems && (
      <Tool key="layout" label={t("layoutShowProblems")} onClick={props.onLayoutProblems}>
        <LayoutCheckIcon size={19} />
        <span aria-hidden="true" className="absolute end-px top-0 h-4 min-w-4 rounded-full bg-primary px-0.5 text-center text-[11px] font-bold leading-4 text-on-primary">{props.layoutProblemCount}</span>
      </Tool>
    ),
    <Tool key="more" label={t("viewportOptions")} expanded={props.menuOpen} menuToggle onClick={props.onMenu}><MoreIcon size={19} /></Tool>,
    props.removable && <Tool key="remove" label={t("removeDevice")} remove onClick={props.onRemove}><CloseIcon size={19} /></Tool>,
  ].filter(Boolean);
  // A window too short for one column of tools gets two.
  const columns = tools.length * TOOL + 84 > props.room ? 2 : 1;
  const nameRoom = Math.max(56, props.room - Math.ceil(tools.length / columns) * TOOL - 6);
  return (
    <div
      ref={props.ref}
      data-device-toolbar
      onClick={event => event.stopPropagation()}
      className={cx(
        "relative transition-opacity duration-150 ease-out",
        props.visible ? "pointer-events-auto opacity-100"
          : "pointer-events-none opacity-0 duration-100 group-has-[:focus-visible]/device:pointer-events-auto group-has-[:focus-visible]/device:opacity-100",
      )}
    >
      <div role="toolbar" aria-orientation="vertical" aria-label={t("deviceControls", { name: props.deviceName })} data-tour={props.tourTarget}
        className="mdv-glass flex w-max flex-col items-center rounded-2xl px-0.5 pb-0.5 pt-1">
        <button type="button" data-move-handle data-device-enlarge aria-pressed={props.enlarged} aria-label={`${props.enlargeLabel} · ${props.label}`} title={props.enlargeLabel}
          onClick={props.onEnlarge} onPointerDown={props.onMoveStart} style={{ ...tapeStyle(props.tape), maxHeight: nameRoom }}
          className={cx("flex w-8 touch-none items-center gap-2 whitespace-nowrap rounded-xl pt-[11px] pb-[11px] font-condensed text-sm font-[650] leading-8", vertical, focusRing)}>
          <span className="min-h-0 overflow-hidden text-ellipsis">{props.label}</span>
          {props.width !== undefined && <span dir="ltr" className="shrink-0 font-medium tabular-nums">{props.width}</span>}
        </button>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${columns}, ${TOOL}px)` }}>{tools}</div>
      </div>
      {props.menuOpen && props.menu}
    </div>
  );
}

function Tool({ label, hint, onClick, children, disabled, expanded, testId, remove, menuToggle }: {
  label: string;
  /** The key that does the same. */
  hint?: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  expanded?: boolean;
  testId?: string;
  remove?: boolean;
  menuToggle?: boolean;
}) {
  return (
    <Tooltip title={label} hint={hint} side="end" quiet={expanded}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={expanded}
        aria-keyshortcuts={hint}
        disabled={disabled}
        data-testid={testId}
        data-remove-viewport={remove || undefined}
        data-device-menu-toggle={menuToggle || undefined}
        onClick={onClick}
        className={cx("relative grid size-9 shrink-0 place-items-center rounded-[14px] text-ink hover:bg-press disabled:opacity-35 disabled:hover:bg-transparent", expanded && "bg-press", focusRing)}
      >
        {children}
      </button>
    </Tooltip>
  );
}
