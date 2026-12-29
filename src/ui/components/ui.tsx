import {
  cloneElement,
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { getViewerEventTarget, getViewerRoot } from "../../app/viewer-context";
import { CheckIcon, ChevronDownIcon, CloseIcon } from "../icons";

export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export const focusRing = "outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface";

export type TooltipAlign = "start" | "center" | "end";
export type TooltipSide = "top" | "bottom" | "end";

// A short explanation under a control (above it near the bottom edge, or after
// it in a vertical strip). It appears after a pause on hover or at once on keyboard focus,
// never takes pointer events, hides when the control is pressed, and stays
// hidden while the control's own popover is open, or while `quiet` (another
// menu is open nearby and a tooltip would land on it).
export function Tooltip({ title, hint, description, align = "center", side = "bottom", quiet = false, children }: {
  title: string;
  hint?: string;
  description?: string;
  align?: TooltipAlign;
  side?: TooltipSide;
  quiet?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const pressed = useRef(false);
  const descriptionId = useId();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (quiet) { window.clearTimeout(timer.current); setOpen(false); } }, [quiet]);

  const blocked = () => quiet || pressed.current || Boolean(wrapperRef.current?.querySelector('[aria-expanded="true"], :disabled'));
  const show = (delay: number) => {
    window.clearTimeout(timer.current);
    if (blocked()) return;
    // Checked again when the pause ends: a menu may have opened meanwhile.
    timer.current = window.setTimeout(() => { if (!blocked()) setOpen(true); }, delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
  };

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex shrink-0"
      onPointerEnter={event => { if (event.pointerType === "mouse") show(450); }}
      onPointerLeave={() => { pressed.current = false; hide(); }}
      onPointerDown={() => { pressed.current = true; hide(); }}
      onFocus={event => { if (event.target.matches(":focus-visible")) show(0); }}
      onBlur={hide}
      onKeyDown={event => { if (event.key === "Escape" || event.key === "Enter" || event.key === " ") hide(); }}
    >
      {cloneElement(children, { "aria-describedby": description ? descriptionId : undefined })}
      <span
        role="tooltip"
        className={cx(
          "mdv-panel pointer-events-none absolute z-[70] w-max max-w-64 rounded-[10px] px-3 py-[7px] text-start text-ink transition-opacity duration-150",
          side === "end" ? "start-full top-1/2 ms-2.5 -translate-y-1/2" : side === "top" ? "bottom-full mb-2" : "top-full mt-2",
          side === "end" ? "" : align === "start" ? "start-0" : align === "end" ? "end-0" : "left-1/2 -translate-x-1/2",
          open ? "visible opacity-100" : "invisible opacity-0",
        )}
      >
        <span className="flex gap-2.5 text-sm font-semibold leading-[18px]">{title}{hint && <span className="font-medium text-muted">{hint}</span>}</span>
        {description && <span id={descriptionId} className="mt-0.5 block whitespace-normal text-[13px] leading-snug text-muted">{description}</span>}
      </span>
    </span>
  );
}

