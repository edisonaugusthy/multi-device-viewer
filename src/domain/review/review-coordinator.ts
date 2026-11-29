import {
  finishReviewPrompt,
  nextWorkspacePrompt,
  normalizeReviewPromptState,
  postponeReviewPrompt,
  recordPromptShown,
  recordQualifiedSession,
  recordReviewPageOpened,
  recordSuccessfulAction,
  type ReviewPromptState,
} from "./review-prompt";

export const REVIEW_PROMPT_STORAGE_KEY = "mdvReviewPromptState";
export const LEGACY_REVIEW_DISMISSED_KEY = "mdvReviewDismissed";
export const CHROME_STORE_REVIEWS_URL = "https://chromewebstore.google.com/detail/mobile-view-device-emulat/jfcnekmenjickfihkniaoaklehjmdhdb/reviews";
export const SUPPORT_URL = "https://github.com/edisonaugusthy/multi-device-viewer/issues/new/choose";
export const FEATURE_REQUEST_URL = "https://github.com/edisonaugusthy/multi-device-viewer/issues/new?template=feature_request.yml&title=Feature%20request%3A%20";

export type ReviewCommand = "load" | "session" | "success" | "present" | "present-feature" | "postpone" | "never" | "open";
export interface ReviewResponse { state: ReviewPromptState; presented: boolean; visitId: string | null }

interface ReviewDependencies {
  read: () => Promise<{ state: unknown; legacyDismissed: boolean }>;
  write: (state: ReviewPromptState) => Promise<void>;
  openReviewPage: () => Promise<void>;
  now?: () => number;
}

/** All viewer instances send commands here; no viewer writes a stale snapshot. */
export function createReviewCoordinator(dependencies: ReviewDependencies) {
  let queue: Promise<unknown> = Promise.resolve();
  return (command: ReviewCommand, visitId: string | null = null): Promise<ReviewResponse> => {
    const operation = queue.then(async () => {
      const stored = await dependencies.read();
      const now = dependencies.now?.() ?? Date.now();
      let state = normalizeReviewPromptState(stored.state, now);
      if (stored.legacyDismissed) state = finishReviewPrompt(state, "never");
      let presented = false;
      switch (command) {
        case "session": state = recordQualifiedSession(state); break;
        case "success": state = recordSuccessfulAction(state); break;
        case "present":
        case "present-feature": {
          const requested = command === "present" ? "review" : "feature";
          presented = visitId !== null && nextWorkspacePrompt(state, visitId, now) === requested;
          if (!presented) return { state, presented, visitId };
          state = requested === "review" ? recordPromptShown(state, now) : { ...state, featureRequestShown: true };
          state = { ...state, lastPromptVisitId: visitId };
          break;
        }
        case "postpone": state = postponeReviewPrompt(state, now); break;
        case "never": state = finishReviewPrompt(state, "never"); break;
        case "open":
          // A successful tab creation is evidence of an opened listing, not a submitted review.
          await dependencies.openReviewPage();
          state = recordReviewPageOpened(state, now);
          break;
      }
      state = { ...state, revision: state.revision + 1 };
      await dependencies.write(state);
      return { state, presented, visitId };
    });
    // Failed opening/storage must not poison later retries.
    queue = operation.catch(() => undefined);
    return operation;
  };
}

export function isReviewCommand(value: unknown): value is ReviewCommand {
  return typeof value === "string" && ["load", "session", "success", "present", "present-feature", "postpone", "never", "open"].includes(value);
}
