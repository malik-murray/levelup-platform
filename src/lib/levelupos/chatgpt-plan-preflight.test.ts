import { checkPlanRequest, simulatePlanStream, type PlanConnection, type PlanRequest } from "./chatgpt-plan-preflight";
const ready: PlanConnection = { hostedApproved: true, consentGranted: true, includedOnly: true, availableModels: ["test-model"], quota: "available" };
const req: PlanRequest = { model: "test-model", effort: "high", prompt: "Synthetic question" };

describe("ChatGPT plan preflight", () => {
  test.each([
    [{ hostedApproved: false }, "approval"],
    [{ consentGranted: false }, "consent"],
    [{ includedOnly: false }, "cost"],
    [{ quota: "unknown" }, "quota"],
    [{ quota: "exhausted" }, "quota"],
    [{ availableModels: [] }, "model"],
  ] as const)("fails closed with %j", (overrides, reason) => {
    expect(checkPlanRequest({ ...ready, ...overrides }, req)).toEqual({ ok: false, reason });
  });
  test("does not silently substitute a model", () => {
    expect(checkPlanRequest(ready, { ...req, model: "unavailable" })).toEqual({ ok: false, reason: "model" });
  });
  test("requires a question", () => {
    expect(checkPlanRequest(ready, { ...req, prompt: " " })).toEqual({ ok: false, reason: "request" });
  });
  test("keeps effort and model exact", () => {
    expect(checkPlanRequest(ready, req)).toEqual({ ok: true, model: req.model, effort: "high" });
  });
  test("blocked stream does not start", async () => {
    const result = [];
    for await (const e of simulatePlanStream({ ...ready, hostedApproved: false }, req)) result.push(e);
    expect(result).toEqual([{ kind: "blocked", reason: "approval" }]);
  });
  test("labels all simulated output", async () => {
    const result = [];
    for await (const e of simulatePlanStream(ready, req)) result.push(e);
    expect(result.map(e => e.kind)).toEqual(["started", "delta", "delta", "completed"]);
    expect(result.every(e => "simulated" in e && e.simulated)).toBe(true);
  });
  test("cancels mid-stream without completion", async () => {
    const abort = new AbortController();
    const stream = simulatePlanStream(ready, req, abort.signal);
    expect((await stream.next()).value).toMatchObject({ kind: "started" });
    abort.abort();
    expect((await stream.next()).value).toEqual({ kind: "cancelled", simulated: true });
    expect((await stream.next()).done).toBe(true);
  });
});
