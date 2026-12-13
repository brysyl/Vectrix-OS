import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

const baseUrl = "http://127.0.0.1:3000";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "0.0.0.0", "-p", "3000"], {
  cwd: process.cwd(),
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, PORT: "3000" },
});

let serverOutput = "";
server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(",")}}`;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/api/mcp`);
      if (response.ok) return;
    } catch {
      // Server startup is intentionally retried.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Server did not start\n${serverOutput}`);
}

async function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

async function main() {
  await waitForServer();

  const mcp = await fetch(`${baseUrl}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  const mcpData = await mcp.json();
  await assert(mcpData.result?.tools?.length === 4, "MCP tools/list did not return four tools");
  const mcpRun = await fetch(`${baseUrl}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "run_sandboxed_agent",
        arguments: {
          payload: {
            type: "charge.succeeded",
            data: { object: { id: "ch_mcp_001", amount: "42.50", currency: "usd", metadata: { order_reference: "ORD-MCP" } } },
          },
          patch_operations: [
            { op: "REPLACE", path: "/data/object/amount", value: 4250 },
            { op: "REPLACE", path: "/data/object/currency", value: "USD" },
            { op: "ADD", path: "/data/object/captured", value: true },
            { op: "RENAME", path: "/data/object/metadata/order_id", from: "/data/object/metadata/order_reference" },
          ],
        },
      },
    }),
  });
  const mcpRunData = await mcpRun.json();
  const mcpRunResult = JSON.parse(mcpRunData.result?.content?.[0]?.text || "{}");
  await assert(mcpRunResult.exit_code === 0, "MCP run_sandboxed_agent did not execute successfully");

  const discover = await fetch(`${baseUrl}/api/wellknown/discover`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  const discoverData = await discover.json();
  await assert(discoverData.connectors?.length === 4, "Wellknown discovery did not return four connectors");

  const webhook = await fetch(`${baseUrl}/api/webhook/ingest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "charge.succeeded",
      data: { object: { id: "ch_smoke_001", amount: 4250, currency: "USD", captured: true, metadata: { order_id: "ORD-SMOKE" } } },
    }),
  });
  const webhookData = await webhook.json();
  await assert(webhookData.run?.proof?.sha256, "Webhook did not generate a proof receipt");

  const proof = webhookData.run.proof;
  const { sha256, ...body } = proof;
  const derived = createHash("sha256").update(canonicalize(body)).digest("hex");
  await assert(derived === sha256, "SHA-256 proof did not re-derive");

  console.log("SMOKE PASS");
  console.log(`MCP tools: ${mcpData.result.tools.length}`);
  console.log(`MCP sandbox exit: ${mcpRunResult.exit_code}`);
  console.log(`Connectors: ${discoverData.connectors.length}`);
  console.log(`Proof: ${sha256}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    server.kill("SIGTERM");
  });
