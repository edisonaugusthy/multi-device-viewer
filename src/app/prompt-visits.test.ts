import { expect, it } from "vitest";
import { createPromptVisits, type PromptVisit } from "./prompt-visits";

it("shares a visit across tabs, reloads and a worker restart until its last viewer leaves", async () => {
  let saved: PromptVisit | null = null;
  const store = { read: async () => saved, write: async (visit: PromptVisit | null) => { saved = visit; } };
  let visits = createPromptVisits(store);
  const [first, second] = await Promise.all([visits.enter(1, "https://first.test"), visits.enter(2, "https://second.test")]);
  expect(first).toBeTruthy();
  expect(second).toBe(first);
  visits = createPromptVisits(store);
  await visits.leave(1, "https://first.test");
  expect(await visits.enter(1, "https://first.test")).toBe(first);
  await visits.leave(1, "https://elsewhere.test");
  expect(await visits.enter(2, "https://second.test")).toBe(first);
  await visits.leave(2);
  expect(saved).toBeNull();
  expect(await visits.enter(2, "https://second.test")).not.toBe(first);
});
