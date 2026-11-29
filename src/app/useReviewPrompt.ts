import { useCallback, useEffect, useRef, useState } from "react";
import { nextWorkspacePrompt, normalizeReviewPromptState, reviewEligibilityReason, reviewPromptReadyAt, type ReviewPromptState, type WorkspacePrompt } from "../domain/review/review-prompt";
import { REVIEW_PROMPT_STORAGE_KEY, type ReviewCommand } from "../domain/review/review-coordinator";
import { dispatchReview } from "./review-client";
import { getViewerEventTarget, getViewerRoot } from "./viewer-context";

export { REVIEW_PROMPT_STORAGE_KEY } from "../domain/review/review-coordinator";
const QUALIFIED_SESSION_MS = 60 * 1000;
const QUIET_PERIOD_MS = 5 * 1000;
const MAX_TIMEOUT_MS = 2_147_483_647;

interface UseReviewPromptOptions { enabled: boolean; hasDeviceView: boolean; canPresent: boolean }

export function useReviewPrompt({ enabled, hasDeviceView, canPresent }: UseReviewPromptOptions) {
  const [state, setState] = useState<ReviewPromptState | null>(null);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [visible, setVisible] = useState<WorkspacePrompt | null>(null);
  const [reserved, setReserved] = useState<WorkspacePrompt | null>(null);
  const [sessionQualified, setSessionQualified] = useState(false);
  const [foreground, setForeground] = useState(() => document.visibilityState !== "hidden");
  const [error, setError] = useState(false);
  const qualifiedThisSession = useRef(false);
  const presenting = useRef(false);
  const activityVersion = useRef(0);
  const mounted = useRef(true);
  const presentationAllowed = useRef(false);
  presentationAllowed.current = enabled && hasDeviceView && canPresent && foreground &&
    sessionQualified && !visible && !error;
  const stateReady = state !== null;
  const receiveState = useCallback((next: ReviewPromptState) => {
    setState(current => !current || next.revision >= current.revision ? next : current);
  }, []);

  const dispatch = useCallback(async (command: ReviewCommand) => {
    try {
      const result = await dispatchReview(command);
      receiveState(result.state);
      if (result.visitId) setVisitId(result.visitId);
      setError(false);
      return result;
    } catch (cause) {
      setError(true);
      throw cause;
    }
  }, [receiveState]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    void dispatchReview("load").then(result => {
      if (active) { receiveState(result.state); setVisitId(result.visitId); }
    }).catch(() => { if (active) setError(true); });
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes[REVIEW_PROMPT_STORAGE_KEY]?.newValue) {
        receiveState(normalizeReviewPromptState(changes[REVIEW_PROMPT_STORAGE_KEY].newValue));
      }
    };
    if (typeof chrome !== "undefined") chrome.storage?.onChanged.addListener(changed);
    return () => {
      active = false;
      mounted.current = false;
      if (typeof chrome !== "undefined") chrome.storage?.onChanged.removeListener(changed);
    };
  }, [receiveState]);

  useEffect(() => {
    const changed = () => setForeground(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);

  useEffect(() => {
    if (state && state.outcome !== "pending") {
      setVisible(current => current === "review" ? null : current);
      setReserved(current => current === "review" ? null : current);
    }
  }, [state]);

  useEffect(() => {
    if (!enabled || !foreground || !stateReady || !hasDeviceView || qualifiedThisSession.current || error) return;
    const timer = window.setTimeout(() => {
      qualifiedThisSession.current = true;
      void dispatch("session").then(() => {
        if (mounted.current) setSessionQualified(true);
      }).catch(() => { qualifiedThisSession.current = false; });
    }, QUALIFIED_SESSION_MS);
    return () => window.clearTimeout(timer);
  }, [dispatch, enabled, foreground, hasDeviceView, stateReady, error]);

  useEffect(() => {
    if (!presentationAllowed.current || !state || !visitId) return;
    let timer: number | undefined;
    let active = true;
    // Gallery popups and native dialogs can live outside SimulatorApp's state.
    const blocked = () => !presentationAllowed.current || document.visibilityState === "hidden" ||
      Boolean(getViewerRoot().querySelector('[role="dialog"]:not([data-all-devices-view]), dialog[open]'));
    const schedule = () => {
      window.clearTimeout(timer);
      const prompt = reserved ?? nextWorkspacePrompt(state, visitId);
      if (!prompt) {
        if (state.lastPromptVisitId !== visitId) {
          const reason = reviewEligibilityReason(state);
          const delay = reviewPromptReadyAt(state) - Date.now();
          if ((reason === "age" || reason === "cooldown") && delay > 0) {
            timer = window.setTimeout(schedule, Math.min(MAX_TIMEOUT_MS, delay));
          }
        }
        return;
      }
      timer = window.setTimeout(() => {
        if (!active || presenting.current) return;
        if (blocked()) { schedule(); return; }
        if (reserved) {
          setReserved(null);
          setVisible(prompt);
          return;
        }
        const activity = activityVersion.current;
        presenting.current = true;
        void dispatch(prompt === "review" ? "present" : "present-feature").then(result => {
          if (!mounted.current || !result.presented) return;
          // The worker may have been asleep. If the user resumed work while
          // the claim was being saved, keep it for the next quiet pause.
          if (blocked() || activity !== activityVersion.current) setReserved(prompt);
          else setVisible(prompt);
        }).catch(() => undefined).finally(() => { presenting.current = false; });
      }, QUIET_PERIOD_MS);
    };
    const activity = () => { activityVersion.current++; schedule(); };
    const previewActivity = (event: MessageEvent) => {
      // Scrolls inside website frames do not bubble to the viewer's document.
      if (event.data?.type !== "MDV_SCROLL_SYNC_EVENT" && event.data?.type !== "MDV_INTERACTION_EVENT" && event.data?.type !== "MDV_BROWSER_SCROLL") return;
      if (Array.from(getViewerRoot().querySelectorAll("iframe")).some(frame => frame.contentWindow === event.source)) activity();
    };
    const activityEvents = ["pointerdown", "keydown", "wheel", "scroll"] as const;
    const target = getViewerEventTarget();
    for (const event of activityEvents) target.addEventListener(event, activity, { capture: true, passive: true });
    window.addEventListener("message", previewActivity);
    schedule();
    return () => {
      active = false;
      window.clearTimeout(timer);
      for (const event of activityEvents) target.removeEventListener(event, activity, true);
      window.removeEventListener("message", previewActivity);
    };
  }, [dispatch, enabled, canPresent, foreground, hasDeviceView, sessionQualified, state, visible, error, visitId, reserved]);

  const noteSuccessfulAction = useCallback(() => {
    if (!enabled) return;
    void dispatch("success").catch(() => undefined);
  }, [dispatch, enabled]);

  const finish = useCallback(async (command: "postpone" | "never" | "open") => {
    await dispatch(command);
    setVisible(null);
  }, [dispatch]);
  const postpone = useCallback(() => { void finish("postpone").catch(() => undefined); }, [finish]);
  const optOut = useCallback(() => { void finish("never").catch(() => undefined); }, [finish]);
  const openReview = useCallback(() => finish("open"), [finish]);
  const closeFeature = useCallback(() => setVisible(null), []);
  const reason = !enabled ? "disabled" : error ? "error" : !state ? "loading"
    : reviewEligibilityReason(state) !== "eligible" ? reviewEligibilityReason(state)
      : !hasDeviceView || !sessionQualified ? "testing" : "eligible";

  return { visible: visible === "review" && state?.outcome === "pending", featureVisible: visible === "feature", closeFeature, state, reason, error, noteSuccessfulAction, postpone, openReview, optOut };
}
