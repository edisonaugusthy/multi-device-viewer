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

export type Tape = number | "ink" | "paper";

export const tapeStyle = (tape: Tape): CSSProperties =>
  tape === "ink" ? { background: "#12181a", color: "#ffffff" }
    : { background: tape === "paper" ? "#ffffff" : `var(--mdv-tape-${tape % 4})`, color: "var(--mdv-on-tape)" };

export interface DevicePlace {
  rect: LayoutRect;
  area: { width: number; height: number; start: number; top: number };
  shown?: { top: number; bottom: number };
  tape: Tape;
  label?: string;
  enlarged?: boolean;
  stacked?: boolean;
  peek?: "top" | "end";
  problems?: number;
}

const vertical = "[writing-mode:vertical-rl]";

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
  onCompareBefore?: () => void;
  onLayoutProblems?: () => void;
  layoutProblemCount?: number;
  onMenu: () => void;
  onRemove: () => void;
}

const TOOL = 36;

export function DeviceTools(props: DeviceToolsProps) {
  const { t } = useI18n();
  const tools: ReactNode[] = [
    props.onChangeDevice && <Tool key="change" label={t("changeDevice")} testId="device-switcher-button" onClick={props.onChangeDevice}><ChangeDeviceIcon size={19} /></Tool>,
    props.canRotate && <Tool key="rotate" label={t("rotate")} hint="R" onClick={props.onRotate}><RotateIcon size={19} /></Tool>,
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
