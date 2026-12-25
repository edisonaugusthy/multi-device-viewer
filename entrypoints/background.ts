import { createPreviewSessions } from "../src/app/preview-sessions";
import { createPromptVisits, type PromptVisit } from "../src/app/prompt-visits";
import { readBrowserBrands } from "../src/domain/simulator/preview-emulation";
import { previewIdentitiesFrom } from "../src/domain/simulator/preview-identity";
import { VisualRegressionError } from "../src/domain/visual-regression/visual-regression.types";
import { defineBackground } from "wxt/utils/define-background";
import { isPreviewableUrl, openSimulator } from "../src/app/extension-routes";
import type { ViewerMode, ViewerRestoreState } from "../src/app/viewer-context";
import { CURRENT_RELEASE_NOTES, LAST_SEEN_RELEASE_VERSION_KEY, PENDING_RELEASE_VERSION_KEY } from "../src/app/release-notes";
import { CHROME_STORE_REVIEWS_URL, createReviewCoordinator, isReviewCommand, LEGACY_REVIEW_DISMISSED_KEY, REVIEW_PROMPT_STORAGE_KEY, SUPPORT_URL } from "../src/domain/review/review-coordinator";

const OPEN_SIMULATOR_MENU_ID = "open-tab-in-device-simulator";
const FLOAT_DEVICE_MENU_ID = "add-device-to-page";
const TOP_DEVICE_MENU_ID = "add-device-on-top";
// Chrome opens an always-on-top window only for secure pages.
const SECURE_PAGES = ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://*.localhost/*"];
const UPDATE_BADGE_TEXT = "NEW";
// Set when an update lands and cleared by the next click, so the "NEW" badge
// comes back after Chrome restarts (Chrome forgets badges on restart).
const UPDATE_BADGE_KEY = "mdvUpdateBadge";
const OFFSCREEN_RECORDING_PATH = "/offscreen.html";
const RECORDING_KEY = "mdvRecording";
const UNSUPPORTED_PAGE_PATH = "/unsupported.html";

const message = (key: string, fallback: string) =>
  chrome.i18n.getMessage(key) || fallback;
