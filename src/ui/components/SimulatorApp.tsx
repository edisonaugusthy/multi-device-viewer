import { randomId } from "../../domain/random-id";
import { supportsOrientation, toLandscapeAwareSize } from "../../domain/device/device-service";
import { getViewerContext, getViewerEventTarget, getViewerRoot } from "../../app/viewer-context";
import { reportViewerState } from "../../app/viewer-state";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDeviceCatalog } from "../../app/DeviceCatalogProvider";
import { SUPPORTED_LOCALES, useI18n } from "../../app/i18n";
import { FEATURES } from "../../app/feature-flags";
import { useReviewPrompt } from "../../app/useReviewPrompt";
import { useSimulator } from "../../app/SimulatorProvider";
import { useDeviceSets } from "../../app/useDeviceSets";
import { PRODUCT_SHORT_NAME } from "../../app/product";
import {
  LAST_SEEN_RELEASE_VERSION_KEY,
  LAST_SEEN_TOUR_KEY,
  FEATURE_TOUR_REVISION,
  PENDING_RELEASE_VERSION_KEY,
  decideStartupNotice,
  CURRENT_RELEASE_NOTES,
  type VersionReleaseNotes,
} from "../../app/release-notes";
import {
  captureTabWithOverlay,
  startTabRecording,
  stopTabRecording, runningTabRecording,
  type TabCaptureResult,
} from "../../domain/capture/capture-service";
import { extractMatte, type PixelRect } from "../../domain/capture/capture-matte";
import { getFrameProfile } from "../../domain/device/frame-profiles";
import { maxPreviewSlots } from "../../domain/simulator/simulator-service";
import { defaultDeviceIds } from "../../domain/device/device-catalog";
import { adjacentPickerDevices } from "../../domain/device/device-picker";
import { appendRecordedStep, replayResults, withoutSecrets } from "../../domain/flow/flow-service";
import type { FlowReplayRequest, FlowReplayResult, FlowStep } from "../../domain/flow/flow.types";
import { readStore, writeStore } from "../../infrastructure/storage/local-store";
import {
  enlargeDevice,
  layoutCompare,
  layoutWorkspace,
  panelBox,
  type PanelSide,
  type DeviceRect,
  type LayoutArea,
  type LayoutDevice,
} from "../../domain/simulator/workspace-layout";
import { AllDevicesView, GALLERY_RAIL, type GalleryBarState } from "./AllDevicesView";
import { AnnotationOverlay } from "./AnnotationOverlay";
import { ComparePanel, DesignAdjustPanel, DesignPane, readDesignFile, type CompareBlend, type CompareMode } from "./CompareMode";
import { designFrameKey, fitDesign, type DesignFrame } from "../interactions/design-frame";
import { useImageSize } from "../hooks/useImageSize";
import { deviceSides, estimateDeviceFrameSize } from "./DeviceFrame";
import { glyphKindFor } from "./DeviceGlyph";
import { DevicePicker, type PickerTarget } from "./DevicePicker";
import type { DevicePlace } from "./DeviceTools";
import { FirstRunGuide } from "./FirstRunGuide";
import { FixPromptPopover, type FixPromptDevice, type FixPromptPrefill } from "./FixPrompt";
import { LayoutCheckPanel } from "./LayoutCheckPanel";
import { useLayoutCheck } from "../hooks/useLayoutCheck";
import { HelpModal } from "./HelpModal";
import { PermissionsInfoModal } from "./PermissionsInfoModal";
import { PreviewCard, shortName } from "./PreviewCard";
import { RecordControls, RecordingBar, type FlowStatus } from "./RecordMenu";
import type { Device } from "../../domain/device/device.types";
import type { PreviewSlot } from "../../domain/simulator/simulator.types";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import { ReviewPromptModal } from "./ReviewPromptModal";
import { FeatureRequestModal } from "./FeatureRequestModal";
import { SettingsPopover, type BrowserBarPosition } from "./SettingsPopover";
import { cx, PanelSlotContext, type PanelSlot } from "./ui";
import { useStableCallback } from "../hooks/useStableCallback";
import { useFloatingPlacement } from "../hooks/useFloatingPlacement";
import { usePopOut } from "../../app/popout";
import { useAutoReload, useAutoReloadSetting } from "../../app/useAutoReload";
import { ViewModeBar } from "./ViewModeBar";
import { BAR_HEIGHT, RAIL_WIDTH, useSize, WorkspaceRail } from "./WorkspaceRail";
import { ProblemsPanel } from "./ProblemsPanel";
import type { ProblemsSwitchProps } from "./ProblemsSwitch";
import { useProblems } from "../hooks/useProblems";
import { CaptureMenu } from "./CaptureMenu";
import { setTracking, useTracking } from "../hooks/useTrackChanges";
import { IdentityDialog } from "./IdentityDialog";
import { chromeMajor, slotIdentity } from "../../domain/simulator/preview-identity";

type Popover = "picker" | "settings" | "fix" | "capture" | null;

interface SavedWorkspaceView {
  widths?: number[];
  /** Devices back to front on the canvas. */
  stack?: string[];
  focusedSlotId?: string | null;
  showDesignReference?: boolean;
  referenceViewportId?: string;
  designReferences?: Record<string, string>;
  designNames?: Record<string, string>;
  referenceMode?: CompareMode;
  referenceOpacity?: number;
  /** Where each device's design sits, by slot and screen size (designFrameKey), in CSS pixels of that screen. */
  designFrames?: Record<string, DesignFrame>;
  overlayBlend?: CompareBlend;
  designScrollLinked?: boolean;
}

