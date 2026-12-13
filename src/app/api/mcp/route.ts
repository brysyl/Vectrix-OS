import { NextRequest, NextResponse } from "next/server";
import { deterministicHeal } from "@/lib/healer";
import { resolveKey } from "@/lib/provider";
import { verifyProof } from "@/lib/proof";
import { runSandboxedAgent } from "@/lib/sandbox-runner";
import type { PatchOp, ProofReceipt } from "@/lib/types";

const tools = [
  {
    name: "run_sandboxed_agent",
    description: "Execute governance checks and patch verification inside a sandbox",
    inputSchema: {
      type: "object",
      properties: {
        payload: { type: "object" },
        patch_operations: { type: "array" },
      },
      required: ["payload", "patch_operations"],
    },
  },
  {
    name: "inspect_schema_drift",
    description: "Diagnose canonical schema drift",
    inputSchema: { type: "object", properties: { payload: { type: "object" } }, required: ["payload"] },
  },
  {
    name: "propose_payload_patch",
    description: "Generate atomic JSON patch operations",
    inputSchema: { type: "object", properties: { payload: { type: "object" } }, required: ["payload"] },
  },
  {
    name: "verify_audit_proof",
    description: "Re-derive and verify SHA-256 proof",
    inputSchema: { type: "object", properties: { receipt: { type: "object" } }, required: ["receipt"] },
  },
];

async function callTool(request: NextRequest, name: string, args: Record<string, unknown>): Promise<unknown> {
  if (name === "inspect_schema_drift") {
    const result = deterministicHeal(args.payload);
    return { drifts: result.drifts, root_cause: result.root_cause, risk: result.risk };
  }
  if (name === "propose_payload_patch") {
    const result = deterministicHeal(args.payload);
    return { patch_operations: result.patch_operations, healed_payload: result.healed_payload };
  }
  if (name === "verify_audit_proof") {
    return { valid: await verifyProof(args.receipt as ProofReceipt) };
  }
  if (name === "run_sandboxed_agent") {
    if (!Array.isArray(args.patch_operations)) throw new Error("patch_operations must be an array");
    return runSandboxedAgent({
      inputPayload: args.payload,
      patchOperations: args.patch_operations as PatchOp[],
      sandcoveryKey: resolveKey(request, "sandcovery"),
    });
  }
  throw new Error(`Unknown tool: ${name}`);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const id = body.id ?? null;
  if (body.jsonrpc !== "2.0") {
    return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid JSON-RPC request" } });
  }
  if (body.method === "tools/list") {
    return NextResponse.json({ jsonrpc: "2.0", id, result: { tools } });
  }
  if (body.method === "tools/call") {
    const name = body.params?.name;
    if (!tools.some((tool) => tool.name === name)) {
      return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool" } });
    }
    try {
      const result = await callTool(request, name, body.params?.arguments ?? {});
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result) }],
          isError: false,
        },
      });
    } catch (error) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: error instanceof Error ? error.message : "Tool execution failed" }],
          isError: true,
        },
      });
    }
  }
  return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found" } });
}

export async function GET() {
  return NextResponse.json({
    name: "vectrix-os-governance",
    protocol: "MCP JSON-RPC 2.0",
    endpoint: "/api/mcp",
    tools,
  });
}
