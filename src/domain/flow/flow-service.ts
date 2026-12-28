import { randomId } from "../random-id";
import type { FlowReplayRequest, FlowReplayResult, FlowStep } from "./flow.types";

const FINAL_VALUE_KINDS = new Set<FlowStep["kind"]>(["input", "change", "scroll"]);

export function appendRecordedStep(steps: FlowStep[], incoming: Omit<FlowStep, "id">): FlowStep[] {
  if (incoming.kind === "keydown" && incoming.key && incoming.key.length === 1) return steps;

  const next: FlowStep = {
    ...incoming,
    id: randomId(),
  };
  const previous = steps.at(-1);
  const sameTarget = previous?.selector === next.selector
    && previous?.scrollTargetSelector === next.scrollTargetSelector;

  if (previous && sameTarget && FINAL_VALUE_KINDS.has(previous.kind) && FINAL_VALUE_KINDS.has(next.kind)) {
    return [...steps.slice(0, -1), next];
  }
  return [...steps, next];
}

export function withoutSecrets(steps: FlowStep[]): FlowStep[] {
  return steps.map(step => {
    if (!step.secret) return step;
    const { value: _value, ...rest } = step;
    return rest;
  });
}

export function replayResults(replay: FlowReplayRequest | null, results: Record<string, FlowReplayResult>, liveSlotIds: string[]) {
  const slotIds = replay?.slotIds.filter(id => liveSlotIds.includes(id)) ?? [];
  const shown = slotIds.flatMap(id => results[id] ?? []);
  return { count: slotIds.length, shown, passed: slotIds.length > 0 && shown.length === slotIds.length && shown.every(result => result.status === "passed") };
}