// Tabs showing the in-page viewer, kept across service-worker restarts so the
// viewer comes back after the page reloads (a dev server's reload or F5).
const OPEN_VIEWERS_KEY = "mdvOpenViewers";
const PROMPT_VISIT_KEY = "mdvPromptVisit";
interface OpenViewer { origin: string; mode?: ViewerMode; restore?: ViewerRestoreState; unloaded?: boolean }
const originOf = (url?: string) => { try { return url ? new URL(url).origin : undefined; } catch { return undefined; } };
// In-page viewers restore across same-site navigation. A standalone viewer
// belongs to simulator.html, not every page served by the extension.
const promptScope = (url: string) => url.startsWith("chrome-extension:") ? url.split(/[?#]/, 1)[0] : originOf(url);

export default defineBackground(() => {
  const launches = new Map<number, Promise<void>>();
  const previews = createPreviewSessions();
  const promptVisits = createPromptVisits({
    read: async () => {
      const stored = await chrome.storage.session.get(PROMPT_VISIT_KEY);
      return (stored[PROMPT_VISIT_KEY] as PromptVisit | undefined) ?? null;
    },
    write: visit => visit ? chrome.storage.session.set({ [PROMPT_VISIT_KEY]: visit }) : chrome.storage.session.remove(PROMPT_VISIT_KEY),
  });
  void previews.prune().catch(console.error);
  // The viewer's own Chrome, whose brands a Chrome device identity keeps in its client hints.
  const browserBrands = readBrowserBrands(navigator as Parameters<typeof readBrowserBrands>[0]);
  const closePreviews = (tabId: number) => previews.close(tabId);
  /** Always-on-top windows this tab opened to show a device above other apps.
   * Chrome gives such a window its own tab, so its frames need the tab's rules too. */
  async function popOutTabs(tabId: number): Promise<number[]> {
    const opened = (await chrome.tabs.query({}).catch(() => [])).filter(tab => tab.openerTabId === tabId && typeof tab.id === "number");
    const onTop = await Promise.all(opened.map(tab => chrome.windows.get(tab.windowId).then(win => win.alwaysOnTop, () => false)));
    return opened.filter((_, i) => onTop[i]).map(tab => tab.id!);
  }
  chrome.tabs.onRemoved.addListener(tabId => { void closePreviews(tabId).catch(console.error); });
  const review = createReviewCoordinator({
    read: async () => {
      const stored = await chrome.storage.local.get([REVIEW_PROMPT_STORAGE_KEY, LEGACY_REVIEW_DISMISSED_KEY]);
      return { state: stored[REVIEW_PROMPT_STORAGE_KEY], legacyDismissed: stored[LEGACY_REVIEW_DISMISSED_KEY] === true };
    },
    write: state => chrome.storage.local.set({ [REVIEW_PROMPT_STORAGE_KEY]: state }),
    openReviewPage: async () => { await chrome.tabs.create({ url: CHROME_STORE_REVIEWS_URL }); },
  });
  createContextMenu();
  syncAllActionStates();

  let viewerUpdates = Promise.resolve();
  async function openViewers(): Promise<Record<string, OpenViewer>> {
    const stored: Record<string, Record<string, OpenViewer> | undefined> = await chrome.storage.session.get(OPEN_VIEWERS_KEY);
    return stored[OPEN_VIEWERS_KEY] ?? {};
  }
  function updateOpenViewer(tabId: number, change: (entry: OpenViewer | undefined) => OpenViewer | undefined) {
    viewerUpdates = viewerUpdates.then(async () => {
      const all = await openViewers();
      const next = change(all[tabId]);
      if (next) all[tabId] = next; else delete all[tabId];
      await chrome.storage.session.set({ [OPEN_VIEWERS_KEY]: all });
    }).catch(console.error);
    return viewerUpdates;
  }
  chrome.tabs.onRemoved.addListener(tabId => {
    void updateOpenViewer(tabId, () => undefined);
    void promptVisits.leave(tabId).catch(console.error);
  });

  chrome.runtime.onMessage.addListener((message, sender) => {
    if (!message || typeof sender.tab?.id !== "number" || sender.frameId !== 0) return;
    const tabId = sender.tab.id;
    if (message.type === "MDV_VIEWER_STATE" && message.state && typeof message.state === "object") {
      void updateOpenViewer(tabId, entry => entry && { ...entry, restore: message.state as ViewerRestoreState });
      return;
    }
    if (message.type !== "MDV_OVERLAY_STATE") return;
    setActiveIndicator(tabId, Boolean(message.active));
    const origin = originOf(sender.tab.url);
    if (message.active && origin) void updateOpenViewer(tabId, entry => ({ origin, mode: message.mode, restore: entry?.mode === message.mode ? entry?.restore : undefined }));
    // A page that is unloading keeps its entry: the viewer returns when the
    // same site has loaded again. Closing the viewer forgets it.
    else if (message.unloading) void updateOpenViewer(tabId, entry => entry && { ...entry, unloaded: true });
    else {
      void updateOpenViewer(tabId, () => undefined);
      if (message.visitEnded) void promptVisits.leave(tabId).catch(console.error);
    }
  });

  chrome.action.onClicked.addListener((tab) => {
    openSimulatorForTab(tab);
  });

  chrome.runtime.onInstalled.addListener((details) => {
    createContextMenu();
    const version = chrome.runtime.getManifest().version;
    if (details.reason === "install") {
      void review("load").catch(console.error);
      void chrome.storage.local.set({
        [LAST_SEEN_RELEASE_VERSION_KEY]: version,
        [PENDING_RELEASE_VERSION_KEY]: null,
      });
      return;
    }
    if (details.reason === "update") {
      const announce = Boolean(CURRENT_RELEASE_NOTES);
      void chrome.storage.local.set({ [PENDING_RELEASE_VERSION_KEY]: announce ? version : null, [UPDATE_BADGE_KEY]: announce });
      if (announce) syncUpdateIndicator();
      else void chrome.action.setBadgeText({ text: "" });
    }
  });

  chrome.runtime.onStartup.addListener(() => {
    createContextMenu();
    syncAllActionStates();
    void chrome.storage.local.get(UPDATE_BADGE_KEY).then(stored => {
      if (CURRENT_RELEASE_NOTES && stored[UPDATE_BADGE_KEY] === true) syncUpdateIndicator();
    });
  });

  chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    if (changeInfo.url) void promptVisits.leave(_tabId, promptScope(changeInfo.url)).catch(console.error);
    if (changeInfo.status === "loading") setActiveIndicator(_tabId, false);
    if (changeInfo.url || changeInfo.status === "complete") syncActionState(tab);
    // A tab also reports loading when a preview inside the viewer navigates,
    // so the preview rules stay until the page has loaded without a viewer
    // answering for it, and only a page that said it was unloading, and no
    // longer answers for the viewer, is brought back.
    if (changeInfo.status === "complete") {
      void (async () => {
        const state = await chrome.tabs.sendMessage(_tabId, { type: "MDV_GET_OVERLAY_STATE" }, { frameId: 0 }).catch(() => undefined);
        if (!state?.active) await closePreviews(_tabId);
        const entry = (await openViewers())[_tabId];
        if (!entry?.unloaded) return;
        if (state?.active) return updateOpenViewer(_tabId, current => current && { ...current, unloaded: false });
        if (isPreviewableUrl(tab.url) && originOf(tab.url) === entry.origin) openSimulatorForTab(tab, entry.restore ?? {}, entry.mode);
        else return updateOpenViewer(_tabId, () => undefined);
      })().catch(console.error);
    }
  });

  chrome.tabs.onActivated.addListener(({ tabId }) => {
    chrome.tabs.get(tabId, (tab) => {
      if (!chrome.runtime.lastError) syncActionState(tab);
    });
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab) return;
    // Both open the page's device picker; a menu click cannot open the
    // window itself, so "on top" sets the picker to it and the pick opens it.
    if (info.menuItemId === FLOAT_DEVICE_MENU_ID) openSimulatorForTab(tab, undefined, "floating", undefined, "page");
    else if (info.menuItemId === TOP_DEVICE_MENU_ID) openSimulatorForTab(tab, undefined, "floating", undefined, "top");
    else if (info.menuItemId === OPEN_SIMULATOR_MENU_ID) openSimulatorForTab(tab, undefined, "workspace");
  });

  function createContextMenu() {
    const menus = [
      { id: OPEN_SIMULATOR_MENU_ID, title: message("contextMenuTitle", "Open this tab in Mobile View & Responsive Tester") },
      { id: FLOAT_DEVICE_MENU_ID, title: message("addDeviceToPage", "Add device to this page"), documentUrlPatterns: ["http://*/*", "https://*/*"] },
      { id: TOP_DEVICE_MENU_ID, title: message("addDeviceOnTop", "Add device on top of other apps"), documentUrlPatterns: SECURE_PAGES },
    ];
    for (const { id, ...properties } of menus) {
      const options: Omit<chrome.contextMenus.CreateProperties, "id"> = { ...properties, contexts: ["page", "action"] };
      chrome.contextMenus.create({ id, ...options }, () => {
        if (chrome.runtime.lastError) chrome.contextMenus.update(id, options, () => { void chrome.runtime.lastError; });
      });
    }
  }

  function openSimulatorForTab(tab: chrome.tabs.Tab, restore?: ViewerRestoreState, mode?: ViewerMode, deviceId?: string, placement?: "page" | "top") {
    clearUpdateIndicator();

    if (!isPreviewableUrl(tab.url)) {
      syncActionState(tab);
      if (chrome.action.openPopup && typeof tab.windowId === "number") {
        void chrome.action.openPopup({ windowId: tab.windowId }).catch(() => undefined);
      }
      return;
    }

    const url = tab.url;

    if (typeof tab.id !== "number") {
      void openSimulator(url, tab.id).catch(console.error);
      return;
    }

    // The toolbar toggles the current viewer. Context menus can request a specific mode.
    const tabId = tab.id;
    const request = { type: "OPEN_SIMULATOR", url, sourceTabId: tabId, restore, mode, deviceId, placement };
    // Acknowledge each toggle before processing the next click, including the
    // first launch into a tab that needs content-script injection.
    const work = (launches.get(tabId) ?? Promise.resolve()).then(async () => {
      let response;
      try {
        response = await chrome.tabs.sendMessage(tabId, request, { frameId: 0 });
      } catch (error) {
        // A disconnected response is not proof that the script is missing:
        // reinjecting there would register another owner of the same overlay.
        if (!String(error).includes("Receiving end does not exist")) throw error;
        await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: ["content-scripts/content.js"] });
        response = await chrome.tabs.sendMessage(tabId, request, { frameId: 0 });
      }
      if (response?.ok === false) throw new Error(response.error);
    });
    const settled = work.catch(console.error);
    launches.set(tabId, settled);
    void settled.then(() => { if (launches.get(tabId) === settled) launches.delete(tabId); });
    return work;
  }

  function syncAllActionStates() {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError) return;
      tabs.forEach(syncActionState);
    });
  }

  function syncActionState(tab: chrome.tabs.Tab) {
    if (typeof tab.id !== "number") return;
    const previewable = isPreviewableUrl(tab.url);
    chrome.action.setPopup({
      tabId: tab.id,
      popup: previewable ? "" : UNSUPPORTED_PAGE_PATH,
    });
    if (!previewable) {
      clearTabBadge(tab.id);
      chrome.action.setTitle({ tabId: tab.id, title: message("unsupportedActionTitle", "Open a website first") });
      return;
    }
    // Read the live owner, including after service-worker suspension or a tab switch.
    chrome.tabs.sendMessage(tab.id, { type: "MDV_GET_OVERLAY_STATE" }, { frameId: 0 }, response => {
      const active = !chrome.runtime.lastError && response?.active === true;
      setActiveIndicator(tab.id!, active);
    });
  }

  function syncUpdateIndicator() {
    chrome.action.setBadgeBackgroundColor({ color: "#0f766e" });
    chrome.action.setBadgeText({ text: UPDATE_BADGE_TEXT });
  }

  function clearUpdateIndicator() {
    chrome.action.setBadgeText({ text: "" });
    void chrome.storage.local.remove(UPDATE_BADGE_KEY);
  }

  // A tab's own badge text, even an empty one, hides the global "NEW" badge,
  // so a tab without "ON" leaves its text unset instead of blank.
  function clearTabBadge(tabId: number) {
    chrome.action.setBadgeText({ tabId });
  }

  function setActiveIndicator(tabId: number, active: boolean) {
    if (active) {
      chrome.action.setBadgeBackgroundColor({ color: "#0f9f8f", tabId });
      chrome.action.setBadgeText({ text: "ON", tabId });
    } else {
      clearTabBadge(tabId);
    }
    chrome.action.setTitle({
      title: active
        ? message(
            "activeActionTitle",
            "Mobile View & Responsive Tester is active — click to close",
          )
        : message("actionTitle", "Open Mobile View device emulator"),
      tabId,
    });
  }

  async function resolveCaptureTab(tabId?: number | null): Promise<chrome.tabs.Tab | null> {
    if (typeof tabId === "number" && Number.isInteger(tabId)) {
      return new Promise((resolve) => {
        chrome.tabs.get(tabId, (tab) => {
          if (chrome.runtime.lastError || !tab?.id) resolve(null);
          else resolve(tab);
        });
      });
    }

    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return tabs[0] ?? null;
  }

  // Chrome allows two captureVisibleTab calls per second per extension.
  let lastVisualCapture = 0;
  async function captureSenderTab(tabId?: number): Promise<Blob> {
    const tab = typeof tabId === "number" ? await chrome.tabs.get(tabId).catch(() => undefined) : undefined;
    if (!tab?.active || typeof tab.windowId !== "number") throw new VisualRegressionError("capture");
    const wait = lastVisualCapture + 550 - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    lastVisualCapture = Date.now();
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" })
      .catch(() => { throw new VisualRegressionError("capture"); });
    return (await fetch(dataUrl)).blob();
  }

  function downloadFinished(id: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { chrome.downloads.onChanged.removeListener(listener); resolve(); };
      const listener = (delta: chrome.downloads.DownloadDelta) => {
        if (delta.id === id && (delta.state?.current === "complete" || delta.state?.current === "interrupted")) done();
      };
      chrome.downloads.onChanged.addListener(listener);
      void chrome.downloads.search({ id }).then(([item]) => { if (!item || item.state !== "in_progress") done(); });
    });
  }

  let startingRecording = false;
  let savingRecordings = 0;

  async function recorderOpen(): Promise<boolean> {
    const contexts = await chrome.runtime.getContexts?.({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_RECORDING_PATH)],
    });
    return Boolean(contexts?.length);
  }

  async function activeRecording(): Promise<{ tabId: number; startedAt: number } | undefined> {
    const stored = await chrome.storage.session.get(RECORDING_KEY);
    const recording = stored[RECORDING_KEY] as { tabId: number; startedAt: number } | undefined;
    return recording && await recorderOpen() ? recording : undefined;
  }

  async function closeIdleRecorder(): Promise<void> {
    if (startingRecording || savingRecordings || await activeRecording()) return;
    await chrome.offscreen.closeDocument().catch(() => undefined);
  }

  async function ensureOffscreenRecordingDocument(): Promise<void> {
    if (await recorderOpen()) return;

    await chrome.offscreen.createDocument({
      url: OFFSCREEN_RECORDING_PATH,
      reasons: ["USER_MEDIA"],
      justification: "Record the current tab for device preview QA.",
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "MDV_OPEN_FLOATING") {
      if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || typeof message.deviceId !== "string") return;
      const standalone = sender.url?.split("?")[0] === chrome.runtime.getURL("simulator.html");
      void (async () => {
        let target = sender.tab;
        if (standalone) {
          target = typeof message.sourceTabId === "number" ? await chrome.tabs.get(message.sourceTabId).catch(() => undefined) : undefined;
          if (!target?.id || !isPreviewableUrl(target.url)) {
            if (!isPreviewableUrl(message.url)) throw new Error("Open a website first.");
            const tab = await chrome.tabs.create({ url: message.url });
            if (tab.id === undefined) throw new Error("Could not open the website tab.");
            const restore = { floatingDevices: [{ deviceId: message.deviceId }] };
            await updateOpenViewer(tab.id, () => ({ origin: originOf(message.url)!, mode: "floating", unloaded: true, restore }));
            const current = await chrome.tabs.get(tab.id);
            if (current.status === "complete" && isPreviewableUrl(current.url)) await openSimulatorForTab(current, restore, "floating");
            return;
          }
          await chrome.tabs.update(target.id, { active: true });
        }
        if (!target || !isPreviewableUrl(target.url)) throw new Error("Open a website first.");
        await openSimulatorForTab(target, undefined, "floating", message.deviceId);
      })().then(() => sendResponse({ ok: true }), error => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }));
      return true;
    }
    if (message?.type === "MDV_VISUAL_REGRESSION") {
      if (sender.id !== chrome.runtime.id || (sender.frameId ?? 0) !== 0) return;
      // Capture the tab showing the viewer, never a tab the page names.
      const host = { captureTab: () => captureSenderTab(sender.tab?.id) };
      void import("../src/domain/visual-regression/visual-regression-service").then(module => module.handleVisualRegression(message.command, host))
        .then(result => sendResponse({ ok: true, result }))
        .catch(error => sendResponse({ ok: false, code: error instanceof VisualRegressionError ? error.code : "engine" }));
      return true;
    }
    if ((message?.type === "MDV_PREVIEW_HOST" || message?.type === "MDV_PREVIEW_CLOSE") && sender.id === chrome.runtime.id && typeof sender.tab?.id === "number" && sender.frameId === 0) {
      const tabId = sender.tab.id;
      const work = (async () => {
        if (message.type === "MDV_PREVIEW_CLOSE") return closePreviews(tabId);
        await previews.prepare(tabId, message.url, previewIdentitiesFrom(message.identities), await browserBrands, await popOutTabs(tabId));
      })();
      void work.then(() => sendResponse({ ok: true, headers: message.type === "MDV_PREVIEW_HOST" })).catch(error => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "MDV_DOWNLOAD" && typeof message.dataUrl === "string" && /^data:image\/(png|jpeg);base64,/.test(message.dataUrl)) {
      const filename = String(message.filename ?? "mobile-view.png").replace(/[^a-zA-Z0-9_.-]/g, "-").slice(0,160);
      void chrome.downloads.download({ url: message.dataUrl, filename, saveAs: true }).then(() => sendResponse({ ok: true })).catch(error => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "MDV_REVIEW" && isReviewCommand(message.command)) {
      if (sender.id !== chrome.runtime.id || (sender.frameId ?? 0) !== 0) return;
      const command = message.command;
      const tabId = sender.tab?.id;
      const scope = promptScope(sender.url ?? sender.tab?.url ?? "");
      const visit = typeof tabId === "number" && scope && (command === "load" || command === "present" || command === "present-feature")
        ? promptVisits.enter(tabId, scope) : Promise.resolve(null);
      void visit.then(id => review(command, id)).then(result => sendResponse({ ok: true, result }))
        .catch(error => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "MDV_OPEN_SUPPORT") {
      void chrome.tabs.create({ url: SUPPORT_URL }).then(() => sendResponse({ ok: true }))
        .catch(error => sendResponse({ ok: false, error: String(error) }));
      return true;
    }
    if (message?.type === "OPEN_ACTIVE_TAB_IN_VIEWER") {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab?.id) {
          sendResponse({ ok: false, error: "No active tab" });
          return;
        }
        openSimulatorForTab(tab);
        sendResponse({ ok: true });
      });
      return true;
    }

    // ── CAPTURE_TAB_WITH_OVERLAY: capture the visible tab AS-IS (overlay stays visible) ──
    if (message?.type === "CAPTURE_TAB_WITH_OVERLAY") {
      const captureTab = (tab: chrome.tabs.Tab | null) => {
        if (!tab?.windowId) { sendResponse({ error: "No viewer tab found." }); return; }
        if (!tab.active) { sendResponse({ error: "The viewer tab is not active." }); return; }
        chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }, (dataUrl) => {
          if (chrome.runtime.lastError) sendResponse({ error: chrome.runtime.lastError.message });
          else sendResponse({ dataUrl });
        });
      };
      const requestedTabId = typeof message.tabId === "number" ? message.tabId : null;
      if (sender.tab?.id && (requestedTabId === null || sender.tab.id === requestedTabId)) {
        captureTab(sender.tab);
      } else {
        void resolveCaptureTab(requestedTabId).then(captureTab);
      }
      return true;
    }

    if (message?.type === "START_RECORDING") {
      void (async () => {
        const tab = await resolveCaptureTab(typeof message.tabId === "number" ? message.tabId : null);
        if (!tab?.id) {
          sendResponse({ ok: false, error: "No source tab" });
          return;
        }
        if (startingRecording || await activeRecording()) {
          sendResponse({ ok: false, error: "A recording is already running." });
          return;
        }

        startingRecording = true;
        try {
          await ensureOffscreenRecordingDocument();
          const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
          const started = await chrome.runtime.sendMessage({
            type: "OFFSCREEN_START_RECORDING",
            streamId,
            tabId: tab.id,
            filename: `multi-device-viewer-recording-${Date.now()}.webm`,
          }) as { ok?: boolean; error?: string } | undefined;
          if (!started?.ok) throw new Error(started?.error ?? "The recorder did not start.");
          await chrome.storage.session.set({ [RECORDING_KEY]: { tabId: tab.id, startedAt: Date.now() } });
          startingRecording = false;
          sendResponse({ ok: true });
        } catch (error) {
          startingRecording = false;
          await closeIdleRecorder();
          sendResponse({ ok: false, error: String(error) });
        }
      })();
      return true;
    }

    if (message?.type === "RECORDING_STATE") {
      const tabId = typeof message.tabId === "number" ? message.tabId : sender.tab?.id;
      void activeRecording().then(recording => sendResponse(recording && recording.tabId === tabId ? { startedAt: recording.startedAt } : {}));
      return true;
    }

    if (message?.type === "STOP_RECORDING") {
      void chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP_RECORDING" }).catch(() => undefined).then(async (reply: { stopping?: boolean } | undefined) => {
        if (!reply?.stopping) await chrome.storage.session.remove(RECORDING_KEY);
        sendResponse({ ok: true });
      });
      return true;
    }

    if (message?.type === "OFFSCREEN_RECORDING_COMPLETE") {
      savingRecordings++;
      void chrome.storage.session.remove(RECORDING_KEY).then(async () => {
        sendResponse({ ok: true });
        // The video lives in the recorder page, so it stays open until the
        // download, including the Save dialog, has finished.
        if (typeof message.blobUrl === "string" && typeof message.filename === "string") {
          await chrome.downloads.download({ url: message.blobUrl, filename: message.filename, saveAs: true })
            .then(downloadFinished)
            .catch(() => undefined);
        }
      }).finally(() => {
        savingRecordings--;
        void closeIdleRecorder();
      });
      return true;
    }

    return false;
  });
});
