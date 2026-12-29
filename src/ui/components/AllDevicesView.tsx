import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useDeviceCatalog } from "../../app/DeviceCatalogProvider";
import { useI18n, type TranslationKey } from "../../app/i18n";
import { FEATURES } from "../../app/feature-flags";
import { SimulatorScopeProvider, useSimulator, useSimulatorRef } from "../../app/SimulatorProvider";
import { getViewerEventTarget } from "../../app/viewer-context";
import { groupGalleryDevices, layoutGallery, newestFirst, type GalleryPlace, type DeviceGalleryGroupId, type DeviceGalleryGroup } from "../../domain/device/device-gallery";
import { createGalleryLoadQueue, isLocalDevelopmentUrl, LOCAL_GALLERY_CONCURRENCY, type GalleryLoadSnapshot, type GalleryLoadStatus, type GalleryLoadResult } from "../../domain/device/gallery-load-queue";
import { getDefaultOrientation, nextOrientation, supportsOrientation, toLandscapeAwareSize } from "../../domain/device/device-service";
import { getBrowserGeometry, type BrowserPreferences } from "../../domain/device/browser-geometry";
import { getFrameProfile } from "../../domain/device/frame-profiles";
import type { Device } from "../../domain/device/device.types";
import { clampZoom, nextZoom } from "../../domain/simulator/simulator-service";
import type { DisplaySettings, PreviewSlot } from "../../domain/simulator/simulator.types";
import {
  BackIcon,
  CameraIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  EyeIcon,
  LinkIcon,
  MinusIcon,
  MoreIcon,
  NavigationSyncIcon,
  OpenInTabIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  ReloadIcon,
  RotateIcon,
  ScrollSyncIcon,
  SettingsIcon,
} from "../icons";
import { BrowserAppearanceSettings } from "./BrowserAppearanceSettings";
import { BAR_HEIGHT, SyncRow } from "./WorkspaceRail";
import { estimateDeviceFrameSize } from "./DeviceFrame";
import { DeviceTab } from "./DeviceTools";
import { PreviewCard, shortName } from "./PreviewCard";
import { barIcon, cx, Dropdown, focusRing, IconButton, primaryButton, Segmented, useDismiss } from "./ui";
import { ViewModeBar } from "./ViewModeBar";
import { useVisualRegression } from "../hooks/useVisualRegression";
import { readStore, writeStore } from "../../infrastructure/storage/local-store";

type GalleryLoadingMode = "fast" | "gentle";
const POPUP_SLOT_ID = "gallery-popup";
const GALLERY_GAP = 36;
const GALLERY_ROW_GAP = 28;
const GALLERY_ROW_MAX = 520;
const GALLERY_SCROLL_PAUSE_MS = 250;
export const GALLERY_RAIL = 78;
const TAB_ROOM = 26;
const EDGE = 10;
// Cards this far outside the viewport keep their page; further away they give
// it back to the queue, so a category never runs every page at once.
const GALLERY_KEEP_MARGIN = 800;
const GALLERY_UNLOAD_DELAY_MS = 1000;
const LOADING_MODE_KEY = "mdvGalleryLoadingMode";
const WIDE_GROUPS = new Set<DeviceGalleryGroupId>(["laptop", "desktop", "tv"]);
const galleryFrame = (device: Device, slot: PreviewSlot, free: boolean) => {
  const size = supportsOrientation(device) ? toLandscapeAwareSize(device.cssViewport, slot.orientation) : device.cssViewport;
  return free ? size : estimateDeviceFrameSize({ device, showFrame: slot.showFrame, showStatusBar: true, showUrlBar: true, viewportSize: size });
};
const loadingPolicy = (mode: GalleryLoadingMode | null, paused: boolean, local: boolean) => ({
  concurrency: mode === "gentle" ? 2 : local ? LOCAL_GALLERY_CONCURRENCY : undefined,
  intervalMs: mode === "gentle" ? 1000 : 0,
  paused: paused || mode === null,
});

const groupLabels: Record<DeviceGalleryGroupId, TranslationKey> = {
  ios: "iosPhones", android: "androidPhones", phone: "phones", tablet: "tablets", laptop: "laptops", watch: "watches",
  desktop: "desktops", tv: "televisions", custom: "customViewports",
};

// Category tabs use short names so every category fits in one row.
const tabLabels: Record<DeviceGalleryGroupId, TranslationKey | "Android" | "iOS"> = {
  ...groupLabels, ios: "iOS", android: "Android", custom: "custom",
};

export interface GalleryBarState { onReload: () => void }

interface AllDevicesViewProps {
  url: string;
  onClose: () => void;
  onOpenDevice: (deviceId: string, url: string) => void;
  onAddDevice: (deviceId: string, url: string) => void;
  /** Screenshot of one device, cut out of the page; resolves when the capture is done. */
  onCaptureDevice: (target: HTMLElement, device: Device, url: string, slot: PreviewSlot, size: { width: number; height: number }) => Promise<void>;
  onBarChange?: (bar: GalleryBarState | null) => void;
  menuOpen?: boolean;
  narrow: boolean;
  size: { width: number; height: number };
  sync: { scroll: boolean; navigation: boolean };
  onSyncChange: (sync: { scroll: boolean; navigation: boolean }) => void;
  settingsRef: RefObject<HTMLButtonElement | null>;
  onSettings: () => void;
  onCloseViewer: () => void;
  restore?: { category: string; scrollTop: number };
  onStateChange?: (state: { category: DeviceGalleryGroupId; scrollTop: number }) => void;
}

export function AllDevicesView(props: AllDevicesViewProps) {
  const { devices } = useDeviceCatalog();
  // Each category lists the latest devices first.
  const groups = useMemo(() => groupGalleryDevices(devices).map(group => ({ ...group, devices: [...group.devices].sort(newestFirst) })), [devices]);
  const [page, setPage] = useState<{ id: DeviceGalleryGroupId; url: string; focusCategory: boolean }>(() => ({
    id: groups.some(group => group.id === props.restore?.category) ? props.restore!.category as DeviceGalleryGroupId : "ios",
    url: props.url, focusCategory: false,
  }));
  const [loadingMode, setLoadingMode] = useState<GalleryLoadingMode | null>(null);
  const [loadingPaused, setLoadingPaused] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void readStore<unknown>(LOADING_MODE_KEY, "fast").catch(() => "fast").then(mode => {
      if (!cancelled) setLoadingMode(mode === "gentle" ? "gentle" : "fast");
    });
    return () => { cancelled = true; };
  }, []);
  const changeLoadingMode = (mode: GalleryLoadingMode) => {
    setLoadingMode(mode);
    void writeStore(LOADING_MODE_KEY, mode).catch(() => {});
  };
  const group = groups.find(candidate => candidate.id === page.id) ?? groups[0];
  if (!group) return null;
  // A category owns its documents and queue. Changing the key tears both down;
  // hidden categories must never retain iframes or continue background loading.
  return <GalleryPage key={group.id} {...props} url={page.url} group={group} groups={groups}
    focusCategory={page.focusCategory} onSelectGroup={(id, url) => setPage({ id, url, focusCategory: true })}
    loadingMode={loadingMode} changeLoadingMode={changeLoadingMode} loadingPaused={loadingPaused}
    onToggleLoading={() => setLoadingPaused(current => !current)}/>;
}

