import { NextRequest, NextResponse } from "next/server";
import { saveRun } from "@/lib/ledger";
import { createProof } from "@/lib/proof";
import type { AuditRun } from "@/lib/types";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const run = body.run as AuditRun;
  const decision = body.decision as "approve" | "reject";
  if (!run?.id || !["approve", "reject"].includes(decision)) {
    return NextResponse.json({ error: "run.id and decision are required" }, { status: 400 });
  }
  if (decision === "reject") {
    const rejected = { ...run, status: "REJECTED" as const };
    await saveRun(rejected);
    return NextResponse.json({ run: rejected });
  }
  const timestamp = new Date().toISOString();
  const proof = await createProof({
    input_payload: run.input_payload,
    healed_payload: run.healed_payload,
    patch_operations: run.patch_operations,
    sandbox_id: run.sandbox.sandbox_id,
    execution_mode: run.execution_mode,
    run_record: structuredClone(run),
    sandbox_result: structuredClone(run.sandbox),
    approval_decision: "approve",
    approver: body.approver || "operator@vectrix.local",
    timestamp,
  });
  const approved = { ...run, status: "PROVEN" as const, proof };
  await saveRun(approved);
  return NextResponse.json({ run: approved, proof });
}
