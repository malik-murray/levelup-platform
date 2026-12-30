/**
 * Isolated, dependency-free preflight for a future approved ChatGPT plan connector.
 * No credentials, endpoints, network calls or API-key fallback exist in this module.
 * A hosted provider adapter must not be wired until provider approval and consent.
 */
export type Effort = "medium" | "high";
export type PlanConnection = Readonly<{
  hostedApproved: boolean;
  consentGranted: boolean;
  includedOnly: boolean;
  availableModels: readonly string[];
  quota: "available" | "exhausted" | "unknown";
}>;
export type PlanRequest = Readonly<{ model: string; effort: Effort; prompt: string }>;
export type PlanDecision =
  | { ok: true; model: string; effort: Effort }
  | { ok: false; reason: "approval" | "consent" | "cost" | "quota" | "model" | "request" };

export function checkPlanRequest(connection: PlanConnection, request: PlanRequest): PlanDecision {
  if (connection.hostedApproved !== true) return { ok: false, reason: "approval" };
  if (connection.consentGranted !== true) return { ok: false, reason: "consent" };
  if (connection.includedOnly !== true) return { ok: false, reason: "cost" };
  if (connection.quota !== "available") return { ok: false, reason: "quota" };
  if (!request.model || !connection.availableModels.includes(request.model)) return { ok: false, reason: "model" };
  if (!request.prompt.trim() || !["medium", "high"].includes(request.effort)) return { ok: false, reason: "request" };
  return { ok: true, model: request.model, effort: request.effort };
}

export type PreflightEvent =
  | { kind: "blocked"; reason: string }
  | { kind: "started"; model: string; effort: Effort; simulated: true }
  | { kind: "delta"; text: string; simulated: true }
  | { kind: "completed"; simulated: true }
  | { kind: "cancelled"; simulated: true };

/** Synthetic-only output; never claims to be model-generated or executes tools. */
export async function* simulatePlanStream(
  connection: PlanConnection, request: PlanRequest, signal?: AbortSignal,
): AsyncGenerator<PreflightEvent> {
  if (signal?.aborted) { yield { kind: "cancelled", simulated: true }; return; }
  const decision = checkPlanRequest(connection, request);
  if (!decision.ok) { yield { kind: "blocked", reason: decision.reason }; return; }
  yield { kind: "started", model: decision.model, effort: decision.effort, simulated: true };
  for (const chunk of ["Synthetic preview only. ", "No model or external tool was invoked."]) {
    if (signal?.aborted) { yield { kind: "cancelled", simulated: true }; return; }
    yield { kind: "delta", text: chunk, simulated: true };
  }
  if (signal?.aborted) { yield { kind: "cancelled", simulated: true }; return; }
  yield { kind: "completed", simulated: true };
}
