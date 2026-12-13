import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import type { PatchOp, SandboxMode } from "./types";

export type SandboxRunResult = {
  sandbox_id: string;
  duration_ms: number;
  exit_code: number;
  stdout: string;
  stderr: string;
  provider: string;
  mode: SandboxMode;
  healed_payload?: unknown;
  provider_error?: string;
  cleanup_error?: string;
};

type RunnerOptions = {
  inputPayload: unknown;
  patchOperations: PatchOp[];
  sandcoveryKey?: string;
  timeoutMs?: number;
  outputLimit?: number;
};

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_OUTPUT_LIMIT = 64 * 1024;
const RESULT_MARKER = "__VECTRIX_RESULT__";

function agentScript(inputPayload: unknown, patchOperations: PatchOp[]): string {
  const inputJson = JSON.stringify(inputPayload);
  const patchJson = JSON.stringify(patchOperations);
  return `
"use strict";
const input = JSON.parse(${JSON.stringify(inputJson)});
const patch = JSON.parse(${JSON.stringify(patchJson)});
const output = JSON.parse(JSON.stringify(input));
const step = (tag, message) => console.log("[" + tag + "] " + message);
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const resolve = (jsonPath) => {
  if (typeof jsonPath !== "string" || !jsonPath.startsWith("/")) throw new Error("Invalid patch path: " + jsonPath);
  const segments = jsonPath.replace(/^\\//, "").split("/").filter(Boolean);
  if (!segments.length) throw new Error("Patch path cannot be empty");
  const key = segments.pop();
  if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Unsafe patch path");
  let parent = output;
  for (const segment of segments) {
    if (["__proto__", "constructor", "prototype"].includes(segment)) throw new Error("Unsafe patch path");
    if (!isRecord(parent[segment])) throw new Error("Invalid patch path: " + jsonPath);
    parent = parent[segment];
  }
  return { parent, key };
};

step("SANDBOX", "Parsing event payload");
assert(isRecord(input), "Incoming payload must be a JSON object");
assert(typeof input.type === "string" && input.type.length > 0, "Incoming payload requires a type");
assert(isRecord(input.data), "Incoming payload requires data object");
step("AGENT", "Validating webhook schema assertions");
step("ASSERT", "payload object, event type, and data object are valid");

for (const operation of patch) {
  assert(isRecord(operation), "Patch operation must be an object");
  assert(["REPLACE", "ADD", "REMOVE", "RENAME"].includes(operation.op), "Unsupported patch operation");
  assert(typeof operation.path === "string", "Patch operation requires path");
  step("AGENT", "Applying " + operation.op + " at " + operation.path);
  const target = resolve(operation.path);
  if (operation.op === "REMOVE") {
    delete target.parent[target.key];
  } else if (operation.op === "RENAME") {
    assert(typeof operation.from === "string", "RENAME requires from path");
    const source = resolve(operation.from);
    target.parent[target.key] = source.parent[source.key];
    delete source.parent[source.key];
  } else {
    target.parent[target.key] = operation.value;
  }
}

const charge = isRecord(output.data.object) ? output.data.object : output.data;
assert(isRecord(charge), "Canonical charge object is missing");
step("ASSERT", "Patch operations applied in isolated memory");
assert(typeof charge.amount === "number" && Number.isFinite(charge.amount) && charge.amount >= 0, "amount must be a non-negative number");
assert(typeof charge.currency === "string" && /^[A-Z]{3}$/.test(charge.currency), "currency must be a three-letter uppercase code");
assert(typeof charge.captured === "boolean", "captured must be boolean");
assert(typeof charge.id === "string" || isRecord(charge.metadata), "charge identity or metadata is required");
if (isRecord(charge.metadata) && "order_reference" in charge.metadata) {
  throw new Error("Deprecated order_reference key remains");
}
step("ASSERT", "Currency, amount, required fields, and compliance invariants passed");
step("SANDBOX", "Validation complete");
console.log("${RESULT_MARKER}" + JSON.stringify({ healed_payload: output, assertions: ["schema", "types", "currency", "amount", "compliance"] }));
`;
}

function appendLimited(target: string[], value: string, limit: number): void {
  const current = target.join("");
  const combined = current + value;
  target.splice(0, target.length, combined.length > limit ? `...[truncated]${combined.slice(-limit)}` : combined);
}

function parseWorkerResult(stdout: string): unknown {
  const markerLine = stdout.split("\n").find((line) => line.startsWith(RESULT_MARKER));
  if (!markerLine) throw new Error("Worker did not emit a structured result");
  return JSON.parse(markerLine.slice(RESULT_MARKER.length));
}

