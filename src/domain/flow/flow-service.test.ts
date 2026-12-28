import { describe, expect, it, vi } from "vitest";
import { appendRecordedStep, replayResults, withoutSecrets } from "./flow-service";

describe("appendRecordedStep", () => {
  it("keeps only the latest value for consecutive edits to one field", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "step" });
    const first = appendRecordedStep([], { kind: "input", selector: "#email", value: "a" });
    const second = appendRecordedStep(first, { kind: "input", selector: "#email", value: "abc" });
    expect(second).toHaveLength(1);
    expect(second[0]?.value).toBe("abc");
    vi.unstubAllGlobals();
  });

  it("drops printable key events because the input event stores the final value", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "step" });
    expect(appendRecordedStep([], { kind: "keydown", selector: "#email", key: "a" })).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("leaves passwords out of the saved flow and keeps everything else", () => {
    const steps = [
      { id: "a", kind: "input" as const, selector: "#email", value: "me@example.com" },
      { id: "b", kind: "input" as const, selector: "#password", value: "hunter2", secret: true },
    ];
    expect(withoutSecrets(steps)).toEqual([steps[0], { id: "b", kind: "input", selector: "#password", secret: true }]);
    expect(steps[1].value).toBe("hunter2");
  });

  it("finishes a replay when one of its devices is removed or another is added", () => {
    const replay = { runId: "run", steps: [], slotIds: ["a", "b"] };
    const results = {
      a: { runId: "run", slotId: "a", status: "passed" as const },
      b: { runId: "run", slotId: "b", status: "passed" as const },
    };
    expect(replayResults(replay, results, ["a"])).toMatchObject({ count: 1, passed: true });
    expect(replayResults(replay, results, ["a", "b", "c"])).toMatchObject({ count: 2, passed: true });
    expect(replayResults(replay, { a: results.a }, ["a", "b"])).toMatchObject({ count: 2, passed: false });
    expect(replayResults(replay, results, ["c"])).toMatchObject({ count: 0, passed: false });
  });
});