export function SimulatorApp({ openFloating }: { openFloating?: (deviceId: string) => Promise<void> }) {
  const { t, locale } = useI18n();
  const { devices, findDevice, removeCustomDevice } = useDeviceCatalog();
  const {
    ready,
    slots,
    activeSlotId,
    display,
    addSlot,
    removeSlot,
    applyDevicePreset,
    reloadAllSlots,
    updateDisplay,
    sourceTabId,
    useCount,
    setActiveSlot,
    setSlotDevice,
    setSlotUrl,
    getSlotUrl,
    setSlotBrowserPreferences,
    zoomSlot,
    rotateSlot,
    setSlotZoomMode,
  } = useSimulator();
  const deviceSets = useDeviceSets(t);
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const [annotationImage, setAnnotationImage] = useState<string | undefined>();
  const [annotationMeta, setAnnotationMeta] = useState<{
    title: string;
    url: string;
    devices: string[];
    includeBanner?: boolean;
  }>();
  const [annotationFixDevices, setAnnotationFixDevices] = useState<FixPromptDevice[]>();
  const [capturing, setCapturing] = useState(false);
  const [capturingSlotId, setCapturingSlotId] = useState<string | undefined>();
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recordingStartedAt = useRef<number | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [flowRecording, setFlowRecording] = useState(false);
  // A flow is recorded from whichever device is used first, then only that one.
  const [flowSourceSlotId, setFlowSourceSlotId] = useState<string | null>(null);
  const flowSourceRef = useRef<string | null>(null);
  const [recordedFlow, setRecordedFlow] = useState<FlowStep[]>([]);
  const [flowReplay, setFlowReplay] = useState<FlowReplayRequest | null>(null);
  const [flowResults, setFlowResults] = useState<Record<string, FlowReplayResult>>({});
  const [viewMode, setViewMode] = useState(false);
  const [viewSingle, setViewSingle] = useState(false);
  // After the page reloaded with the gallery open, open it again on the same page.
  const [galleryRestore] = useState(() => getViewerContext()?.restore?.allDevices ?? undefined);
  const [allDevicesUrl, setAllDevicesUrl] = useState<string | null>(() => galleryRestore ? getViewerContext()?.url ?? null : null);
  const [galleryBar, setGalleryBar] = useState<GalleryBarState | null>(null);
  const galleryOpen = allDevicesUrl !== null;
  const rootRef = useRef<HTMLDivElement>(null);
  const size = useSize(rootRef);
  const narrowLayout = size.width <= 760;
  const [peekEnd, setPeekEnd] = useState(false);
  const [popover, setPopover] = useState<Popover>(null);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>({ kind: "add" });
  const [fixDeviceIds, setFixDeviceIds] = useState<string[] | undefined>();
  const [fixPrefill, setFixPrefill] = useState<FixPromptPrefill | undefined>();
  const [showPermissions, setShowPermissions] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [compare, setCompare] = useState(false);
  const [compareSlotId, setCompareSlotId] = useState(() => slots[0]?.id ?? "");
  const [designReferences, setDesignReferences] = useState<Record<string, string>>({});
  const [designNames, setDesignNames] = useState<Record<string, string>>({});
  const [compareMode, setCompareMode] = useState<CompareMode>("side-by-side");
  const [overlayOpacity, setOverlayOpacity] = useState(50);
  const [overlayBlend, setOverlayBlend] = useState<CompareBlend>("normal");
  const [overlayAdjusting, setOverlayAdjusting] = useState(false);
  const [designFrames, setDesignFrames] = useState<Record<string, DesignFrame>>({});
  const [designScrollLinked, setDesignScrollLinked] = useState(true);
  const [designScrollTop, setDesignScrollTop] = useState(0);
  const [scales, setScales] = useState<Record<string, number>>({});
  const [showFirstRun, setShowFirstRun] = useState(false);
  const [releaseNotes, setReleaseNotes] = useState<VersionReleaseNotes | null>(null);
  // Set when the startup release notes should hand over to the feature tour.
  const [tourAfterRelease, setTourAfterRelease] = useState(false);
  // The tour revision seen before this update: an update tour shows only newer steps.
  const [tourSince, setTourSince] = useState<string | null>(null);
  // Devices share one free canvas; the last one touched is drawn on top.
  const [stack, setStack] = useState<string[]>([]);
  const bringToFront = useCallback((slotId: string) => {
    setStack((current) => current[current.length - 1] === slotId ? current : [...current.filter((id) => id !== slotId), slotId]);
  }, []);
  // One device toolbar at a time. A short pause on a device shows its toolbar,
  // so passing over devices on the way elsewhere doesn't flash theirs, and
  // moving onto another device hands the toolbar over instead of showing two.
  const [toolbarSlotId, setToolbarSlotId] = useState<string | null>(null);
  const toolbarSlotRef = useRef<string | null>(null);
  toolbarSlotRef.current = toolbarSlotId;
  const toolbarTimer = useRef<number | undefined>(undefined);
  const hoverToolbar = useCallback((slotId: string, hovered: boolean, immediate = false) => {
    window.clearTimeout(toolbarTimer.current);
    if (!hovered) toolbarTimer.current = window.setTimeout(() => setToolbarSlotId(null), 300);
    else if (immediate) setToolbarSlotId(slotId);
    else if (toolbarSlotRef.current !== slotId) toolbarTimer.current = window.setTimeout(() => setToolbarSlotId(slotId), 120);
  }, []);
  useEffect(() => () => window.clearTimeout(toolbarTimer.current), []);
  const [focusedSlotId, setFocusedSlotId] = useState<string | null>(null);
  useEffect(() => { setPeekEnd(false); }, [focusedSlotId, viewMode, viewSingle]);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const lastSuccessfulFlowRun = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const fixRef = useRef<HTMLButtonElement>(null);
  const fixAnchorRef = useRef<HTMLElement | null>(null);
  const [fixSlotId, setFixSlotId] = useState<string | null>(null);
  const captureRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const overlayFileInput = useRef<HTMLInputElement>(null);
  const dark = display.darkMode;
  const freeView = display.previewStyle === "free";
  const standalonePreview = Boolean(
    (window as Window & { __MDV_STANDALONE_PREVIEW__?: boolean }).__MDV_STANDALONE_PREVIEW__,
  );
  const reviewPromptPreview =
    import.meta.env.DEV &&
    new URLSearchParams(window.location.search).has("reviewPromptPreview");
  const reviewPrompt = useReviewPrompt({
    enabled: !standalonePreview,
    hasDeviceView: ready && (slots.length > 0 || galleryOpen) && !showFirstRun && !releaseNotes,
    canPresent:
      !reviewPromptPreview &&
      !viewMode &&
      !annotationOpen &&
      popover === null &&
      !showPermissions &&
      !showHelp &&
      !showFirstRun &&
      !releaseNotes &&
      !capturing &&
      !recording &&
      !flowRecording,
  });

  useEffect(() => {
    void readStore<FlowStep[]>("mdvRecordedFlow", []).then(setRecordedFlow);
  }, []);

  useEffect(() => {
    if (!flowReplay || lastSuccessfulFlowRun.current === flowReplay.runId) return;
    if (!replayResults(flowReplay, flowResults, slots.map((slot) => slot.id)).passed) return;
    lastSuccessfulFlowRun.current = flowReplay.runId;
    reviewPrompt.noteSuccessfulAction();
  }, [flowReplay, flowResults, reviewPrompt.noteSuccessfulAction, slots]);

  useEffect(() => {
    if (!ready) return;
    void readStore<SavedWorkspaceView | null>("mdvWorkspaceView", null).then((saved) => {
      if (saved?.focusedSlotId && slots.some((slot) => slot.id === saved.focusedSlotId)) setFocusedSlotId(saved.focusedSlotId);
      if (Array.isArray(saved?.stack)) setStack(saved.stack.filter((id): id is string => typeof id === "string"));
      if (saved?.showDesignReference) setCompare(true);
      if (saved?.referenceViewportId) setCompareSlotId(saved.referenceViewportId);
      if (saved?.designReferences) setDesignReferences(saved.designReferences);
      if (saved?.designNames) setDesignNames(saved.designNames);
      if (saved?.referenceMode) setCompareMode(saved.referenceMode);
      if (typeof saved?.referenceOpacity === "number") setOverlayOpacity(saved.referenceOpacity);
      if (saved?.designFrames) setDesignFrames(saved.designFrames);
      if (saved?.overlayBlend) setOverlayBlend(saved.overlayBlend);
      if (typeof saved?.designScrollLinked === "boolean") setDesignScrollLinked(saved.designScrollLinked);
      setWorkspaceHydrated(true);
    });
  }, [ready]);

  // Dragging a design changes its frame many times a second, so the workspace
  // is written once that settles, and on the way out if a write is pending.
  const pendingWorkspaceView = useRef<SavedWorkspaceView | null>(null);
  useEffect(() => () => {
    if (pendingWorkspaceView.current) void writeStore<SavedWorkspaceView>("mdvWorkspaceView", pendingWorkspaceView.current);
  }, []);
  useEffect(() => {
    if (!workspaceHydrated) return;
    pendingWorkspaceView.current = {
      stack: stack.filter((id) => slots.some((slot) => slot.id === id)),
      focusedSlotId,
      showDesignReference: compare,
      referenceViewportId: compareSlotId,
      designReferences,
      designNames,
      referenceMode: compareMode,
      referenceOpacity: overlayOpacity,
      designFrames,
      overlayBlend,
      designScrollLinked,
    };
    const timer = setTimeout(() => {
      const view = pendingWorkspaceView.current;
      pendingWorkspaceView.current = null;
      if (view) void writeStore<SavedWorkspaceView>("mdvWorkspaceView", view);
    }, 250);
    return () => clearTimeout(timer);
  }, [compare, compareMode, compareSlotId, designFrames, designNames, designReferences, designScrollLinked, focusedSlotId, overlayBlend, overlayOpacity, slots, stack, workspaceHydrated]);

  useEffect(() => {
    if (!recording) {
      setRecordingSeconds(0);
      return;
    }
    const startedAt = recordingStartedAt.current ?? Date.now();
    recordingStartedAt.current = null;
    const update = () => setRecordingSeconds(Math.floor((Date.now() - startedAt) / 1000));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [recording]);

  const exitViewMode = useCallback(() => {
    setViewMode(false);
    requestAnimationFrame(() => getViewerRoot().querySelector<HTMLButtonElement>("[data-view-only-toggle]")?.focus());
  }, []);

  function enterViewMode() {
    setPopover(null);
    setViewMode(true);
  }

  useLayoutEffect(() => {
    if (!viewMode) return;
    getViewerRoot().querySelector<HTMLElement>("[data-interface-layout]")?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") exitViewMode(); };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "MDV_PREVIEW_ESCAPE") return;
      const owned = Array.from(getViewerRoot().querySelectorAll("iframe")).some(frame => frame.contentWindow === event.source);
      if (owned) exitViewMode();
    };
    const target = getViewerEventTarget();
    target.addEventListener("keydown", onKey);
    window.addEventListener("message", onMessage);
    return () => { target.removeEventListener("keydown", onKey); window.removeEventListener("message", onMessage); };
  }, [exitViewMode, viewMode]);

  // Escape leaves focus or compare mode when no popover is open.
  useEffect(() => {
    if (viewMode || popover !== null || (!focusedSlotId && !compare) || allDevicesUrl !== null || annotationOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (overlayAdjusting) setOverlayAdjusting(false);
      else if (focusedSlotId) setFocusedSlotId(null);
      else setCompare(false);
    };
    const target = getViewerEventTarget();
    target.addEventListener("keydown", onKey);
    return () => target.removeEventListener("keydown", onKey);
  }, [allDevicesUrl, annotationOpen, compare, focusedSlotId, overlayAdjusting, popover, viewMode]);

  useEffect(() => {
    if (slots.some((slot) => slot.id === compareSlotId)) return;
    setCompareSlotId(slots[0]?.id ?? "");
  }, [compareSlotId, slots]);

  useEffect(() => {
    if (focusedSlotId && !slots.some(slot => slot.id === focusedSlotId)) setFocusedSlotId(null);
  }, [focusedSlotId, slots]);

  useEffect(() => {
    if (useCount < 1) return;
    void Promise.all([
      readStore("responsiveTesterFirstRunComplete", false),
      readStore<string | null>(PENDING_RELEASE_VERSION_KEY, null),
      readStore<string | null>(LAST_SEEN_RELEASE_VERSION_KEY, null),
      readStore<string | null>(LAST_SEEN_TOUR_KEY, null),
    ]).then(([firstRunComplete, pendingVersion, lastSeenVersion, lastSeenTour]) => {
      const notice = decideStartupNotice({ useCount, firstRunComplete, pendingVersion, lastSeenVersion, lastSeenTour });
      if (notice.kind === "welcome" || notice.kind === "tour") {
        setTourSince(notice.kind === "tour" ? lastSeenTour : null);
        startTour();
        return;
      }
      if (notice.kind !== "release") return;
      setTourSince(lastSeenTour);
      setReleaseNotes(CURRENT_RELEASE_NOTES);
      setTourAfterRelease(notice.tourAfter);
      void Promise.all([
        writeStore(LAST_SEEN_RELEASE_VERSION_KEY, notice.version),
        writeStore<string | null>(PENDING_RELEASE_VERSION_KEY, null),
      ]);
    });
  }, [useCount]);

  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.runtime?.onMessage) return;
    const listener = (message: unknown) => {
      if (message && typeof message === "object" && (message as Record<string, unknown>).type === "OFFSCREEN_RECORDING_COMPLETE") setRecording(false);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    let active = true;
    void runningTabRecording(sourceTabId).then((startedAt) => {
      if (!active || startedAt === null) return;
      recordingStartedAt.current = startedAt;
      setRecording(true);
    });
    return () => { active = false; };
  }, [sourceTabId]);

  // Shared by the workspace and the All devices popup: capture, then open the
  // annotation editor, or show why the capture failed.
  async function captureForAnnotation(makeImage: () => Promise<string>, meta: NonNullable<typeof annotationMeta>, slotId?: string, fixDevices?: FixPromptDevice[]) {
    if (capturing) return;
    setCapturing(true);
    setCapturingSlotId(slotId);
    setCaptureError(null);
    setPopover(null);
    try {
      setAnnotationImage(await makeImage());
      setAnnotationMeta(meta);
      setAnnotationFixDevices(fixDevices);
      setAnnotationOpen(true);
      reviewPrompt.noteSuccessfulAction();
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : t("noScreenshot"));
      window.setTimeout(() => setCaptureError(null), 4000);
    } finally {
      setCapturing(false);
      setCapturingSlotId(undefined);
    }
  }

  function captureGalleryDevice(target: HTMLElement, device: Device, url: string, slot: PreviewSlot, size: { width: number; height: number }) {
    return captureForAnnotation(
      () => captureDeviceCutout(target, () => captureTabWithOverlay(sourceTabId), t("noScreenshot")),
      { title: `${PRODUCT_SHORT_NAME} · ${device.name}`, url, devices: [`${device.name} (${size.width}x${size.height})`], includeBanner: false },
      undefined,
      // The fix prompt is about the captured device, not the workspace devices.
      [{ id: device.id, name: device.name, width: size.width, height: size.height, orientation: slot.orientation }],
    );
  }

  async function takeScopedScreenshot(slotId?: string) {
    await captureForAnnotation(async () => {
      const card = slotId
        ? Array.from(getViewerRoot().querySelectorAll<HTMLElement>("[data-preview-slot-id]")).find((element) => element.dataset.previewSlotId === slotId)
        : undefined;
      const target = slotId
        ? card?.querySelector<HTMLElement>("[data-device-capture]")
        : getViewerRoot().querySelector<HTMLElement>("[data-capture-board]");
      if (!target) throw new Error(t("noScreenshot"));
      const capture = () => captureTabWithOverlay(sourceTabId);
      // One device is cut out with a transparent background; the workspace
      // screenshot keeps its background so the devices stay in context.
      return slotId
        ? captureDeviceCutout(target, capture, t("noScreenshot"))
        : cropScreenshotToElement(await capturedImage(capture, t("noScreenshot")), target);
    }, captureMetaForSlot(slotId), slotId);
  }

  async function toggleRecording() {
    if (recording) {
      if (await stopTabRecording()) setRecording(false);
      return;
    }
    setPopover(null);
    if (await startTabRecording(sourceTabId)) {
      setRecording(true);
      return;
    }
    setCaptureError(t("recordingStartFailed"));
    window.setTimeout(() => setCaptureError(null), 8000);
  }

  const recordFlowStep = useCallback((step: Omit<FlowStep, "id">, slotId: string) => {
    if (flowSourceRef.current && flowSourceRef.current !== slotId) return;
    if (!flowSourceRef.current) {
      flowSourceRef.current = slotId;
      setFlowSourceSlotId(slotId);
    }
    setRecordedFlow((current) => appendRecordedStep(current, step));
  }, []);

  const receiveFlowResult = useCallback((result: FlowReplayResult) => {
    setFlowResults((current) => ({ ...current, [result.slotId]: result }));
  }, []);

  function toggleFlowRecording() {
    if (flowRecording) {
      setFlowRecording(false);
      void writeStore("mdvRecordedFlow", withoutSecrets(recordedFlow));
      return;
    }
    setFlowReplay(null);
    setFlowResults({});
    setRecordedFlow([]);
    flowSourceRef.current = null;
    setFlowSourceSlotId(null);
    setFlowRecording(true);
    setPopover(null);
  }

  function replayRecordedFlow() {
    if (!recordedFlow.length || flowRecording) return;
    setFlowResults({});
    setFlowReplay({ runId: randomId(), steps: recordedFlow, slotIds: slots.map((slot) => slot.id), startUrl: recordedFlow.find((step) => step.url)?.url });
  }

  function resumePausedFlow() {
    const pausedResults = Object.values(flowResults).filter((result) => result.status === "paused" && result.nextStep !== undefined);
    if (!pausedResults.length) return;
    const pausedSlotIds = new Set(pausedResults.map((result) => result.slotId));
    setFlowResults((current) => Object.fromEntries(Object.entries(current).filter(([slotId]) => !pausedSlotIds.has(slotId))));
    setFlowReplay({
      runId: randomId(),
      steps: recordedFlow,
      startUrl: recordedFlow.find((step) => step.url)?.url,
      slotIds: flowReplay?.slotIds ?? slots.map((slot) => slot.id),
      startIndexes: Object.fromEntries(pausedResults.map((result) => [result.slotId, result.nextStep ?? 0])),
    });
  }

  function clearRecordedFlow() {
    setFlowRecording(false);
    setRecordedFlow([]);
    setFlowReplay(null);
    setFlowResults({});
    void writeStore<FlowStep[]>("mdvRecordedFlow", []);
  }

  function closeViewer() {
    if (getViewerContext()) return getViewerContext()!.close();
    if (window.parent !== window) return void window.parent.postMessage({ type: "CLOSE_SIMULATOR" }, "*");
    if (typeof chrome !== "undefined" && chrome.tabs?.getCurrent && chrome.tabs?.remove) {
      chrome.tabs.getCurrent((tab) => tab?.id ? void chrome.tabs.remove(tab.id) : window.close());
      return;
    }
    window.close();
  }

  // Records the tour as seen when it opens, so it is shown at most once per revision.
  function startTour() {
    setShowFirstRun(true);
    void writeStore(LAST_SEEN_TOUR_KEY, FEATURE_TOUR_REVISION);
  }

  function closeReleaseNotes() {
    setReleaseNotes(null);
    if (!tourAfterRelease) return;
    setTourAfterRelease(false);
    startTour();
  }

  function finishFirstRun() {
    setShowFirstRun(false);
    void writeStore("responsiveTesterFirstRunComplete", true);
  }

  function deleteCustomViewport(deviceId: string) {
    for (const slot of slots) {
      if (slot.deviceId === deviceId) setSlotDevice(slot.id, defaultDeviceIds[0]);
    }
    removeCustomDevice(deviceId);
  }

  function openAllDevices() {
    if (flowRecording) toggleFlowRecording();
    setFlowReplay(null);
    setPopover(null);
    // Workspace, One and All are one choice: All replaces One, so closing it lands on the workspace.
    setFocusedSlotId(null);
    setAllDevicesUrl(getSlotUrl(activeSlotId));
  }

  const reportGalleryState = useCallback((state: { category: string; scrollTop: number }) => reportViewerState({ allDevices: state }), []);
  const closeAllDevices = useCallback(() => {
    setAllDevicesUrl(null);
    reportViewerState({ allDevices: null });
    requestAnimationFrame(() => getViewerRoot().querySelector<HTMLButtonElement>("[data-all-devices-toggle]")?.focus());
  }, []);

  const openGalleryDevice = useCallback((deviceId: string, url: string) => {
    setSlotDevice(activeSlotId, deviceId);
    if (getSlotUrl(activeSlotId) !== url) setSlotUrl(activeSlotId, url);
    closeAllDevices();
  }, [activeSlotId, closeAllDevices, getSlotUrl, setSlotDevice, setSlotUrl]);

  const addGalleryDevice = useCallback((deviceId: string, url: string) => {
    if (slots.length >= maxPreviewSlots) {
      openGalleryDevice(deviceId, url);
      return;
    }
    addSlot(deviceId, undefined, url);
    closeAllDevices();
  }, [addSlot, closeAllDevices, openGalleryDevice, slots.length]);

  function togglePopover(next: Exclude<Popover, null>) {
    setPopover(current => current === next ? null : next);
  }

  function openPicker(target: PickerTarget) {
    setPickerTarget(target);
    setPopover("picker");
  }

  function toggleAddPicker() {
    if (popover === "picker" && pickerTarget.kind !== "replace") setPopover(null);
    else openPicker({ kind: "add" });
  }

  function openFixPrompt(deviceIds?: string[], prefill?: FixPromptPrefill, fromSlotId: string | null = null) {
    fixAnchorRef.current = fromSlotId ? getViewerRoot().querySelector<HTMLElement>(`[data-preview-slot-id="${CSS.escape(fromSlotId)}"] [data-device-menu-toggle]`) : null;
    setFixSlotId(fromSlotId);
    setFixDeviceIds(deviceIds);
    setFixPrefill(prefill);
    setPopover("fix");
  }

  const closePopover = useCallback(() => setPopover(null), []);

  // Return focus to the control that opened the picker.
  const closePicker = useCallback(() => {
    setPopover(null);
    requestAnimationFrame(() => {
      const trigger = pickerTarget.kind === "replace"
        ? getViewerRoot().querySelector<HTMLButtonElement>(`[data-preview-slot-id="${CSS.escape(pickerTarget.slotId)}"] [data-testid="device-switcher-button"]`)
        : addRef.current;
      trigger?.focus({ preventScroll: true });
    });
  }, [pickerTarget]);

  function slotSize(slotId: string) {
    const slot = slots.find((item) => item.id === slotId);
    if (!slot) return { width: 0, height: 0 };
    const device = findDevice(slot.deviceId);
    return supportsOrientation(device) ? toLandscapeAwareSize(device.cssViewport, slot.orientation) : device.cssViewport;
  }

  const captureMeta = () => ({
    title: `${PRODUCT_SHORT_NAME} QA capture`,
    url: slots[0] ? getSlotUrl(slots[0].id) : "",
    devices: slots.map((slot) => {
      const device = findDevice(slot.deviceId);
      return `${device.name} (${device.cssViewport.width}x${device.cssViewport.height})`;
    }),
  });

  function captureMetaForSlot(slotId?: string) {
    if (!slotId) return captureMeta();
    const slot = slots.find((item) => item.id === slotId);
    if (!slot) return captureMeta();
    const device = findDevice(slot.deviceId);
    const { width, height } = slotSize(slotId);
    return { title: `${PRODUCT_SHORT_NAME} · ${device.name}`, url: getSlotUrl(slot.id), devices: [`${device.name} (${width}x${height})`], includeBanner: false };
  }

  const reviewDevices: FixPromptDevice[] = slots.map((slot) => {
    const device = findDevice(slot.deviceId);
    const size = slotSize(slot.id);
    return { id: slot.id, name: device.name, width: size.width, height: size.height, orientation: slot.orientation };
  });

  const flowStatus = useMemo<FlowStatus | undefined>(() => {
    if (!flowReplay) return undefined;
    const { count, shown, passed: allPassed } = replayResults(flowReplay, flowResults, slots.map((slot) => slot.id));
    const failed = shown.find((result) => result.status === "failed");
    const passed = shown.filter((result) => result.status === "passed").length;
    if (count === 0) return undefined;
    if (failed) return { tone: "error", text: t("flowFailed", { passed, count, step: (failed.failedStep ?? 0) + 1 }) };
    if (shown.some((result) => result.status === "paused")) return { tone: "warning", text: t("flowVerificationPaused") };
    if (allPassed) return { tone: "success", text: t("flowViewportsPassed", { count }) };
    return { tone: "neutral", text: t("flowRunning", { count }) };
  }, [flowReplay, flowResults, slots, t]);

  const iosPhoneSlots = slots.filter((slot) => {
    const device = findDevice(slot.deviceId);
    return device.type === "phone" && getFrameProfile(device).platform === "ios";
  });
  const browserBar: BrowserBarPosition = iosPhoneSlots[0]?.browserPreferences?.layout === "top" ? "top" : "bottom";
  function changeBrowserBar(position: BrowserBarPosition) {
    for (const slot of iosPhoneSlots) setSlotBrowserPreferences(slot.id, { layout: position });
  }

  const focusIndex = focusedSlotId ? slots.findIndex((slot) => slot.id === focusedSlotId) : -1;
  const focusMode = !compare && focusIndex >= 0;
  const viewOneMode = viewMode && viewSingle;
  const activeIndex = Math.max(0, slots.findIndex((slot) => slot.id === activeSlotId));
  const comparing = compare && !viewMode;
  const singleSlotId = comparing ? compareSlotId : viewOneMode ? slots[activeIndex]?.id : null;
  const canvas = !comparing;

  function stepActive(direction: 1 | -1) {
    if (!slots.length) return;
    setActiveSlot(slots[(activeIndex + direction + slots.length) % slots.length].id);
  }

  const compareSlot = slots.find((slot) => slot.id === compareSlotId);
  const compareDevice = compareSlot ? findDevice(compareSlot.deviceId) : undefined;
  const compareSize = slotSize(compareSlotId);
  const compareImage = designReferences[compareSlotId];
  // The design starts at the screen width from the top; adjustments are kept
  // per device and screen size, so turning the device starts from the fit again.
  const compareImageSize = useImageSize(compareImage);
  const compareFrameKey = designFrameKey(compareSlotId, compareSize);
  const compareFrame = compareImage && compareImageSize ? designFrames[compareFrameKey] ?? fitDesign(compareImageSize, compareSize, "width") : undefined;
  const setCompareFrame = useCallback((frame: DesignFrame) => setDesignFrames((current) => ({ ...current, [compareFrameKey]: frame })), [compareFrameKey]);
  const resetCompareFrame = () => setDesignFrames((current) => { const next = { ...current }; delete next[compareFrameKey]; return next; });
  const overlayShown = compare && !viewMode && compareMode === "overlay" && compareFrame !== undefined;
  // Adjusting starts whenever a design is overlaid (opening Overlay, adding a
  // design, or switching device) and ends when the overlay goes; Done or
  // Escape turns it off in between so the page underneath can be used.
  useEffect(() => { setOverlayAdjusting(overlayShown); }, [overlayShown, compareSlotId]);

  function setDesign(slotId: string, image?: string, name?: string) {
    setDesignReferences((current) => {
      const next = { ...current };
      if (image) next[slotId] = image; else delete next[slotId];
      return next;
    });
    setDesignNames((current) => {
      const next = { ...current };
      if (name) next[slotId] = name; else delete next[slotId];
      return next;
    });
  }

  const onComparePageScroll = useCallback((scrollTop: number) => setDesignScrollTop(scrollTop), []);

  // Cards are memoized, so every prop they share stays stable while the
  // workspace re-renders for column resizing, popovers or another card's scale.
  const workspaceDisplay = useMemo(() => allDevicesUrl !== null ? { ...display, scrollSync: false, navigationSync: false } : display, [allDevicesUrl, display]);
  const captureSlot = useStableCallback((slotId: string) => void takeScopedScreenshot(slotId));
  // Changing a device opens the picker beside that device's own name button.
  const replaceAnchorRef = useRef<HTMLElement | null>(null);
  const changeSlotDevice = useStableCallback((slotId: string) => {
    replaceAnchorRef.current = getViewerRoot().querySelector<HTMLElement>(`[data-preview-slot-id="${CSS.escape(slotId)}"] [data-testid="device-switcher-button"]`);
    openPicker({ kind: "replace", slotId });
  });
  const switchSlotDevice = useCallback((slotId: string, deviceId: string) => setSlotDevice(slotId, deviceId), [setSlotDevice]);
  const neighbours = useMemo(() => new Map(slots.map(slot => [slot.id, adjacentPickerDevices(devices, slot.deviceId)])), [devices, slots]);
  const toggleEnlarged = useStableCallback((slotId: string) => {
    setActiveSlot(slotId);
    setFocusedSlotId(focusedSlotId === slotId && !compare ? null : slotId);
    if (compare) setCompare(false);
  });
  const togglePeek = useCallback(() => setPeekEnd((value) => !value), []);
  const fixPromptForSlot = useStableCallback((slotId: string) => openFixPrompt([slotId], undefined, slotId));
  // Stable for the layout check, whose marks are re-sent only when its inputs change.
  const slotSizeStable = useCallback((slotId: string) => slotSize(slotId), [slots, findDevice]);
  // A design belongs to its device slot: when the slot goes, its picture, name
  // and frames go too, so the saved workspace never keeps pictures nobody can
  // reach. Frames saved per slot alone (before screen sizes were part of the
  // key) move to the slot's current screen.
  useEffect(() => {
    if (!ready || !workspaceHydrated) return;
    const live = new Set(slots.map((slot) => slot.id));
    const prune = <T,>(current: Record<string, T>, keep: (key: string) => boolean) => {
      const next = Object.fromEntries(Object.entries(current).filter(([key]) => keep(key)));
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    };
    setDesignReferences((current) => prune(current, (key) => live.has(key)));
    setDesignNames((current) => prune(current, (key) => live.has(key)));
    setDesignFrames((current) => {
      const legacy = Object.keys(current).filter((key) => !key.includes(":") && live.has(key));
      const moved = legacy.length ? { ...current } : current;
      for (const slotId of legacy) {
        const key = designFrameKey(slotId, slotSizeStable(slotId));
        moved[key] ??= moved[slotId];
        delete moved[slotId];
      }
      return prune(moved, (key) => live.has(key.slice(0, key.indexOf(":"))));
    });
  }, [ready, slots, slotSizeStable, workspaceHydrated]);
  const layoutCheck = useLayoutCheck({ slots, findDevice, slotSize: slotSizeStable });
  // Device headers and languages are set by the extension for the viewer inside a website tab.
  const inViewer = Boolean(getViewerContext());
  async function openSelectedFloating(deviceId: string) {
    const slot = slots[activeIndex];
    closePopover();
    try {
      if (openFloating) {
        await openFloating(deviceId);
        return;
      }
      const reply = await chrome.runtime.sendMessage({ type: "MDV_OPEN_FLOATING", deviceId, sourceTabId, url: getSlotUrl(slot.id) }).catch(() => undefined);
      if (!reply?.ok) throw new Error(reply?.error || t("floatingPreviewOpenError"));
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : t("floatingPreviewOpenError"));
      window.setTimeout(() => setCaptureError(null), 4000);
    }
  }
  // The floating picker's choice: over this page, or in a window above every
  // app. The window has to open in the click itself; the floating view that
  // replaces the workspace then shows the device in it.
  const popOut = usePopOut();
  const [autoReload, setAutoReload] = useAutoReloadSetting();
  useAutoReload({
    enabled: autoReload, paused: capturing || recording || flowRecording || flowStatus?.tone === "neutral" || flowStatus?.tone === "warning", awake: popOut.slotId !== null,
    pages: () => [...slots.map(slot => getSlotUrl(slot.id)), ...(allDevicesUrl ? [allDevicesUrl] : [])],
    // The workspace's devices stay loaded behind All devices, so both are brought up to date.
    onChange: () => { reloadAllSlots(); if (galleryOpen) galleryBar?.onReload(); },
  });
  const floatingPlacement = useFloatingPlacement();
  const openFloatingDevice = useStableCallback((deviceId: string) => {
    if (floatingPlacement?.value === "top") popOut.openDevice(deviceId);
    void openSelectedFloating(deviceId);
  });
  // The same two places from a device's own bar, for the device it belongs to.
  const canFloat = Boolean(openFloating || (typeof chrome !== "undefined" && chrome.runtime?.id));
  const floatSlot = useStableCallback((slotId: string) => {
    const slot = slots.find(candidate => candidate.id === slotId);
    if (slot) void openSelectedFloating(slot.deviceId);
  });
  const popOutSlot = useStableCallback((slotId: string) => {
    const slot = slots.find(candidate => candidate.id === slotId);
    if (!slot) return;
    popOut.openDevice(slot.deviceId);
    void openSelectedFloating(slot.deviceId);
  });
  const deviceNameOf = useCallback((slot: PreviewSlot) => findDevice(slot.deviceId).name, [findDevice]);
  const problems = useProblems({ slots, deviceName: deviceNameOf });
  // One docked panel at a time.
  const showErrors = useStableCallback(() => { layoutCheck.close(); problems.show(); });
  const showLayoutCheck = useStableCallback(() => { problems.close(); layoutCheck.run(); });
  const closeProblems = useStableCallback(() => { problems.close(); layoutCheck.close(); });
  const problemsShown = problems.open && !viewMode && !compare;
  const tracking = useTracking();
  const [identitiesOpen, setIdentitiesOpen] = useState(false);
  const openIdentities = useCallback(() => setIdentitiesOpen(true), []);
  const layoutCheckSlot = useStableCallback((slotId: string) => layoutCheck.run([slotId]));
  const showLayoutProblems = useStableCallback((slotId: string) => {
    const group = layoutCheck.view.groups.find((item) => item.devices.some((device) => device.slotId === slotId));
    layoutCheck.select(group?.key ?? null);
  });
  const layoutPanelShown = FEATURES.layoutCheck && layoutCheck.view.open && !viewMode && !compare;
  // N and P step through the listed problems while the panel is open and nothing else has the keyboard.
  useEffect(() => {
    if (!layoutPanelShown || popover !== null || annotationOpen || allDevicesUrl !== null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.key === "n" || event.key === "N") { event.preventDefault(); layoutCheck.step(1); }
      else if (event.key === "p" || event.key === "P") { event.preventDefault(); layoutCheck.step(-1); }
    };
    const target = getViewerEventTarget();
    target.addEventListener("keydown", onKey);
    return () => target.removeEventListener("keydown", onKey);
  }, [allDevicesUrl, annotationOpen, layoutCheck.step, layoutPanelShown, popover]);
  const updateScale = useCallback((scale: number, slotId: string) => setScales((current) => current[slotId] === scale ? current : { ...current, [slotId]: scale }), []);
  const layoutProblems = FEATURES.layoutCheck ? layoutCheck.view.totals.problems : 0;
  const problemsOpen = problemsShown || layoutPanelShown;
  function toggleProblems() {
    setPopover(null);
    if (problemsOpen) closeProblems();
    else {
      setCompare(false);
      if (problems.total > 0 || !FEATURES.layoutCheck) showErrors(); else showLayoutCheck();
    }
  }
  const problemKinds = (shown: ProblemsSwitchProps["shown"]): ProblemsSwitchProps => ({
    shown, errors: problems.total, layout: layoutProblems, onErrors: showErrors, onLayout: showLayoutCheck, onFixPrompt: () => openFixPrompt(),
  });
  function toggleCompare() {
    setPopover(null);
    if (!compare) setCompareSlotId(focusedSlotId ?? activeSlotId);
    setFocusedSlotId(null);
    setCompare(!compare);
  }

  const area = useMemo<LayoutArea>(() => ({
    ...size,
    start: viewMode ? 4 : narrowLayout ? 2 : RAIL_WIDTH,
    top: narrowLayout && !viewMode ? BAR_HEIGHT : 10,
  }), [narrowLayout, size, viewMode]);
  const layoutDevices = useMemo(() => slots.map((slot): LayoutDevice => {
    const device = findDevice(slot.deviceId);
    const viewport = slotSizeStable(slot.id);
    const framed = slot.showFrame && !freeView;
    const frame = estimateDeviceFrameSize({ device, showFrame: framed, showStatusBar: true, showUrlBar: true, viewportSize: viewport });
    return { ...frame, inset: deviceSides(device, frame, viewport, slot.orientation, framed).inset, phone: device.type === "phone" };
  }), [findDevice, freeView, slotSizeStable, slots]);
  const compareIndex = slots.findIndex((slot) => slot.id === compareSlotId);
  const compareLayout = useMemo(() => comparing && layoutDevices[compareIndex] ? layoutCompare(layoutDevices[compareIndex], area, compareMode === "side-by-side") : null,
    [area, compareIndex, compareMode, comparing, layoutDevices]);
  const panelOpen = !galleryOpen && !comparing && !viewMode && (popover !== null || problemsOpen);
  const panelSlotId = popover === "picker" && pickerTarget.kind === "replace" ? pickerTarget.slotId : popover === "fix" ? fixSlotId : null;
  const panelSide = useMemo((): PanelSide => {
    if (panelSlotId === null) return narrowLayout && popover !== "picker" ? "end" : "start";
    const rect = layoutWorkspace(layoutDevices, area, { lead: focusMode ? focusIndex : -1 }).devices[slots.findIndex((slot) => slot.id === panelSlotId)];
    return rect && rect.x + rect.width / 2 > (area.start + area.width) / 2 ? "end" : "start";
  }, [area, focusIndex, focusMode, layoutDevices, narrowLayout, panelSlotId, popover, slots]);
  const layout = useMemo((): { devices: DeviceRect[]; panel: DeviceRect | null } => {
    if (viewOneMode) return { devices: layoutDevices.map((device, index) => index === activeIndex ? enlargeDevice([device], 0, area)[0] : { x: 0, y: 0, width: 80, height: 80, hidden: true }), panel: null };
    return layoutWorkspace(layoutDevices, area, { lead: focusMode ? focusIndex : -1, panel: panelOpen ? panelSide : undefined });
  }, [activeIndex, area, focusIndex, focusMode, layoutDevices, panelOpen, panelSide, viewOneMode]);
  const rtl = SUPPORTED_LOCALES.some((option) => option.code === locale && option.dir === "rtl");
  const panelSlot = useMemo((): PanelSlot | null => {
    const box = layout.panel ?? panelBox(galleryOpen && !narrowLayout ? { ...area, start: GALLERY_RAIL } : area, panelSide);
    return { top: box.y, left: rtl ? size.width - box.x - box.width : box.x, width: box.width, height: box.height };
  }, [area, galleryOpen, layout, narrowLayout, panelSide, rtl, size]);
  const layoutMarks = useMemo(() => new Map(slots.map((slot, index) => [slot.id, { tape: `var(--mdv-tape-${index % 4})`, width: slotSizeStable(slot.id).width }])), [slotSizeStable, slots]);
  const problemsBySlot = new Map(problems.devices.map((device) => [device.slotId, device.count]));
  function placeOf(index: number): DevicePlace {
    const slot = slots[index];
    if (compareLayout && index === compareIndex) return { rect: compareLayout.page, area, tape: index, label: t("livePage") };
    const rect = layout.devices[index];
    const peeking = rect.overflows && peekEnd;
    const status = FEATURES.layoutCheck ? layoutCheck.statusBySlot.get(slot.id) : undefined;
    return {
      rect: peeking ? { ...rect, y: size.height - 10 - rect.height } : rect,
      area, tape: index, enlarged: focusMode && index === focusIndex, stacked: rect.stacked,
      peek: rect.overflows ? (peeking ? "end" : "top") : undefined,
      problems: (problemsBySlot.get(slot.id) ?? 0) + (status?.status === "done" ? status.count : 0),
    };
  }

  const runShortcut = useStableCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat) return;
    if (galleryOpen || annotationOpen || showHelp || showPermissions || showFirstRun || releaseNotes || identitiesOpen) return;
    const target = event.target as HTMLElement | null;
    if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable || target.closest?.('[role="dialog"], [role="listbox"]'))) return;
    const keys: Record<string, () => void> = {
      a: () => toggleAddPicker(),
      R: reloadAllSlots,
      r: () => { if (activeSlotId) rotateSlot(activeSlotId); },
      s: () => updateDisplay((current) => { const on = !(current.scrollSync || current.navigationSync); return { ...current, scrollSync: on, navigationSync: on }; }),
      c: () => { if (!capturing) togglePopover("capture"); },
      d: toggleCompare,
      f: enterViewMode,
      ",": () => togglePopover("settings"),
      escape: closeViewer,
    };
    if (event.key === "Escape" && (popover !== null || compare || focusedSlotId || problemsOpen || getViewerRoot().querySelector('[aria-expanded="true"], [role="dialog"]'))) return;
    const run = keys[event.key.length === 1 && event.shiftKey ? event.key.toUpperCase() : event.key.toLowerCase()];
    if (!run || viewMode) return;
    event.preventDefault();
    run();
  });
  useEffect(() => {
    const target = getViewerEventTarget();
    target.addEventListener("keydown", runShortcut);
    return () => target.removeEventListener("keydown", runShortcut);
  }, [runShortcut]);
  useEffect(() => {
    const root = rootRef.current;
    if (root && !(root.getRootNode() as Document | ShadowRoot).activeElement?.closest("[data-interface-layout], [role='dialog']")) root.focus({ preventScroll: true });
  }, []);

  return (
    <PanelSlotContext.Provider value={panelSlot}>
    <div
      ref={rootRef}
      data-interface-layout="focus"
      data-view-only={viewMode || undefined}
      data-solid-controls={display.solidControls || undefined}
      tabIndex={-1}
      className={cx("mdv-stage relative h-screen overflow-hidden font-sans text-ink outline-none", dark && "dark")}
    >
        {!viewMode && !galleryOpen && (
          <WorkspaceRail
            narrow={narrowLayout}
            width={size.width}
            height={size.height}
            devices={slots.map((slot) => { const device = findDevice(slot.deviceId); return { slotId: slot.id, name: shortName(device.name), width: slotSizeStable(slot.id).width, kind: glyphKindFor(device) }; })}
            leadSlotId={compare ? compareSlotId : focusedSlotId}
            onDevice={(slotId) => {
              if (!compare) return toggleEnlarged(slotId);
              setCompareSlotId(slotId);
              setActiveSlot(slotId);
              setDesignScrollTop(0);
            }}
            catalogCount={devices.length}
            scrollSync={display.scrollSync}
            navigationSync={display.navigationSync}
            compare={compare}
            capturing={capturing}
            recordingActive={recording || flowRecording}
            tracking={tracking}
            problemsCount={problems.total + layoutProblems}
            problemsOpen={problemsOpen}
            checking={layoutCheck.view.checking}
            addOpen={popover === "picker" && pickerTarget.kind !== "replace"}
            captureOpen={popover === "capture"}
            settingsOpen={popover === "settings"}
            menuOpen={popover !== null}
            addRef={addRef}
            captureRef={captureRef}
            problemsRef={fixRef}
            settingsRef={settingsRef}
            onAdd={toggleAddPicker}
            onReloadAll={reloadAllSlots}
            onScrollSyncChange={(enabled) => updateDisplay((current) => ({ ...current, scrollSync: enabled }))}
            onNavigationSyncChange={(enabled) => updateDisplay((current) => ({ ...current, navigationSync: enabled }))}
            onCapture={() => togglePopover("capture")}
            onCompare={toggleCompare}
            onProblems={toggleProblems}
            onAllDevices={openAllDevices}
            onHide={enterViewMode}
            onSettings={() => togglePopover("settings")}
            onClose={closeViewer}
            onInnerMenuOpen={closePopover}
          />
        )}

        <main className={cx("absolute inset-0", galleryOpen && "invisible")} inert={galleryOpen} aria-hidden={galleryOpen || undefined}>
          <div ref={boardRef} data-capture-board className="absolute inset-0 isolate overflow-hidden">
            {ready && slots.map((slot, index) => {
              const isCompared = comparing && slot.id === compareSlotId;
              const shown = comparing ? isCompared : !layout.devices[index].hidden;
              const layer = stack.indexOf(slot.id) + 1;
              const place = placeOf(index);
              return (
                <div
                  key={slot.id}
                  data-canvas-layer={canvas ? layer : undefined}
                  onPointerDownCapture={canvas ? () => bringToFront(slot.id) : undefined}
                  // A click inside a preview's page never reaches this document, but its frame takes focus.
                  onFocusCapture={canvas ? () => bringToFront(slot.id) : undefined}
                  className={cx("mdv-place absolute flex flex-col", canvas && "pointer-events-none", !shown && "hidden")}
                  style={{ insetInlineStart: place.rect.x, top: place.rect.y, width: place.rect.width, height: place.rect.height }}
                >
                  <PreviewCard
                    slot={slot}
                    device={findDevice(slot.deviceId)}
                    display={workspaceDisplay}
                    place={place}
                    onPeek={togglePeek}
                    align="bottom"
                    sessionControls
                    onFloat={canFloat ? floatSlot : undefined}
                    onPopOut={canFloat && popOut.supported ? popOutSlot : undefined}
                    visualsActive={allDevicesUrl === null}
                    removable={slots.length > 1}
                    onCapture={captureSlot}
                    capturePending={capturing && capturingSlotId === slot.id}
                    focused={singleSlotId !== null}
                    first={index === 0}
                    last={index === slots.length - 1}
                    revealToolbar={showFirstRun && index === 0}
                    toolsHidden={viewMode}
                    flowRecording={flowRecording && (flowSourceSlotId === null || flowSourceSlotId === slot.id)}
                    flowReplay={flowReplay}
                    onFlowStep={recordFlowStep}
                    onFlowResult={receiveFlowResult}
                    onChangeDevice={changeSlotDevice}
                    previousDevice={neighbours.get(slot.id)?.previous}
                    nextDevice={neighbours.get(slot.id)?.next}
                    onSwitchDevice={switchSlotDevice}
                    positionKey={singleSlotId === null && !focusMode ? "all" : "one"}
                    canvas={canvas}
                    layer={canvas ? layer : undefined}
                    toolbarHovered={toolbarSlotId === slot.id}
                    onToolbarHover={hoverToolbar}
                    onExpand={viewMode ? undefined : toggleEnlarged}
                    onFixPrompt={fixPromptForSlot}
                    layoutStatus={FEATURES.layoutCheck ? layoutCheck.statusBySlot.get(slot.id) : undefined}
                    onLayoutCheck={FEATURES.layoutCheck ? layoutCheckSlot : undefined}
                    onLayoutProblems={FEATURES.layoutCheck ? showLayoutProblems : undefined}
                    onPageReady={FEATURES.layoutCheck ? layoutCheck.onPageReady : undefined}
                    onCompareIdentities={inViewer ? openIdentities : undefined}
                    tracking={tracking}
                    onScaleChange={updateScale}
                    onPageScroll={isCompared && compareMode === "side-by-side" && designScrollLinked ? onComparePageScroll : undefined}
                    designOverlay={isCompared && overlayShown && compareImage ? {
                      image: compareImage,
                      opacity: overlayOpacity,
                      adjusting: overlayAdjusting,
                      blend: overlayBlend,
                      frame: compareFrame,
                      onFrameChange: setCompareFrame,
                    } : undefined}
                  />
                </div>
              );
            })}
            {compareLayout?.design && compareDevice && compareSlot && (
              <DesignPane
                image={compareImage}
                device={compareDevice}
                viewport={compareSize}
                orientation={compareSlot.orientation}
                framed={compareSlot.showFrame && !freeView}
                dark={dark}
                rect={compareLayout.design}
                scrollTop={designScrollLinked ? designScrollTop : undefined}
                onImage={(image, name) => setDesign(compareSlotId, image, name)}
                onAdd={() => overlayFileInput.current?.click()}
              />
            )}
          </div>
          {problemsShown && (
            <ProblemsPanel
              view={problems}
              kinds={problemKinds("errors")}
              onClose={problems.close}
              onFix={(group) => { const { deviceIds, prefill } = problems.fixPromptFor([group]); openFixPrompt(deviceIds, prefill); }}
              onFixAll={() => { const { deviceIds, prefill } = problems.fixPromptFor(problems.groups); openFixPrompt(deviceIds, prefill); }}
            />
          )}
          {layoutPanelShown && (
            <LayoutCheckPanel
              view={layoutCheck.view}
              kinds={problemKinds("layout")}
              marks={layoutMarks}
              onClose={layoutCheck.close}
              onCheckAgain={() => layoutCheck.run()}
              onSelect={layoutCheck.select}
              onFixPrompt={(group) => { const { deviceIds, prefill } = layoutCheck.fixPromptFor(group); openFixPrompt(deviceIds, prefill); }}
              onFixAll={() => { const { deviceIds, prefill } = layoutCheck.fixPromptForAll(); openFixPrompt(deviceIds, prefill); }}
              onAfterReloadChange={layoutCheck.setAfterReload}
            />
          )}

          {compareLayout && (
            <>
              <ComparePanel
                rect={compareLayout.panel}
                bottom={compareLayout.beside ? 10 : undefined}
                mode={compareMode}
                opacity={overlayOpacity}
                blend={overlayBlend}
                adjusting={overlayAdjusting}
                scrollLinked={designScrollLinked}
                image={compareImage}
                fileName={designNames[compareSlotId]}
                onModeChange={setCompareMode}
                onOpacityChange={setOverlayOpacity}
                onBlendChange={setOverlayBlend}
                onAdjustingChange={setOverlayAdjusting}
                onScrollLinkedChange={setDesignScrollLinked}
                onAddDesign={() => overlayFileInput.current?.click()}
                onMarkUp={(image) => {
                  setAnnotationImage(image);
                  setAnnotationMeta(captureMetaForSlot(compareSlotId));
                  setAnnotationFixDevices(undefined);
                  setAnnotationOpen(true);
                  reviewPrompt.noteSuccessfulAction();
                }}
                onRemove={() => setDesign(compareSlotId)}
                onClose={() => setCompare(false)}
              >
                {overlayShown && overlayAdjusting && compareFrame && compareImageSize && (
                  <DesignAdjustPanel
                    frame={compareFrame}
                    screen={compareSize}
                    canReset={designFrames[compareFrameKey] !== undefined}
                    onFrameChange={setCompareFrame}
                    onFit={(fit) => setCompareFrame(fitDesign(compareImageSize, compareSize, fit))}
                    onReset={resetCompareFrame}
                    onClose={() => setOverlayAdjusting(false)}
                  />
                )}
              </ComparePanel>
              <input ref={overlayFileInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" tabIndex={-1}
                onChange={(event) => { readDesignFile(event.target.files?.[0], (image, name) => setDesign(compareSlotId, image, name)); event.target.value = ""; }} />
            </>
          )}

          {viewMode && (
            <ViewModeBar
              single={viewSingle}
              position={`${activeIndex + 1} / ${slots.length}`}
              canStep={slots.length > 1}
              onShowAll={() => setViewSingle(false)}
              onShowOne={() => setViewSingle(true)}
              onPrevious={() => stepActive(-1)}
              onNext={() => stepActive(1)}
              onExit={exitViewMode}
              zoomLabel={`${Math.round((scales[slots[activeIndex]?.id ?? ""] ?? 0) * 100)}%`}
              onZoomOut={() => zoomSlot(slots[activeIndex].id, "out")}
              onZoomIn={() => zoomSlot(slots[activeIndex].id, "in")}
              onZoomReset={() => setSlotZoomMode(slots[activeIndex].id, "fit")}
            />
          )}
        </main>
        {galleryOpen && (
          <AllDevicesView
            key={allDevicesUrl}
            url={allDevicesUrl}
            onClose={closeAllDevices}
            onOpenDevice={openGalleryDevice}
            onAddDevice={addGalleryDevice}
            onCaptureDevice={captureGalleryDevice}
            restore={galleryRestore}
            onStateChange={reportGalleryState}
            onBarChange={setGalleryBar}
            menuOpen={popover !== null}
            narrow={narrowLayout}
            size={size}
            sync={{ scroll: display.scrollSync, navigation: display.navigationSync }}
            onSyncChange={(sync) => updateDisplay((current) => ({ ...current, scrollSync: sync.scroll, navigationSync: sync.navigation }))}
            settingsRef={settingsRef}
            onSettings={() => togglePopover("settings")}
            onCloseViewer={closeViewer}
          />
        )}

      <DevicePicker
        open={popover === "picker"}
        anchorRef={pickerTarget.kind === "replace" && replaceAnchorRef.current ? replaceAnchorRef : addRef}
        target={pickerTarget}
        placement={pickerTarget.kind === "floating" ? floatingPlacement : undefined}
        onOpenFloating={slots.length && canFloat ? () => openPicker({ kind: "floating", onSelect: openFloatingDevice }) : undefined}
        slots={slots}
        maxSlots={maxPreviewSlots}
        sets={deviceSets}
        onClose={closePicker}
        onAdd={(deviceId) => addSlot(deviceId)}
        onRemove={removeSlot}
        onReplace={(slotId, deviceId) => setSlotDevice(slotId, deviceId)}
        onApplySet={(deviceIds) => { applyDevicePreset(deviceIds); setFocusedSlotId(null); closePopover(); }}
        onDeleteCustom={deleteCustomViewport}
      />
      <SettingsPopover
        open={popover === "settings"}
        anchorRef={settingsRef}
        theme={display.theme ?? "system"}
        browserBar={browserBar}
        freeView={freeView}
        autoReload={autoReload}
        onAutoReloadChange={setAutoReload}
        solidControls={display.solidControls ?? false}
        onSolidControlsChange={(solidControls) => updateDisplay((current) => ({ ...current, solidControls }))}
        onClose={closePopover}
        onThemeChange={(theme) => updateDisplay((current) => ({ ...current, theme, darkMode: theme === "system" ? window.matchMedia("(prefers-color-scheme: dark)").matches : theme === "dark" }))}
        onBrowserBarChange={changeBrowserBar}
        onFreeViewChange={(free) => updateDisplay((current) => ({ ...current, previewStyle: free ? "free" : "device" }))}
        onHelp={() => setShowHelp(true)}
        onTour={() => { if (galleryOpen) closeAllDevices(); setTourSince(null); setShowFirstRun(true); }}
        onWhatsNew={CURRENT_RELEASE_NOTES ? () => setReleaseNotes(CURRENT_RELEASE_NOTES) : undefined}
        onPermissions={() => setShowPermissions(true)}
      />
      {identitiesOpen && (
        <IdentityDialog
          onClose={() => setIdentitiesOpen(false)}
          columns={slots.map((slot) => {
            const device = findDevice(slot.deviceId);
            const size = slotSize(slot.id);
            return { slotId: slot.id, name: shortName(device.name), size: `${size.width}×${size.height}`,
              identity: slotIdentity(device, chromeMajor(navigator.userAgent), { language: slot.language, sendDensity: slot.sendDensity, width: size.width }) };
          })}
        />
      )}
      <CaptureMenu
        open={popover === "capture"}
        anchorRef={captureRef}
        onClose={closePopover}
        deviceName={shortName(findDevice((slots.find(slot => slot.id === activeSlotId) ?? slots[0]).deviceId).name)}
        onDevice={() => void takeScopedScreenshot(activeSlotId)}
        onWorkspace={() => void takeScopedScreenshot()}
        tracking={tracking}
        onTracking={setTracking}
      >
        <RecordControls
          tabRecording={recording}
          tabRecordingTime={formatDuration(recordingSeconds)}
          canRecordTab={Boolean(sourceTabId)}
          onToggleTabRecording={() => void toggleRecording()}
          flowRecording={flowRecording}
          flowStepCount={recordedFlow.length}
          onToggleFlowRecording={toggleFlowRecording}
          onReplayFlow={replayRecordedFlow}
          onClearFlow={clearRecordedFlow}
          flowStatus={flowStatus}
          canResumeFlow={Object.values(flowResults).some((result) => result.status === "paused")}
          onResumeFlow={resumePausedFlow}
        />
      </CaptureMenu>
      <FixPromptPopover
        open={popover === "fix"}
        anchorRef={fixSlotId && fixAnchorRef.current ? fixAnchorRef : fixRef}
        onClose={closePopover}
        pageUrl={getSlotUrl(activeSlotId) || slots[0]?.url || ""}
        devices={reviewDevices}
        initialDeviceIds={fixDeviceIds}
        initialIssue={fixPrefill}
      />

      {annotationOpen && (
        <AnnotationOverlay
          imageUrl={annotationImage}
          meta={annotationMeta ?? captureMeta()}
          fixPrompt={{ pageUrl: annotationMeta?.url ?? captureMeta().url, devices: annotationFixDevices ?? reviewDevices }}
          onClose={() => {
            setAnnotationOpen(false);
            setAnnotationMeta(undefined);
          }}
        />
      )}
      <RecordingBar
        tabRecording={recording}
        tabRecordingTime={formatDuration(recordingSeconds)}
        onStopTab={() => void toggleRecording()}
        flowRecording={flowRecording}
        flowDevice={flowSourceSlotId ? shortName(findDevice(slots.find((slot) => slot.id === flowSourceSlotId)?.deviceId ?? "").name) : null}
        flowStepCount={recordedFlow.length}
        onStopFlow={toggleFlowRecording}
      />
      {captureError && (
        <div role="alert" className="fixed bottom-3 left-1/2 z-[100] -translate-x-1/2 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-float">
          {captureError}
        </div>
      )}
      {showPermissions && <PermissionsInfoModal onClose={() => setShowPermissions(false)} />}
      {showHelp && <HelpModal review={reviewPrompt} onClose={() => setShowHelp(false)} />}
      {showFirstRun && <FirstRunGuide onClose={finishFirstRun} seenTour={tourSince}
        floating={canFloat} pictureInPicture={canFloat && popOut.supported} />}
      {releaseNotes && <ReleaseNotesModal release={releaseNotes} onClose={closeReleaseNotes} />}
      {reviewPrompt.featureVisible && <FeatureRequestModal onClose={reviewPrompt.closeFeature} />}
      {(reviewPrompt.visible || reviewPromptPreview) && (
        <ReviewPromptModal
          storageError={reviewPrompt.error}
          onReview={reviewPrompt.openReview}
          onNotNow={reviewPrompt.postpone}
          onNever={reviewPrompt.optOut}
        />
      )}
    </div>
    </PanelSlotContext.Provider>
  );
}