type IconButtonTone = "ghost" | "outline" | "danger" | "primary";

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  size?: "sm" | "md";
  tone?: IconButtonTone;
  pressed?: boolean;
  /** Explains the control in a tooltip instead of the browser's plain title. */
  tooltip?: string;
  tooltipAlign?: TooltipAlign;
  tooltipSide?: TooltipSide;
}>(function IconButton({ label, size = "md", tone = "ghost", pressed, tooltip, tooltipAlign, tooltipSide, className, children, ...props }, ref) {
  const button = (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={tooltip === undefined ? label : undefined}
      aria-pressed={pressed}
      className={cx(
        "grid shrink-0 place-items-center rounded-xl border transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        size === "sm" ? "size-8" : "size-9",
        tone === "primary" && "border-transparent bg-primary text-on-primary hover:opacity-90",
        tone === "danger" && "border-transparent text-danger hover:bg-danger/10",
        tone === "outline" && "border-transparent bg-sunken text-ink hover:bg-line-soft",
        tone === "ghost" && (pressed ? "border-transparent bg-sunken text-ink" : "border-transparent text-ink hover:bg-press"),
        focusRing,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
  return tooltip === undefined ? button : <Tooltip title={label} description={tooltip} align={tooltipAlign} side={tooltipSide}>{button}</Tooltip>;
});

export function Segmented<T extends string>({ label, value, options, onChange, size = "md", className }: {
  label: string;
  value: T;
  options: Array<{ value: T; label: ReactNode; title?: string; icon?: ReactNode; tooltip?: string }>;
  onChange: (value: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cx("flex shrink-0 rounded-[14px] bg-press p-[3px]", className)}>
      {options.map(option => {
        const active = option.value === value;
        const button = (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            title={option.tooltip === undefined ? option.title : undefined}
            onClick={() => onChange(option.value)}
            className={cx(
              "flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[11px] font-[650] transition-colors",
              size === "sm" ? "h-[30px] px-2.5 text-[13.5px]" : "h-9 px-3 text-[15px]",
              active ? "bg-thumb text-on-tape shadow-[0_1px_3px_rgb(18_36_42/0.2)]" : "text-ink",
              focusRing,
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
        return option.tooltip === undefined ? button
          : <Tooltip key={option.value} title={option.title ?? String(option.label)} description={option.tooltip}>{button}</Tooltip>;
      })}
    </div>
  );
}

// A compact single-choice menu styled like the rest of the viewer. Escape
// closes only the list, so it can live inside another popover.
export function Dropdown<T extends string>({ label, value, options, onChange, className, up = false }: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
  up?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selectedIndex = Math.max(0, options.findIndex(option => option.value === value));

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus({ preventScroll: true });
    const target = getViewerEventTarget();
    const onPointerDown = (event: Event) => {
      if (rootRef.current && !event.composedPath().includes(rootRef.current)) setOpen(false);
    };
    target.addEventListener("pointerdown", onPointerDown);
    return () => target.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const show = (index = selectedIndex) => { setActive(index); setOpen(true); };
  const close = () => { setOpen(false); buttonRef.current?.focus({ preventScroll: true }); };
  const choose = (index: number) => { onChange(options[index].value); close(); };

  function onListKeyDown(event: ReactKeyboardEvent) {
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive(index => Math.min(last, index + 1)),
      ArrowUp: () => setActive(index => Math.max(0, index - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: close,
    };
    const action = keys[event.key];
    if (action) {
      event.preventDefault();
      event.stopPropagation();
      action();
      return;
    }
    if (event.key === "Tab") { setOpen(false); return; }
    if (event.key.length === 1) {
      // Jump to the next option starting with the typed letter.
      const letter = event.key.toLowerCase();
      const order = [...options.keys()].map(offset => (active + 1 + offset) % options.length);
      const match = order.find(index => options[index].label.toLowerCase().startsWith(letter));
      if (match !== undefined) setActive(match);
    }
  }

  return (
    <div ref={rootRef} className={cx("relative shrink-0", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${options[selectedIndex]?.label ?? ""}`}
        onClick={() => open ? setOpen(false) : show()}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); show(); }
        }}
        className={cx(
          "flex h-9 w-full min-w-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-press ps-3 pe-2.5 text-[14.5px] font-semibold text-ink",
          focusRing,
        )}
      >
        <span className="min-w-0 truncate">{options[selectedIndex]?.label}</span>
        <ChevronDownIcon size={14} className={cx("shrink-0 text-ink-2 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          aria-activedescendant={`${listId}-${active}`}
          onKeyDown={onListKeyDown}
          className={cx("absolute end-0 z-20 max-h-52 w-max min-w-full overflow-y-auto rounded-2xl bg-surface p-1 shadow-popover outline-none", up ? "bottom-full mb-1" : "top-full mt-1")}
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={selected}
                onPointerMove={() => setActive(index)}
                onClick={() => choose(index)}
                className={cx(
                  "flex h-9 cursor-pointer items-center gap-2 rounded-xl pe-3 ps-2 text-[14.5px]",
                  index === active ? "bg-press" : "",
                  selected ? "font-semibold text-ink" : "font-medium text-ink-2",
                )}
              >
                <span className="grid w-4 shrink-0 place-items-center">{selected && <CheckIcon size={14} className="text-accent" />}</span>
                {option.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function Switch({ checked, onChange, label, size = "md" }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative shrink-0 rounded-full transition-colors",
        size === "sm" ? "h-5 w-8" : "h-[26px] w-[42px]",
        checked ? "bg-primary" : "bg-press",
        focusRing,
      )}
    >
      <span className={cx(
        "absolute top-[3px] rounded-full transition-[inset-inline-start] motion-reduce:transition-none",
        checked ? "bg-on-primary" : "bg-ink",
        size === "sm" ? "size-3.5" : "size-5",
        checked ? (size === "sm" ? "start-[15px]" : "start-[19px]") : "start-[3px]",
      )} />
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[11px] font-medium">{children}</kbd>;
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("text-[13.5px] font-semibold text-muted", className)}>{children}</div>;
}

/** A row of bar pieces floating above the content. */
export const barRow = "relative z-30 flex shrink-0 flex-wrap items-center justify-center gap-2 px-3 pb-2 pt-2.5";
export const barPill = "mdv-glass flex h-11 max-w-full shrink-0 items-center gap-0.5 rounded-[18px] p-1 text-ink";
/** A labelled control inside a bar; add `barOn` or `barOff`. */
export const barButton = cx("flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[14px] px-3 text-[14.5px] font-semibold disabled:opacity-40", focusRing);
export const barOn = "bg-primary text-on-primary hover:opacity-90";
export const barOff = "text-ink hover:bg-press";
export const barDivider = "mx-1 h-5 w-px shrink-0 bg-line-soft";
export const barIcon = cx("relative grid size-9 shrink-0 place-items-center rounded-[14px] text-ink hover:bg-press disabled:opacity-40", focusRing);
/** A button standing on its own, like the way back. */
export const barChip = cx("mdv-glass flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[18px] pe-4 ps-3 text-[14.5px] font-semibold text-ink", focusRing);
/** The close button at the end of a bar row. */
export const barClose = cx("mdv-glass grid size-11 shrink-0 place-items-center rounded-[18px] text-ink", focusRing);
export const softButton = cx("inline-flex h-9 shrink-0 items-center justify-center gap-[7px] whitespace-nowrap rounded-xl bg-press px-[13px] text-[15px] font-[650] text-ink hover:bg-line-soft disabled:opacity-50", focusRing);
export const primaryButton = cx("inline-flex h-9 shrink-0 items-center justify-center gap-[7px] whitespace-nowrap rounded-xl bg-primary px-[13px] text-[15px] font-[650] text-on-primary hover:opacity-90 disabled:opacity-50", focusRing);
/** A one-line text field. */
export const softField = "rounded-xl bg-press px-3 text-[15px] text-ink outline-none placeholder:text-muted focus:ring-2 focus:ring-line";

export const popoverPanel = "mdv-panel z-[60] flex flex-col overflow-hidden rounded-[20px] text-ink";

export function PanelHeader({ title, titleId, closeLabel, onClose, children }: { title: ReactNode; titleId?: string; closeLabel: string; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-1 pb-1.5 pe-2.5 ps-[18px] pt-2.5">
      <h2 id={titleId} className="min-w-0 flex-1 truncate text-lg font-bold leading-9">{title}</h2>
      {children}
      <button type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel} className={barIcon}><CloseIcon size={19} /></button>
    </div>
  );
}

// Closes a popover on Escape or on a pointer press outside every given element.
export function useDismiss(open: boolean, refs: Array<RefObject<HTMLElement | null>>, onDismiss: () => void) {
  useEffect(() => {
    if (!open) return;
    const target = getViewerEventTarget();
    const onPointerDown = (event: Event) => {
      const path = event.composedPath();
      if (refs.some(ref => ref.current && path.includes(ref.current))) return;
      onDismiss();
    };
    const onKeyDown = (event: Event) => {
      const keyboard = event as KeyboardEvent;
      if (keyboard.key !== "Escape" || keyboard.isComposing || keyboard.defaultPrevented) return;
      keyboard.preventDefault();
      onDismiss();
    };
    target.addEventListener("pointerdown", onPointerDown);
    target.addEventListener("keydown", onKeyDown);
    return () => {
      target.removeEventListener("pointerdown", onPointerDown);
      target.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onDismiss, ...refs]);
}

export interface PanelSlot { top: number; left: number; width: number; height: number }

export const PanelSlotContext = createContext<PanelSlot | null>(null);

const slotStyle = (slot: PanelSlot): AnchoredPosition => ({ top: slot.top, left: slot.left, width: slot.width, maxHeight: slot.height, height: slot.height <= 480 ? slot.height : undefined });

export interface AnchoredPosition {
  top: number;
  /** Set instead of `top` when the popover opens upward from an anchor near the bottom edge. */
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  height?: number;
}

// Places a fixed popover next to its anchor and keeps it inside the window:
// under it, or above it when the anchor sits in the lower half (the dock).
// Between a control and the menu it opens.
const MENU_GAP = 12;

export function useSlotStyle(panelRef: RefObject<HTMLElement | null>, getAnchor: () => HTMLElement | null | undefined, open = true): AnchoredPosition | undefined {
  const slot = useContext(PanelSlotContext);
  const [top, setTop] = useState<number | null>(null);
  const anchorOf = useRef(getAnchor);
  anchorOf.current = getAnchor;
  const placed = useRef<number | null>(null);
  const place = useRef(() => {});
  place.current = () => {
    const panel = panelRef.current;
    if (!open || !slot || !panel) return;
    const anchor = anchorOf.current() ?? getViewerRoot().querySelector("[data-more-toggle]");
    const box = anchor?.getClientRects().length ? anchor.getBoundingClientRect() : null;
    const lowest = Math.max(slot.top, slot.top + slot.height - panel.offsetHeight);
    const wanted = Math.min(lowest, box ? box.top - 4 : slot.top);
    const beside = box ? Math.min(wanted, box.bottom - panel.offsetHeight) : slot.top;
    const next = Math.max(slot.top, beside, Math.min(wanted, placed.current ?? wanted));
    placed.current = next;
    setTop(next);
  };
  useLayoutEffect(() => {
    placed.current = null;
    const panel = panelRef.current;
    if (!open || !panel) return;
    place.current();
    const observer = new ResizeObserver(() => place.current());
    observer.observe(panel);
    return () => observer.disconnect();
  }, [open, panelRef, slot?.top, slot?.height]);
  useLayoutEffect(() => place.current());
  return slot ? { ...slotStyle(slot), top: top ?? slot.top } : undefined;
}

export function useAnchoredPosition(panelRef: RefObject<HTMLElement | null>, anchorRef: RefObject<HTMLElement | null>, open: boolean, preferredWidth: number, align: "start" | "end" | "center" = "start", maxHeightLimit = 680) {
  const slot = useContext(PanelSlotContext);
  const beside = useSlotStyle(panelRef, () => anchorRef.current, open);
  const [position, setPosition] = useState<AnchoredPosition>({ top: 56, left: 8, width: preferredWidth, maxHeight: maxHeightLimit });
  useLayoutEffect(() => {
    if (!open || slot) return;
    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const width = Math.min(preferredWidth, viewportWidth - 16);
      const desiredLeft = !anchor ? 8
        : align === "end" ? anchor.right - width
        : align === "center" ? anchor.left + anchor.width / 2 - width / 2
        : anchor.left;
      const clamp = (value: number) => Math.max(8, Math.min(viewportWidth - width - 8, value));
      const left = clamp(desiredLeft);
      // Opening upward from a control near the bottom, the menu is centred over it.
      if (anchor && anchor.top + anchor.height / 2 > viewportHeight / 2) {
        const bottom = viewportHeight - anchor.top + MENU_GAP;
        setPosition({ top: 0, bottom, width, left: clamp(anchor.left + anchor.width / 2 - width / 2), maxHeight: Math.max(160, Math.min(maxHeightLimit, anchor.top - 16)) });
        return;
      }
      const top = (anchor?.bottom ?? 48) + MENU_GAP;
      setPosition({ top, width, left, maxHeight: Math.max(160, Math.min(maxHeightLimit, viewportHeight - top - 8)) });
    };
    update();
    window.addEventListener("resize", update);
    // The anchor moves when its row reflows (a font arriving, a label
    // appearing), so watch the row as well as the anchor.
    const anchor = anchorRef.current;
    const observer = anchor ? new ResizeObserver(update) : undefined;
    if (anchor) observer?.observe(anchor);
    const row = anchor?.closest("nav, header, [role=toolbar]");
    if (row) observer?.observe(row);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) update(); });
    return () => { live = false; window.removeEventListener("resize", update); observer?.disconnect(); };
  }, [anchorRef, open, preferredWidth, align, maxHeightLimit, slot]);
  return beside ?? position;
}

export function positionStyle(position: AnchoredPosition) {
  const vertical = position.bottom === undefined ? { top: position.top } : { bottom: position.bottom };
  return { ...vertical, left: position.left, width: position.width, maxHeight: position.maxHeight, height: position.height };
}