function GalleryPage({ url, onClose, onOpenDevice, onAddDevice, onCaptureDevice, onBarChange, menuOpen = false, group, groups, onSelectGroup, focusCategory,
  loadingMode, changeLoadingMode, loadingPaused, onToggleLoading, restore, onStateChange, narrow, size, sync, onSyncChange, settingsRef, onSettings, onCloseViewer }: AllDevicesViewProps & {
  focusCategory: boolean;
  group: DeviceGalleryGroup;
  groups: DeviceGalleryGroup[];
  onSelectGroup: (id: DeviceGalleryGroupId, url: string) => void;
  loadingMode: GalleryLoadingMode | null;
  changeLoadingMode: (mode: GalleryLoadingMode) => void;
  loadingPaused: boolean;
  onToggleLoading: () => void;
}) {
  const { t } = useI18n();
  const devices = group.devices;
  const simulator = useSimulator();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [viewMode, setViewMode] = useState(false);
  const local = useMemo(() => isLocalDevelopmentUrl(url), [url]);
  const loadPolicy = useRef(loadingPolicy(loadingMode, loadingPaused, local));
  loadPolicy.current = loadingPolicy(loadingMode, loadingPaused, local);
  // The enlarged device lives in its own popup slot with its own document,
  // so opening it never pulls the card out of the grid behind it.
  const [popup, setPopup] = useState<PreviewSlot | null>(null);
  const popupRef = useRef(popup);
  popupRef.current = popup;
  const expandedDeviceId = popup?.deviceId ?? null;
  const [activeSlotId, setActiveSlot] = useState("");
  const [changes, setChanges] = useState<Record<string, PreviewSlot>>({});
  const [liveSlotIds, setLiveSlotIds] = useState(() => new Set<string>());
  const [nearSlotIds, setNearSlotIds] = useState(() => new Set<string>());
  const [loadState, setLoadState] = useState<GalleryLoadSnapshot & { generation: number }>(() => ({ generation: -1, states: new Map(), requests: new Map() }));
  const loadQueueRef = useRef<{ generation: number; queue: ReturnType<typeof createGalleryLoadQueue> } | null>(null);
  const pendingNavigation = useRef(new Map<string, string>());
  const [initialPreferences] = useState(() => new Map(simulator.slots.map(slot => [slot.deviceId, slot.browserPreferences])));
  const observedUrls = useRef(new Map<string, string>());
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [position, setPosition] = useState(1);
  const [barWidth, setBarWidth] = useState(0);
  useLayoutEffect(() => { const scroller = scrollRef.current; if (scroller) setBarWidth(scroller.offsetWidth - scroller.clientWidth); }, []);
  const [menu, setMenu] = useState<"loading" | "sync" | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useDismiss(menu !== null, [railRef], closeMenu);
  const baseSlots = useMemo(() => devices.map(device => ({
    id: `gallery-${device.id}`, deviceId: device.id, url,
    orientation: getDefaultOrientation(device), zoom: 0.58,
    zoomMode: "fit" as const, reloadToken: 0, showFrame: true,
    browserPreferences: initialPreferences.get(device.id),
  })), [devices, initialPreferences, url]);
  const slots = useMemo(() => baseSlots.map(slot => changes[slot.id] ?? slot), [baseSlots, changes]);
  const liveSlots = useMemo(() => popup ? [popup]
    : slots.filter(slot => liveSlotIds.has(slot.id) && loadState.generation === refreshVersion && loadState.requests.has(slot.id)), [popup, slots, liveSlotIds, loadState.generation, loadState.requests, refreshVersion]);
  const syncSourceId = popup ? POPUP_SLOT_ID : liveSlots.some(slot => slot.id === activeSlotId) ? activeSlotId : liveSlots[0]?.id ?? "";
  const setSlotLive = useCallback((id: string, live: boolean) => {
    // Visibility controls bridge activity, never the iframe's lifetime or src.
    setLiveSlotIds(current => {
      if (current.has(id) === live) return current;
      const next = new Set(current);
      if (live) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  const setSlotNear = useCallback((id: string, near: boolean) => {
    setNearSlotIds(current => {
      if (current.has(id) === near) return current;
      const next = new Set(current);
      if (near) next.add(id); else next.delete(id);
      return next;
    });
  }, []);
  const slotsByDevice = useMemo(() => new Map(slots.map(slot => [slot.deviceId, slot])), [slots]);
  const count = devices.length;
  const loadOrder = useMemo(() => devices.map(device => `gallery-${device.id}`), [devices]);
  const currentLoads = loadState.generation === refreshVersion ? loadState : undefined;
  const loadedCount = [...(currentLoads?.states.values() ?? [])].filter(status => status === "loaded").length;
  const incompleteIds = [...(currentLoads?.states.entries() ?? [])].filter(([, status]) => status === "incomplete" || status === "error").map(([id]) => id);
  const display = simulator.display;
  const selectedGroup = group.id;

  const updateSlot = useCallback((id: string, update: (slot: PreviewSlot) => PreviewSlot) => {
    if (id === POPUP_SLOT_ID) { setPopup(current => current && update(current)); return; }
    setChanges(current => {
      const slot = current[id] ?? baseSlots.find(candidate => candidate.id === id);
      return slot ? { ...current, [id]: update(slot) } : current;
    });
  }, [baseSlots]);
  const observeSlotUrl = useCallback((id: string, nextUrl: string) => { observedUrls.current.set(id, nextUrl); }, []);
  const getSlotUrl = useCallback((id: string) => observedUrls.current.get(id)
    ?? (id === POPUP_SLOT_ID ? popupRef.current?.url : slots.find(slot => slot.id === id)?.url) ?? url, [slots, url]);
  useEffect(() => {
    const queue = createGalleryLoadQueue(loadOrder, {
      // Loading every offscreen iframe multiplies the site's scripts, timers
      // and network requests. Start only the rows the user is approaching.
      visibleOnly: true,
      onChange: snapshot => setLoadState({ ...snapshot, generation: refreshVersion }),
      onStart: id => {
        const nextUrl = pendingNavigation.current.get(id);
        if (!nextUrl) return;
        pendingNavigation.current.delete(id);
        observedUrls.current.set(id, nextUrl);
        updateSlot(id, slot => ({ ...slot, url: nextUrl, reloadToken: slot.reloadToken + 1 }));
      },
    });
    loadQueueRef.current = { generation: refreshVersion, queue };
    queue.configure(loadPolicy.current);
    queue.start();
    return () => { queue.dispose(); if (loadQueueRef.current?.queue === queue) loadQueueRef.current = null; };
  }, [loadOrder, refreshVersion, updateSlot]);
  useEffect(() => { loadQueueRef.current?.queue.configure(loadingPolicy(loadingMode, loadingPaused, local)); }, [loadingMode, loadingPaused, local]);
  useEffect(() => { loadQueueRef.current?.queue.prioritize(liveSlotIds); }, [liveSlotIds, refreshVersion]);
  // Pages far from the viewport go back to the queue once they have been far
  // for a moment, so a quick scroll past a row does not reload pages the user
  // is about to come back to. Each page gets its own grace period.
  const startedIds = currentLoads?.requests;
  const farSince = useRef(new Map<string, number>());
  useEffect(() => {
    if (!startedIds) return;
    const now = Date.now();
    for (const id of startedIds.keys()) {
      if (nearSlotIds.has(id) || liveSlotIds.has(id)) farSince.current.delete(id);
      else if (!farSince.current.has(id)) farSince.current.set(id, now);
    }
    for (const id of farSince.current.keys()) if (!startedIds.has(id)) farSince.current.delete(id);
    const due = [...farSince.current.values()].map(since => since + GALLERY_UNLOAD_DELAY_MS - now);
    if (!due.length) return;
    const timer = setTimeout(() => {
      const current = loadQueueRef.current;
      if (!current || current.generation !== refreshVersion) return;
      const cutoff = Date.now() - GALLERY_UNLOAD_DELAY_MS;
      for (const [id, since] of farSince.current) if (since <= cutoff) { farSince.current.delete(id); current.queue.unload(id); }
    }, Math.max(0, Math.min(...due)));
    return () => clearTimeout(timer);
  }, [startedIds, nearSlotIds, liveSlotIds, refreshVersion]);
  // After a reload with the viewer open, return to where the gallery was, and
  // keep the background told where that is.
  const restoreScroll = useRef(restore?.category === group.id ? restore.scrollTop : 0);
  useEffect(() => {
    const top = restoreScroll.current;
    restoreScroll.current = 0;
    if (!top) return;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = top; }); });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!onStateChange || !scroller) return;
    const report = () => onStateChange({ category: group.id, scrollTop: scroller.scrollTop });
    report();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => { clearTimeout(timer); timer = setTimeout(report, 300); };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => { clearTimeout(timer); scroller.removeEventListener("scroll", onScroll); };
  }, [group.id, onStateChange]);
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frame = 0;
    const locate = () => {
      const view = scroller.getBoundingClientRect();
      const cards = Array.from(scroller.querySelectorAll<HTMLElement>("[data-gallery-device-id]"));
      const index = cards.findLastIndex(card => { const box = card.getBoundingClientRect(); return box.top + box.height / 2 < view.bottom; });
      setPosition(Math.max(0, index) + 1);
    };
    let settle: ReturnType<typeof setTimeout> | undefined;
    const update = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(locate); };
    const onScroll = () => {
      update();
      scroller.dataset.scrolling = "";
      clearTimeout(settle);
      settle = setTimeout(() => { delete scroller.dataset.scrolling; }, GALLERY_SCROLL_PAUSE_MS);
    };
    update();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); clearTimeout(settle); delete scroller.dataset.scrolling; scroller.removeEventListener("scroll", onScroll); };
  }, [size]);
  const previewLoaded = useCallback((id: string, request: number, status: GalleryLoadResult) => {
    if (loadQueueRef.current?.generation === refreshVersion) loadQueueRef.current.queue.settle(id, request, status);
  }, [refreshVersion]);
  const previewReady = useCallback((id: string, request: number) => {
    if (loadQueueRef.current?.generation === refreshVersion) loadQueueRef.current.queue.release(id, request);
  }, [refreshVersion]);
  const queueNavigation = useCallback((id: string, nextUrl: string) => {
    if (id === POPUP_SLOT_ID) return;
    if ((pendingNavigation.current.get(id) ?? getSlotUrl(id)) === nextUrl) return;
    pendingNavigation.current.set(id, nextUrl);
    loadQueueRef.current?.queue.enqueue(id);
  }, [getSlotUrl]);
  const reloadSlot = useCallback((id: string) => {
    if (id === POPUP_SLOT_ID) {
      const pageUrl = observedUrls.current.get(id);
      setPopup(current => current && { ...current, url: pageUrl ?? current.url, reloadToken: current.reloadToken + 1 });
      return;
    }
    pendingNavigation.current.set(id, getSlotUrl(id));
    loadQueueRef.current?.queue.retry(id);
  }, [getSlotUrl]);
  // The device touched last is drawn in front, so a moved device never hides behind its neighbours.
  const [layers, setLayers] = useState<Record<string, number>>({});
  const raise = useCallback((id: string) => setLayers(current => {
    const top = Math.max(0, ...Object.values(current));
    return current[id] === top && top > 0 ? current : { ...current, [id]: top + 1 };
  }), []);
  const refreshAll = useCallback(() => {
    loadQueueRef.current?.queue.dispose();
    pendingNavigation.current.clear();
    observedUrls.current.clear();
    setChanges({});
    setLayers({});
    setActiveSlot("");
    // Remount every preview to clear page scroll, drafts, and bridge state,
    // and restart using the selected loading mode (remaining paused if requested).
    setRefreshVersion(version => version + 1);
  }, []);
  const zoomSlot = useCallback((id: string, direction: "in" | "out") => updateSlot(id, slot => ({
    ...slot, zoom: nextZoom(slot.zoom, direction), zoomMode: "custom",
  })), [updateSlot]);
  const setSlotZoomMode = useCallback((id: string, zoomMode: PreviewSlot["zoomMode"]) => updateSlot(id, slot => ({
    ...slot, zoomMode, zoom: zoomMode === "actual" ? 1 : zoomMode === "fit" ? 0.58 : slot.zoom,
  })), [updateSlot]);
  const setSlotBrowserPreferences = useCallback((id: string, preferences: BrowserPreferences) => updateSlot(id, slot => ({
    ...slot, browserPreferences: { ...slot.browserPreferences, ...preferences },
  })), [updateSlot]);
  const rotateSlot = useCallback((id: string) => updateSlot(id, slot => ({ ...slot, orientation: nextOrientation(slot.orientation) })), [updateSlot]);
  // Devices are moved and resized as on the workspace canvas, for as long as All devices stays open.
  const setSlotZoom = useCallback((id: string, zoom: number) => updateSlot(id, slot => ({ ...slot, zoom: clampZoom(zoom), zoomMode: "custom" })), [updateSlot]);
  const setSlotCanvasPosition = useCallback((id: string, position: { x: number; y: number } | null) => updateSlot(id, slot => {
    const { canvasPosition: _previous, ...rest } = slot;
    return position ? { ...rest, canvasPosition: position } : rest;
  }), [updateSlot]);
  const scope = useMemo(() => ({
    slots: liveSlots, activeSlotId: syncSourceId, display, setActiveSlot, observeSlotUrl, getSlotUrl, reloadSlot, zoomSlot, setSlotZoomMode, setSlotBrowserPreferences, rotateSlot,
    setSlotZoom, setSlotCanvasPosition, setSlotUrl: queueNavigation,
  }), [liveSlots, syncSourceId, display, observeSlotUrl, getSlotUrl, reloadSlot, zoomSlot, setSlotZoomMode, setSlotBrowserPreferences, rotateSlot, setSlotZoom, setSlotCanvasPosition, queueNavigation]);
  // The popup steps through this category in gallery order, keeping the page
  // it is showing. The button that was used keeps focus on the next device.
  const stepFocus = useRef<"previous" | "next" | null>(null);
  const expandedIndex = expandedDeviceId ? devices.findIndex(device => device.id === expandedDeviceId) : -1;
  const popupSlot = useCallback((deviceId: string, pageUrl: string): PreviewSlot => {
    const card = slotsByDevice.get(deviceId)!;
    return { ...card, id: POPUP_SLOT_ID, url: pageUrl, zoom: 0.58, zoomMode: "fit", reloadToken: 0 };
  }, [slotsByDevice]);
  const enlarge = useCallback((id: string) => {
    stepFocus.current = null;
    observedUrls.current.delete(POPUP_SLOT_ID);
    setPopup(popupSlot(id, getSlotUrl(`gallery-${id}`)));
    setActiveSlot(POPUP_SLOT_ID);
  }, [getSlotUrl, popupSlot]);
  const stepExpanded = useCallback((direction: "previous" | "next") => {
    const current = popupRef.current;
    const index = current ? devices.findIndex(device => device.id === current.deviceId) : -1;
    const target = index < 0 ? undefined : devices[index + (direction === "next" ? 1 : -1)];
    if (!target) return;
    const pageUrl = getSlotUrl(POPUP_SLOT_ID);
    observedUrls.current.delete(POPUP_SLOT_ID);
    stepFocus.current = direction;
    setPopup(popupSlot(target.id, pageUrl));
  }, [devices, getSlotUrl, popupSlot]);
  const closePopup = useCallback(() => {
    const current = popupRef.current;
    if (!current) return;
    const pageUrl = getSlotUrl(POPUP_SLOT_ID);
    observedUrls.current.delete(POPUP_SLOT_ID);
    // With navigation sync, the gallery follows a page opened in the popup.
    if (display.navigationSync && pageUrl !== current.url) for (const base of baseSlots) queueNavigation(base.id, pageUrl);
    setPopup(null);
    setActiveSlot("");
    requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-gallery-device-id="${current.deviceId}"] [data-gallery-enlarge]`)?.focus({ preventScroll: true }));
  }, [baseSlots, display.navigationSync, getSlotUrl, queueNavigation]);

  useEffect(() => {
    if (!display.navigationSync) return;
    const followNavigation = (event: Event) => {
      const detail = (event as CustomEvent<{ slotId: string; url: string }>).detail;
      if (!detail || !baseSlots.some(slot => slot.id === detail.slotId)) return;
      pendingNavigation.current.delete(detail.slotId);
      loadQueueRef.current?.queue.cancelPending(detail.slotId);
      // Queue the latest URL across this category, applying it to offscreen
      // previews when they approach the viewport. Keep the source intact.
      for (const base of baseSlots) if (base.id !== detail.slotId) queueNavigation(base.id, detail.url);
    };
    window.addEventListener("MDV_NAVIGATION_EVENT", followNavigation);
    return () => window.removeEventListener("MDV_NAVIGATION_EVENT", followNavigation);
  }, [baseSlots, display.navigationSync, queueNavigation]);

  // Opening the gallery or changing category puts focus on the current category.
  useLayoutEffect(() => {
    const category = rootRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const target = category?.getClientRects().length ? category : rootRef.current?.querySelector<HTMLElement>("[data-gallery-category] button");
    target?.focus({ preventScroll: true });
  }, [focusCategory]);
  const menuOpenRef = useRef(menuOpen);
  menuOpenRef.current = menuOpen || menu !== null;
  useEffect(() => {
    const close = () => viewMode ? setViewMode(false) : expandedDeviceId ? closePopup() : onClose();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !menuOpenRef.current) { event.preventDefault(); close(); return; }
      if (!expandedDeviceId || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.composedPath()[0];
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [role='slider']"))) return;
      const rtl = rootRef.current?.closest("[dir='rtl']") !== null;
      event.preventDefault();
      stepExpanded((event.key === "ArrowRight") !== rtl ? "next" : "previous");
    };
    const closeFromPreview = (event: MessageEvent) => {
      if (event.data?.type !== "MDV_PREVIEW_ESCAPE") return;
      if (Array.from(rootRef.current?.querySelectorAll("iframe") ?? []).some(frame => frame.contentWindow === event.source)) close();
    };
    const target = getViewerEventTarget();
    target.addEventListener("keydown", closeOnEscape);
    window.addEventListener("message", closeFromPreview);
    return () => { target.removeEventListener("keydown", closeOnEscape); window.removeEventListener("message", closeFromPreview); };
  }, [closePopup, expandedDeviceId, onClose, stepExpanded, viewMode]);

  const jumpToGroup = (id: DeviceGalleryGroupId) => {
    if (id !== selectedGroup) onSelectGroup(id, display.navigationSync ? getSlotUrl(syncSourceId) : url);
  };
  useEffect(() => { onBarChange?.({ onReload: refreshAll }); return () => onBarChange?.(null); }, [onBarChange, refreshAll]);
  // Groups are sorted newest first, so the narrowest and widest can be anywhere.
  const groupWidths = group.devices.map(device => device.cssViewport.width);
  const [narrowest, widest] = [Math.min(...groupWidths), Math.max(...groupWidths)];
  const widthRange = narrowest === widest ? `${narrowest}` : `${narrowest}–${widest}`;

  const synced = sync.scroll || sync.navigation;
  const quiet = expandedDeviceId !== null;
  const top = narrow && !viewMode ? BAR_HEIGHT : EDGE;
  const start = viewMode || narrow ? 4 : GALLERY_RAIL;
  const free = display.previewStyle === "free";
  const layout = useMemo(() => {
    const room = size.height - top - EDGE;
    return layoutGallery(devices.map(device => galleryFrame(device, slotsByDevice.get(device.id)!, free)), {
      width: Math.max(120, size.width - barWidth - start - TAB_ROOM - EDGE), maxHeight: Math.max(120, room),
      rowHeight: Math.max(120, Math.min(GALLERY_ROW_MAX, room, size.height * (WIDE_GROUPS.has(group.id) ? 0.5 : 0.7))),
      gapX: GALLERY_GAP, gapY: GALLERY_ROW_GAP,
    });
  }, [barWidth, devices, free, group.id, size.height, size.width, slotsByDevice, start, top]);
  const contentHeight = top + layout.height + EDGE;
  const tools = <>
    <button type="button" aria-label={t(loadingPaused ? "resumeLoading" : "pauseLoading")} title={t(loadingPaused ? "resumeLoading" : "pauseLoading")} onClick={onToggleLoading} className={barIcon}>{loadingPaused ? <PlayIcon size={19} /> : <PauseIcon size={19} />}</button>
    <button type="button" aria-label={t("reloadAll")} title={t("resetGalleryPreviews")} onClick={refreshAll} className={barIcon}><ReloadIcon size={19} /></button>
    <button type="button" aria-label={t("syncBetweenDevices")} title={t("syncBetweenDevices")} aria-pressed={synced} aria-expanded={menu === "sync"} className={cx(barIcon, synced && "bg-press")}
      onClick={() => { onSyncChange({ scroll: !synced, navigation: !synced }); setMenu("sync"); }}><LinkIcon size={19} /></button>
    <button type="button" data-back-to-workspace aria-label={t("backToWorkspace")} title={t("tipBackToWorkspace")} onClick={onClose} className={barIcon}><BackIcon size={19} className="rtl:rotate-180" /></button>
    <button type="button" aria-label={t("closeViewer")} title={t("closeViewer")} onClick={onCloseViewer} className={barIcon}><CloseIcon size={19} /></button>
  </>;
  const counter = (
    <button ref={settingsRef} type="button" data-gallery-load-progress aria-expanded={menu === "loading"} onClick={() => setMenu(current => current === "loading" ? null : "loading")}
      aria-label={`${t("galleryPosition", { index: position, count })} · ${t("galleryLoadedPreviews", { loaded: loadedCount, count })}`}
      className={cx("relative shrink-0 rounded-[14px] px-1 text-center font-condensed text-[13px] font-[650] leading-4 tabular-nums hover:bg-press", narrow ? "h-9 px-2.5" : "min-h-9 w-full", focusRing)}>
      {t("galleryPosition", { index: position, count })}
      {incompleteIds.length > 0 && <span aria-hidden="true" className="absolute end-0.5 top-0.5 size-2 rounded-full bg-warn" />}
    </button>
  );
  const menuRow = cx("flex h-[38px] w-full items-center gap-2.5 rounded-xl px-2.5 text-start text-[15px] font-semibold hover:bg-press", focusRing);
  const run = (action: () => void) => () => { closeMenu(); action(); };
  const openMenu = menu && (
    <div data-gallery-menu={menu} className={cx("mdv-panel absolute z-10 flex w-[290px] flex-col rounded-[20px] p-1.5", narrow ? "end-0 top-full mt-2" : cx("start-full ms-2", menu === "sync" ? "top-[114px]" : "top-0"))}>
      {menu === "sync" ? <>
        <SyncRow icon={<ScrollSyncIcon size={17} />} label={t("syncTogether")} checked={sync.scroll} onChange={scroll => onSyncChange({ ...sync, scroll })} />
        <SyncRow icon={<NavigationSyncIcon size={17} />} label={t("syncPages")} checked={sync.navigation} onChange={navigation => onSyncChange({ ...sync, navigation })} />
      </> : <>
        <p role="status" className="px-2.5 py-2 text-[14px] font-medium text-muted">{t("galleryLoadedPreviews", { loaded: loadedCount, count })}</p>
        <Segmented size="sm" label={t("previewLoadingSpeed")} value={loadingMode ?? "fast"} onChange={changeLoadingMode} className="mb-1"
          options={[{ value: "fast", label: t("fast"), title: t("galleryFastLoading") }, { value: "gentle", label: t("gentle"), title: t("galleryGentleLoading") }]} />
        {incompleteIds.length > 0 && <button type="button" title={t("retryIncompletePreviews")} onClick={run(() => incompleteIds.forEach(reloadSlot))} className={menuRow}><ReloadIcon size={18} />{t("retryCount", { count: incompleteIds.length })}</button>}
        <button type="button" data-view-only-toggle onClick={run(() => setViewMode(true))} className={menuRow}><EyeIcon size={18} />{t("hideControls")}</button>
        <button type="button" data-settings-toggle onClick={run(onSettings)} className={menuRow}><SettingsIcon size={18} />{t("settings")}</button>
      </>}
    </div>
  );

  return (
    <SimulatorScopeProvider value={scope}>
      <div ref={rootRef} data-all-devices-view data-gallery-page={selectedGroup} aria-label={t("allDevices")} className="mdv-stage absolute inset-0 text-ink">
        {!viewMode && (
          <nav ref={railRef} data-main-toolbar aria-label={t("allDevices")} inert={quiet} aria-hidden={quiet || undefined}
            className={cx("absolute z-30 flex justify-between gap-2", narrow ? "inset-x-2.5 top-2 h-11" : "inset-y-2.5 start-2 w-[62px] flex-col")}>
            {narrow ? (
              <div data-gallery-category className="mdv-glass-dense flex min-w-0 rounded-[18px] p-1">
                <Dropdown label={t("deviceCategories")} value={selectedGroup} onChange={jumpToGroup} className="min-w-0" options={groups.map(item => ({ value: item.id, label: `${t(groupLabels[item.id])} · ${item.devices.length}` }))} />
              </div>
            ) : (
              <div role="group" aria-label={t("deviceCategories")} className="mdv-glass-dense flex min-h-0 flex-col gap-0.5 overflow-y-auto rounded-[18px] p-1 [scrollbar-width:none]">
                {groups.map(item => {
                  const current = selectedGroup === item.id;
                  return (
                    <button type="button" key={item.id} aria-current={current ? "page" : undefined} onClick={() => jumpToGroup(item.id)}
                      title={current ? `${t(groupLabels[item.id])} · ${t("galleryWidthRange", { range: widthRange })}` : t(groupLabels[item.id])}
                      className={cx("flex h-12 shrink-0 flex-col items-center justify-center rounded-[14px] font-condensed text-[13px] font-[650] leading-4", current ? "bg-primary text-on-primary" : "hover:bg-press", focusRing)}>
                      <span className="max-w-full truncate">{tabLabels[item.id] === "Android" || tabLabels[item.id] === "iOS" ? tabLabels[item.id] : t(tabLabels[item.id] as TranslationKey)}</span>
                      <span className="font-medium tabular-nums">{item.devices.length}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="relative shrink-0">
              <div className={cx("mdv-glass-dense flex items-center gap-0.5 rounded-[18px] p-1", !narrow && "flex-col")}>{counter}{tools}</div>
              {openMenu}
            </div>
          </nav>
        )}

        <div ref={scrollRef} data-gallery-scroll tabIndex={quiet ? -1 : 0} aria-label={t("allDevices")}
          className={cx("absolute inset-0 isolate overflow-x-hidden overscroll-contain data-scrolling:[&_iframe]:pointer-events-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent", quiet ? "overflow-y-hidden [scrollbar-gutter:stable]" : "overflow-y-scroll")}>
          <section key={group.id} data-gallery-group={group.id} aria-labelledby={`gallery-heading-${group.id}`} className="overflow-x-clip">
            <h1 id={`gallery-heading-${group.id}`} className="sr-only">{t(groupLabels[group.id])} · {t("galleryWidthRange", { range: widthRange })}</h1>
            <div data-gallery-grid className="relative" style={{ height: contentHeight }}>
              {group.devices.map((device, index) => <GalleryCard key={`${device.id}-${refreshVersion}`} device={device} slot={slotsByDevice.get(device.id)!} display={display} scrollRef={scrollRef} view={size} top={top}
                start={start} at={layout.places[index]} contentHeight={contentHeight} inactive={quiet}
                loadRequest={currentLoads?.requests.get(`gallery-${device.id}`)} loadStatus={currentLoads?.states.get(`gallery-${device.id}`) ?? "queued"}
                onPreviewLoad={previewLoaded} onPreviewReady={previewReady} layer={layers[slotsByDevice.get(device.id)!.id]} onRaise={raise} onEnlarge={enlarge} onLiveChange={setSlotLive} onNearChange={setSlotNear}/>)}
            </div>
          </section>
        </div>
        {popup && <>
          <div aria-hidden="true" data-gallery-backdrop onClick={closePopup} className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px]"/>
          <GalleryPopup device={devices[expandedIndex]} slot={popup} display={display} index={expandedIndex} count={count} stepFocus={stepFocus}
            onStep={stepExpanded} onClose={closePopup} onReload={() => reloadSlot(POPUP_SLOT_ID)}
            onOpenTab={() => window.open(getSlotUrl(POPUP_SLOT_ID), "_blank", "noopener,noreferrer")}
            onOpen={() => onOpenDevice(popup.deviceId, getSlotUrl(POPUP_SLOT_ID))}
            onAdd={() => onAddDevice(popup.deviceId, getSlotUrl(POPUP_SLOT_ID))}
            onCapture={(target, size) => onCaptureDevice(target, devices[expandedIndex], getSlotUrl(POPUP_SLOT_ID), popup, size)}/>
        </>}
        {viewMode && <ViewModeBar showModes={false} single={false} position="" canStep={false} onShowAll={() => {}} onShowOne={() => {}} onPrevious={() => {}} onNext={() => {}} onExit={() => setViewMode(false)} />}
      </div>
    </SimulatorScopeProvider>
  );
}

const GalleryCard = memo(function GalleryCard({ device, slot, display, scrollRef, view, top, start, at, contentHeight, inactive, loadRequest, loadStatus, layer, onRaise, onPreviewLoad, onPreviewReady, onEnlarge, onLiveChange, onNearChange }: {
  device: Device; slot: PreviewSlot; display: DisplaySettings; scrollRef: RefObject<HTMLDivElement | null>;
  view: { width: number; height: number }; top: number; start: number; at: GalleryPlace; contentHeight: number;
  /** True while the enlarged popup is open: the card stays in place but goes quiet. */
  inactive: boolean;
  loadRequest?: number; loadStatus: GalleryLoadStatus;
  onPreviewLoad: (id: string, request: number, status: GalleryLoadResult) => void;
  onPreviewReady: (id: string, request: number) => void;
  onEnlarge: (id: string) => void;
  /** Its place front to back among the devices touched so far; untouched ones keep page order. */
  layer?: number; onRaise: (id: string) => void;
  onLiveChange: (id: string, live: boolean) => void;
  /** Within the keep zone around the viewport: the card may keep its page. */
  onNearChange: (id: string, near: boolean) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [near, setNear] = useState(false);
  const simulator = useSimulatorRef();
  const live = !inactive && visible;
  const previewDisplay = useMemo(() => live ? display : { ...display, scrollSync: false, navigationSync: false }, [display, live]);
  const enlarge = useCallback(() => onEnlarge(device.id), [device.id, onEnlarge]);
  const loaded = useCallback((id: string, status: GalleryLoadResult) => {
    if (loadRequest !== undefined) onPreviewLoad(id, loadRequest, status);
  }, [loadRequest, onPreviewLoad]);
  const ready = useCallback((id: string) => {
    if (loadRequest !== undefined) onPreviewReady(id, loadRequest);
  }, [loadRequest, onPreviewReady]);
  useEffect(() => {
    onLiveChange(slot.id, live);
    return () => onLiveChange(slot.id, false);
  }, [live, onLiveChange, slot.id]);
  useEffect(() => {
    onNearChange(slot.id, near);
    return () => onNearChange(slot.id, false);
  }, [near, onNearChange, slot.id]);
  const size = supportsOrientation(device) ? toLandscapeAwareSize(device.cssViewport, slot.orientation) : device.cssViewport;
  const { width, height } = at;
  const x = start + TAB_ROOM + at.x;
  const y = top + at.y;
  const [pointed, setPointed] = useState(false);
  const [scrolled, setScrolled] = useState(0);
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!pointed || !scroller) return;
    const follow = () => setScrolled(scroller.scrollTop);
    follow();
    scroller.addEventListener("scroll", follow, { passive: true });
    return () => scroller.removeEventListener("scroll", follow);
  }, [pointed, scrollRef]);
  const place = useMemo(() => ({
    rect: { x, y, width, height },
    area: { width: view.width, height: contentHeight, start, top },
    shown: { top: scrolled + top, bottom: scrolled + view.height }, tape: "ink" as const,
  }), [contentHeight, height, scrolled, start, top, view.height, view.width, width, x, y]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { root: scrollRef.current, rootMargin: "200px 0px" });
    const keep = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: scrollRef.current, rootMargin: `${GALLERY_KEEP_MARGIN}px 0px` });
    observer.observe(element);
    keep.observe(element);
    return () => { observer.disconnect(); keep.disconnect(); };
  }, [scrollRef]);

  const incomplete = loadStatus === "incomplete" || loadStatus === "error";
  const settled = incomplete || loadStatus === "loaded";
  const deferredNavigation = loadStatus === "queued" && loadRequest !== undefined;
  const tabAttributes = useMemo(() => ({ "data-gallery-enlarge": "" }), []);
  const name = shortName(device.name);
  // The card never leaves the grid: enlarging opens a separate popup above the
  // backdrop, so the gallery behind it keeps every device in place. As on the
  // workspace canvas, a device and its name can be dragged over the other
  // cards and its corner resizes it, so only those parts take the pointer.
  return <div ref={ref} data-gallery-device-id={device.id} data-gallery-width={size.width} data-gallery-height={size.height} data-gallery-load-state={loadStatus}
    inert={inactive} aria-hidden={inactive || undefined} style={{ width, height, top: y, insetInlineStart: x, zIndex: layer }}
    onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)} onFocus={() => setPointed(true)}
    className={cx("group/device pointer-events-none absolute",
      !inactive && "hover:!z-[100000] focus-within:!z-[100000]",
      // Far-offscreen cards whose page has settled skip style, layout and paint
      // (and their pages' rendering) while keeping each document and its state.
      // Retained documents awaiting navigation also stay quiet; pages still
      // loading keep rendering so they can report completion.
      !visible && (settled || deferredNavigation) && "[content-visibility:hidden]")}>
    <article onPointerDownCapture={() => { onRaise(slot.id); simulator.current.setActiveSlot(slot.id); }} onFocusCapture={() => simulator.current.setActiveSlot(slot.id)}
      className="group/card flex h-full min-h-0 min-w-0 flex-col">
      {loadRequest !== undefined
        ? <PreviewCard slot={slot} device={device} display={previewDisplay} visualsActive={live} onLoadStateChange={loaded} onPageReady={ready}
            place={place} tabAttributes={tabAttributes} onExpand={enlarge} expandLabel={t("enlargePreview")}
            canvas align="bottom" removable={false} focused={false} first last/>
        : <>
            <div className="grid min-h-0 flex-1 place-content-center rounded-3xl bg-press text-[14px] font-medium text-muted">{t("queuedPosition")}</div>
            <div className="absolute -start-[25px]" style={{ top: Math.min(46, height * 0.1) }}>
              <DeviceTab name={name} width={size.width} tape="ink" maxHeight={Math.max(64, height * 0.8)} label={`${name}. ${t("enlargePreview")}`} title={`${device.name} · ${size.width}×${size.height}`} attributes={tabAttributes} onClick={enlarge} />
            </div>
          </>}
    </article>
  </div>;
});

type StepDirection = "previous" | "next";

// One enlarged device at a time, always the same size whatever the device or
// its orientation; the device scales to fit inside it.
function GalleryPopup({ device, slot, display, index, count, stepFocus, onStep, onClose, onOpenTab, onOpen, onAdd, onReload, onCapture }: {
  device: Device; slot: PreviewSlot; display: DisplaySettings;
  index: number; count: number; stepFocus: RefObject<StepDirection | null>;
  onStep: (direction: StepDirection) => void; onClose: () => void;
  onOpenTab: () => void; onOpen: () => void; onAdd: () => void; onReload: () => void;
  onCapture: (target: HTMLElement, size: { width: number; height: number }) => Promise<void>;
}) {
  const { t } = useI18n();
  const simulator = useSimulatorRef();
  const popupRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const optionsMenuRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const visualChecks = useVisualRegression({
    slotId: slot.id, deviceId: device.id, deviceName: device.name, orientation: slot.orientation,
    menuOpen: optionsOpen, getFrame: () => popupRef.current?.querySelector("iframe"),
    getUrl: () => simulator.current.getSlotUrl(slot.id), dismissMenu: () => setOptionsOpen(false),
  });
  const size = supportsOrientation(device) ? toLandscapeAwareSize(device.cssViewport, slot.orientation) : device.cssViewport;
  const ios = getFrameProfile(device).platform === "ios";
  const geometry = getBrowserGeometry(device, size, slot.browserPreferences, { orientation: slot.orientation });
  const closeOptions = () => { setOptionsOpen(false); optionsButtonRef.current?.focus({ preventScroll: true }); };

  // Keep focus on the step button that was used, so repeated presses keep
  // walking the category; otherwise start on close.
  useLayoutEffect(() => {
    setScale(null);
    setOptionsOpen(false);
    const step = stepFocus.current === "previous" ? previousRef.current : stepFocus.current === "next" ? nextRef.current : null;
    (step && !step.disabled ? step : closeRef.current)?.focus({ preventScroll: true });
  }, [device.id, stepFocus]);
  useEffect(() => {
    if (!optionsOpen) return;
    const closeOutside = (event: Event) => {
      if (!optionsMenuRef.current?.contains(event.target as Node) && !optionsButtonRef.current?.contains(event.target as Node)) setOptionsOpen(false);
    };
    const target = getViewerEventTarget();
    target.addEventListener("pointerdown", closeOutside);
    return () => target.removeEventListener("pointerdown", closeOutside);
  }, [optionsOpen]);
  const cycleFocus = (last: boolean) => {
    const controls = popupRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), select, iframe");
    controls?.[last ? controls.length - 1 : 0]?.focus({ preventScroll: true });
  };
  const menuItem = cx("flex h-[38px] items-center rounded-xl px-2.5 text-start text-[15px] font-semibold hover:bg-press", focusRing);
  const capture = () => {
    const target = popupRef.current?.querySelector<HTMLElement>("[data-device-capture]");
    if (!target || capturing) return;
    setOptionsOpen(false);
    setCapturing(true);
    void onCapture(target, size).finally(() => setCapturing(false));
  };

  return (
    <div ref={popupRef} data-gallery-expanded data-gallery-popup-device={device.id} role="dialog" aria-modal="true" aria-labelledby="gallery-popup-name"
      onPointerDownCapture={() => simulator.current.setActiveSlot(slot.id)}
      className="@container/popup fixed inset-x-2.5 inset-y-2.5 z-50 mx-auto flex max-w-[1180px] flex-col overflow-hidden rounded-[20px] bg-stage shadow-[0_30px_80px_rgb(20_23_26/0.35)]">
      <span tabIndex={0} aria-hidden="true" className="sr-only" onFocus={() => cycleFocus(true)}/>
      <header className="relative flex h-[52px] shrink-0 items-center gap-1 border-b border-line-soft bg-surface px-2.5">
        <div role="group" aria-label={t("galleryPosition", { index: index + 1, count })}
          className="me-1.5 flex shrink-0 items-center gap-0.5 rounded-[14px] bg-press p-[3px]">
          <IconButton ref={previousRef} size="sm" data-gallery-step="previous" disabled={index <= 0}
            label={t("previousInCategory")} onClick={() => onStep("previous")}><ChevronLeftIcon size={15} className="rtl:rotate-180" /></IconButton>
          <span aria-hidden="true" className="min-w-11 text-center font-condensed text-[14px] font-[650] tabular-nums">{index + 1}/{count}</span>
          <IconButton ref={nextRef} size="sm" data-gallery-step="next" disabled={index >= count - 1}
            label={t("nextInCategory")} onClick={() => onStep("next")}><ChevronRightIcon size={15} className="rtl:rotate-180" /></IconButton>
        </div>
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <h2 id="gallery-popup-name" className="min-w-0 truncate text-lg font-bold">{shortName(device.name)}</h2>
          <span dir="ltr" className="shrink-0 font-condensed text-[14px] font-medium tabular-nums text-muted @max-[560px]/popup:hidden">{size.width}×{size.height}</span>
        </div>
        {/* Secondary tools fold into the menu on narrow popups, so the primary
            action and close always stay on screen. */}
        <div className="flex shrink-0 items-center gap-1">
          {supportsOrientation(device) && <IconButton size="sm" label={t("rotate")} onClick={() => simulator.current.rotateSlot(slot.id)}><RotateIcon size={16} /></IconButton>}
          <IconButton size="sm" data-gallery-capture label={t("captureAndAnnotate")} disabled={capturing} onClick={capture}><CameraIcon size={15} /></IconButton>
          <div className="flex items-center gap-1 @max-[720px]/popup:hidden">
            <IconButton size="sm" label={t("zoomOut")} disabled={slot.zoom <= 0.2} onClick={() => simulator.current.zoomSlot(slot.id, "out")}><MinusIcon size={14} /></IconButton>
            <button type="button" title={t("resetFit")} onClick={() => simulator.current.setSlotZoomMode(slot.id, "fit")} className={cx("h-8 min-w-12 rounded-xl px-1 font-condensed text-[14px] font-[650] tabular-nums text-ink hover:bg-press", focusRing)}>{scale === null ? "–" : `${Math.round(scale * 100)}%`}</button>
            <IconButton size="sm" label={t("zoomIn")} disabled={slot.zoom >= 1.6} onClick={() => simulator.current.zoomSlot(slot.id, "in")}><PlusIcon size={14} strokeWidth={2.4} /></IconButton>
          </div>
          <div className="flex items-center gap-1 @max-[620px]/popup:hidden">
            <IconButton size="sm" label={t("reloadPreview")} onClick={onReload}><ReloadIcon size={15} /></IconButton>
            <IconButton size="sm" label={t("openInTab")} title={t("galleryVerificationHelp")} onClick={onOpenTab}><OpenInTabIcon size={15} /></IconButton>
          </div>
          <div className="relative">
            <IconButton ref={optionsButtonRef} size="sm" label={t("viewportOptions")} aria-expanded={optionsOpen} pressed={optionsOpen} onClick={() => setOptionsOpen(value => !value)}><MoreIcon size={16} /></IconButton>
            {optionsOpen && <div ref={optionsMenuRef} role="group" aria-label={t("viewportOptions")} onKeyDown={event => {
              if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeOptions(); }
            }} className="absolute end-0 top-full z-30 mt-1 flex w-64 flex-col gap-1 whitespace-normal rounded-[20px] bg-surface p-1.5 text-ink shadow-popover">
              <button type="button" onClick={() => { setOptionsOpen(false); onOpen(); }} className={menuItem}>{t("openDeviceInWorkspace", { name: shortName(device.name) })}</button>
              {FEATURES.visualChecks && visualChecks.menuItems}
              <button type="button" onClick={() => { setOptionsOpen(false); simulator.current.setSlotZoomMode(slot.id, "fit"); }} className={cx(menuItem, "hidden @max-[720px]/popup:flex")}>{t("resetFit")}</button>
              <button type="button" onClick={() => { setOptionsOpen(false); onReload(); }} className={cx(menuItem, "hidden @max-[620px]/popup:flex")}>{t("reloadPreview")}</button>
              <button type="button" onClick={() => { setOptionsOpen(false); onOpenTab(); }} className={cx(menuItem, "hidden @max-[620px]/popup:flex")}>{t("openInTab")}</button>
              {ios && <div className="border-t border-line-soft p-1.5"><BrowserAppearanceSettings device={device} slot={slot} geometry={geometry} onClose={closeOptions}/></div>}
            </div>}
          </div>
          <button type="button" onClick={onAdd} className={primaryButton}>{t("addToWorkspace")}</button>
          <IconButton ref={closeRef} size="sm" label={t("backToGallery")} onClick={onClose}><CloseIcon size={16} /></IconButton>
        </div>
      </header>
      {visualChecks.dialog}
      <div className="relative min-h-0 flex-1 p-6">
        {/* A fresh document per device: the popup keeps its own page, while
            the gallery card behind it keeps its own. */}
        <PreviewCard key={device.id} slot={slot} device={device} display={display} onScaleChange={setScale}
          capturePending={capturing} align="center" removable={false} focused={false} first last/>
      </div>
      <span tabIndex={0} aria-hidden="true" className="sr-only" onFocus={() => cycleFocus(false)}/>
    </div>
  );
}
