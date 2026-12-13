import { NextRequest, NextResponse } from "next/server";
import { resolveKey } from "@/lib/provider";
import { runSandboxedAgent } from "@/lib/sandbox-runner";
import type { PatchOp } from "@/lib/types";

export async function POST(request: NextRequest) {
  const body = await request.json();
  if (!body || body.input_payload === undefined || !Array.isArray(body.patch_operations)) {
    return NextResponse.json({ error: "input_payload and patch_operations are required" }, { status: 400 });
  }

  const result = await runSandboxedAgent({
    inputPayload: body.input_payload,
    patchOperations: body.patch_operations as PatchOp[],
    sandcoveryKey: resolveKey(request, "sandcovery"),
  });
  return NextResponse.json(result);
}