async function capturedImage(capture: () => Promise<TabCaptureResult>, fallbackError: string): Promise<HTMLImageElement> {
  let result = await capture();
  // Chrome allows two tab captures per second; a cutout needs two in a row.
  if (result.error?.includes("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND")) {
    await new Promise(resolve => window.setTimeout(resolve, 600));
    result = await capture();
  }
  if (!result.dataUrl) throw new Error(result.error ?? fallbackError);
  const image = new Image();
  image.src = result.dataUrl;
  await image.decode();
  return image;
}

// The element's bounds in screenshot pixels. Derive the size from both edges
// so fractional placement cannot add or drop a bottom/right row. `inner` keeps
// only pixels the element fully covers, for cutouts whose edges must not mix
// in whatever is painted beside the element.
function elementPixelRect(element: HTMLElement, image: HTMLImageElement, inner = false): PixelRect {
  const rect = inner ? visibleRect(element) : element.getBoundingClientRect();
  const scaleX = image.naturalWidth / window.innerWidth;
  const scaleY = image.naturalHeight / window.innerHeight;
  const start = inner ? Math.ceil : Math.floor;
  const end = inner ? Math.floor : Math.ceil;
  const x = Math.max(0, start(rect.left * scaleX));
  const y = Math.max(0, start(rect.top * scaleY));
  return {
    x,
    y,
    width: Math.min(image.naturalWidth, end(rect.right * scaleX)) - x,
    height: Math.min(image.naturalHeight, end(rect.bottom * scaleY)) - y,
  };
}

