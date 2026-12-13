import { NextRequest, NextResponse } from "next/server";
import { deterministicHeal } from "@/lib/healer";
import { saveRun } from "@/lib/ledger";
import { createProof } from "@/lib/proof";
import { resolveKey } from "@/lib/provider";
import type { AuditRun } from "@/lib/types";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-session-gemini-key, x-session-sandcovery-key, x-session-wellknown-key, x-session-auto-approve",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST(request: NextRequest) {
  const input = await request.json();
  const source = typeof input?.type === "string" ? input.type : "custom-json";
  const geminiKey = resolveKey(request, "gemini");
  const sandKey = resolveKey(request, "sandcovery");
  const autoApprove = process.env.AUTO_APPROVE_HIGH_RISK === "true" || request.headers.get("x-session-auto-approve") === "true";
  let reasoning: Awaited<ReturnType<typeof deterministicHeal>> & { execution_mode: "LIVE" | "SIMULATION" } = {
    ...deterministicHeal(input),
    execution_mode: "SIMULATION",
  };

  if (geminiKey) {
    try {
      const reasonResponse = await fetch(new URL("/api/orchestrate", request.url), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-session-gemini-key": geminiKey },
        body: JSON.stringify(input),
      });
      const result = await reasonResponse.json();
      reasoning = { ...reasoning, ...result, execution_mode: result.execution_mode };
    } catch {
      reasoning = { ...reasoning, execution_mode: "SIMULATION" };
    }
  }

  const sandboxResponse = await fetch(new URL("/api/sandcovery/execute", request.url), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(sandKey ? { "x-session-sandcovery-key": sandKey } : {}) },
    body: JSON.stringify({ input_payload: input, patch_operations: reasoning.patch_operations }),
  });
  const sandbox = await sandboxResponse.json();
  const healedPayload = sandbox.healed_payload || reasoning.healed_payload;
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const timestamp = new Date().toISOString();
  const run: AuditRun = {
    id: runId,
    timestamp,
    source,
    status: sandbox.exit_code === 0 && (reasoning.risk === "low" || autoApprove) ? "PROVEN" : "PENDING HITL",
    execution_mode: reasoning.execution_mode,
    input_payload: input,
    healed_payload: healedPayload,
    patch_operations: reasoning.patch_operations,
    drifts: reasoning.drifts,
    root_cause: reasoning.root_cause,
    risk: reasoning.risk,
    sandbox: {
      sandbox_id: sandbox.sandbox_id,
      duration_ms: sandbox.duration_ms,
      exit_code: sandbox.exit_code,
      stdout: sandbox.stdout,
      stderr: sandbox.stderr,
      provider: sandbox.provider,
      mode: sandbox.mode,
      ...(sandbox.provider_error ? { provider_error: sandbox.provider_error } : {}),
      ...(sandbox.cleanup_error ? { cleanup_error: sandbox.cleanup_error } : {}),
    },
  };

  if (run.status === "PROVEN") {
    const approvalDecision = reasoning.risk === "low" ? "auto-approve-low-risk" : "auto-approve-high-risk";
    run.proof = await createProof({
      input_payload: run.input_payload,
      healed_payload: run.healed_payload,
      patch_operations: run.patch_operations,
      sandbox_id: run.sandbox.sandbox_id,
      execution_mode: run.execution_mode,
      run_record: structuredClone(run),
      sandbox_result: structuredClone(sandbox),
      approval_decision: approvalDecision,
      approver: approvalDecision,
      timestamp,
    });
  }
  await saveRun(run);
  return NextResponse.json({ run }, { headers: cors });
}
