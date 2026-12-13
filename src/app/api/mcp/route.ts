import { NextRequest, NextResponse } from "next/server";

const tools = [
  { name: "inspect_schema_drift", description: "Diagnose canonical schema drift", inputSchema: { type: "object", properties: { payload: { type: "object" } }, required: ["payload"] } },
  { name: "propose_payload_patch", description: "Generate atomic JSON patch operations", inputSchema: { type: "object", properties: { payload: { type: "object" } }, required: ["payload"] } },
  { name: "execute_sandbox_verification", description: "Verify patch in an isolated sandbox", inputSchema: { type: "object", properties: { payload: { type: "object" }, patch_operations: { type: "array" } }, required: ["payload", "patch_operations"] } },
  { name: "verify_audit_proof", description: "Re-derive and verify SHA-256 proof", inputSchema: { type: "object", properties: { receipt: { type: "object" } }, required: ["receipt"] } },
];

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
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify({ tool: name, status: "accepted", arguments: body.params?.arguments ?? {} }) }],
        isError: false,
      },
    });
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