// The part of an element not clipped away by scrolling or overflow-hidden
// ancestors, e.g. a device slightly wider than its column.
function visibleRect(element: HTMLElement) {
  let { left, top, right, bottom } = element.getBoundingClientRect();
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflow === "visible") continue;
    const clip = parent.getBoundingClientRect();
    left = Math.max(left, clip.left);
    top = Math.max(top, clip.top);
    right = Math.min(right, clip.right);
    bottom = Math.min(bottom, clip.bottom);
  }
  return { left, top, right, bottom };
}

function cropToCanvas(image: HTMLImageElement, region: PixelRect) {
  if (region.width <= 0 || region.height <= 0) throw new Error("The device is outside the visible area. Zoom out and try again.");
  const canvas = document.createElement("canvas");
  canvas.width = region.width;
  canvas.height = region.height;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
  return { canvas, context };
}

async function cropScreenshotToElement(image: HTMLImageElement, element: HTMLElement): Promise<string> {
  return cropToCanvas(image, elementPixelRect(element, image)).canvas.toDataURL("image/png");
}

// Captures one device with only its frame and page: the same view over a white
// and then a black backdrop gives every pixel's opacity (see extractMatte).
async function captureDeviceCutout(target: HTMLElement, capture: () => Promise<TabCaptureResult>, fallbackError: string): Promise<string> {
  const shots: HTMLImageElement[] = [];
  try {
    for (const matte of ["white", "black"] as const) {
      target.dataset.captureMatte = matte;
      shots.push(await captureShowingMatte(target, matte, capture, fallbackError));
    }
  } finally {
    delete target.dataset.captureMatte;
  }
  const [onWhite, onBlack] = shots;
  const region = elementPixelRect(target, onBlack, true);
  const white = cropToCanvas(onWhite, region).context.getImageData(0, 0, region.width, region.height);
  const black = cropToCanvas(onBlack, region);
  const page = target.querySelector<HTMLElement>("[data-preview-surface]");
  const output = black.context.createImageData(region.width, region.height);
  output.data.set(extractMatte(white.data, black.context.getImageData(0, 0, region.width, region.height).data, region.width, page ? pageRect(page, region, onBlack) : undefined));
  black.context.putImageData(output, 0, 0);
  return black.canvas.toDataURL("image/png");
}