async function runIsolatedWorker(
  inputPayload: unknown,
  patchOperations: PatchOp[],
  timeoutMs: number,
  outputLimit: number,
): Promise<SandboxRunResult> {
  const started = Date.now();
  const sandboxId = `sbx_worker_${randomUUID()}`;
  let tempDir = "";
  const stdout: string[] = [];
  const stderr: string[] = [];
  let exitCode = 0;
  let healedPayload: unknown;

  try {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "vectrix-worker-"));
    const scriptPath = path.join(tempDir, "agent-worker.cjs");
    const script = agentScript(inputPayload, patchOperations);
    await fs.writeFile(scriptPath, script, "utf8");
    const workerScript = await fs.readFile(scriptPath, "utf8");
    const context = vm.createContext({
      console: {
        log: (...args: unknown[]) => appendLimited(stdout, `${args.map(String).join(" ")}\n`, outputLimit),
        error: (...args: unknown[]) => appendLimited(stderr, `${args.map(String).join(" ")}\n`, outputLimit),
      },
    });
    try {
      vm.runInContext(workerScript, context, { timeout: timeoutMs, filename: scriptPath });
      const parsed = parseWorkerResult(stdout.join("")) as { healed_payload?: unknown };
      healedPayload = parsed.healed_payload;
    } catch (error) {
      exitCode = 1;
      appendLimited(stderr, `${error instanceof Error ? error.message : "Worker execution failed"}\n`, outputLimit);
    }
  } catch (error) {
    exitCode = 1;
    appendLimited(stderr, `${error instanceof Error ? error.message : "Worker setup failed"}\n`, outputLimit);
  } finally {
    if (tempDir) {
      try {
        await fs.rm(tempDir, { recursive: true, force: true });
      } catch (error) {
        appendLimited(stderr, `Temporary directory cleanup failed: ${error instanceof Error ? error.message : "unknown"}\n`, outputLimit);
      }
    }
  }

  return {
    sandbox_id: sandboxId,
    duration_ms: Date.now() - started,
    exit_code: exitCode,
    stdout: stdout.join(""),
    stderr: stderr.join(""),
    provider: "vm-worker",
    mode: "ISOLATED_WORKER",
    healed_payload: healedPayload,
  };
}

function parseExternalOutput(output: unknown): { healedPayload?: unknown; stdout: string } {
  if (typeof output !== "string") {
    if (typeof output === "object" && output !== null) {
      const record = output as { healed_payload?: unknown };
      return { healedPayload: record.healed_payload, stdout: JSON.stringify(output) };
    }
    return { stdout: String(output ?? "") };
  }
  const markerLine = output.split("\n").find((line) => line.startsWith(RESULT_MARKER));
  if (!markerLine) return { stdout: output };
  try {
    const parsed = JSON.parse(markerLine.slice(RESULT_MARKER.length)) as { healed_payload?: unknown };
    return { healedPayload: parsed.healed_payload, stdout: output };
  } catch {
    return { stdout: output };
  }
}

async function runSandcovery(
  inputPayload: unknown,
  patchOperations: PatchOp[],
  key: string,
  timeoutMs: number,
): Promise<SandboxRunResult> {
  const started = Date.now();
  const apiUrl = (process.env.SANDCOVERY_API_URL || "https://www.sandcovery.com/api/v1/sandboxes").replace(/\/+$/, "");
  const ttlSeconds = Math.max(1, Number.parseInt(process.env.SANDCOVERY_TTL_SECONDS || "300", 10) || 300);
  const script = agentScript(inputPayload, patchOperations);
  let sandboxId = "";
  let cleanupError: string | undefined;

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Idempotency-Key": `vectrix-${randomUUID()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        slug: "vectrix-os-agent",
        ttl_seconds: ttlSeconds,
        script,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Sandcovery ${response.status}`);
    const result = await response.json() as Record<string, unknown>;
    sandboxId = String(result.sandbox_id || result.id || (result.sandbox as { id?: string } | undefined)?.id || "");
    const rawOutput = result.stdout ?? result.output ?? "";
    const parsedOutput = parseExternalOutput(rawOutput);
    const exitCode = typeof result.exit_code === "number" ? result.exit_code : 0;
    const stderr = typeof result.stderr === "string" ? result.stderr : "";

    if (sandboxId) {
      try {
        const cleanup = await fetch(`${apiUrl}/${encodeURIComponent(sandboxId)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!cleanup.ok) cleanupError = `Sandbox cleanup ${cleanup.status}`;
      } catch (error) {
        cleanupError = error instanceof Error ? error.message : "Sandbox cleanup failed";
      }
    } else {
      cleanupError = "Sandcovery response did not include a sandbox id";
    }

    return {
      sandbox_id: sandboxId || `sbx_live_${Date.now()}`,
      duration_ms: typeof result.duration_ms === "number" ? result.duration_ms : Date.now() - started,
      exit_code: exitCode,
      stdout: parsedOutput.stdout,
      stderr,
      provider: "sandcovery",
      mode: "LIVE_SANDBOX",
      healed_payload: parsedOutput.healedPayload,
      ...(cleanupError ? { cleanup_error: cleanupError } : {}),
    };
  } catch (error) {
    throw error instanceof Error ? error : new Error("Sandcovery unavailable");
  }
}

export async function runSandboxedAgent(options: RunnerOptions): Promise<SandboxRunResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const outputLimit = options.outputLimit ?? DEFAULT_OUTPUT_LIMIT;
  const key = options.sandcoveryKey || process.env.SANDCOVERY_API_KEY;

  if (key) {
    try {
      return await runSandcovery(options.inputPayload, options.patchOperations, key, timeoutMs);
    } catch (error) {
      const fallback = await runIsolatedWorker(options.inputPayload, options.patchOperations, timeoutMs, outputLimit);
      return {
        ...fallback,
        provider_error: error instanceof Error ? error.message : "Sandcovery unavailable",
      };
    }
  }

  return runIsolatedWorker(options.inputPayload, options.patchOperations, timeoutMs, outputLimit);
}