// A busy page can delay the compositor, so a tab capture may return a frame
// from before the backdrop (and the hidden controls) were painted. Mixing such
// a frame with a current one leaves menus and haze in the cutout, so retry
// until the capture shows the requested backdrop.
async function captureShowingMatte(target: HTMLElement, matte: "white" | "black", capture: () => Promise<TabCaptureResult>, fallbackError: string) {
  for (let attempt = 1; ; attempt++) {
    const image = await capturedImage(capture, fallbackError);
    if (attempt === 3 || showsMatte(image, target, matte)) return image;
    await new Promise(resolve => window.setTimeout(resolve, 250));
  }
}

// Samples the backdrop ring painted just outside each edge of the device.
function showsMatte(image: HTMLImageElement, target: HTMLElement, matte: "white" | "black") {
  const rect = target.getBoundingClientRect();
  const scaleX = image.naturalWidth / window.innerWidth;
  const scaleY = image.naturalHeight / window.innerHeight;
  const middleX = rect.left + rect.width / 2;
  const middleY = rect.top + rect.height / 2;
  const points = [[middleX, rect.top - 1.5], [middleX, rect.bottom + 1.5], [rect.left - 1.5, middleY], [rect.right + 1.5, middleY]]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight);
  if (points.length === 0) return true;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const expected = matte === "white" ? 255 : 0;
  const matches = points.filter(([x, y]) => {
    context.clearRect(0, 0, 1, 1);
    context.drawImage(image, Math.floor(x * scaleX), Math.floor(y * scaleY), 1, 1, 0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    return [red, green, blue].every(channel => Math.abs(channel - expected) <= 6);
  });
  return matches.length * 2 >= points.length;
}

// The page area relative to the cutout, inset past its rounded screen corners.
function pageRect(page: HTMLElement, region: PixelRect, image: HTMLImageElement): PixelRect {
  const bounds = elementPixelRect(page, image);
  const inset = Math.ceil(16 * (image.naturalWidth / window.innerWidth));
  return {
    x: bounds.x - region.x + inset,
    y: bounds.y - region.y + inset,
    width: Math.max(0, bounds.width - inset * 2),
    height: Math.max(0, bounds.height - inset * 2),
  };
}

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}
