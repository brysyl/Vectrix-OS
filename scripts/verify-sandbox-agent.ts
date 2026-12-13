import { createProof } from "../src/lib/proof";
import { runSandboxedAgent } from "../src/lib/sandbox-runner";

const inputPayload = {
  type: "charge.succeeded",
  data: {
    object: {
      id: "ch_verify_001",
      amount: "42.50",
      currency: "usd",
      metadata: { order_reference: "ORD-VERIFY" },
    },
  },
};

const patchOperations = [
  { op: "REPLACE" as const, path: "/data/object/amount", value: 4250 },
  { op: "REPLACE" as const, path: "/data/object/currency", value: "USD" },
  { op: "ADD" as const, path: "/data/object/captured", value: true },
  {
    op: "RENAME" as const,
    path: "/data/object/metadata/order_id",
    from: "/data/object/metadata/order_reference",
  },
];

async function main() {
  const sandbox = await runSandboxedAgent({ inputPayload, patchOperations });
  const timestamp = new Date().toISOString();
  const runRecord = {
    id: "verify-sandbox-agent",
    timestamp,
    source: inputPayload.type,
    status: "PROVEN",
    execution_mode: "SIMULATION",
  };
  const proof = await createProof({
    input_payload: inputPayload,
    healed_payload: sandbox.healed_payload,
    patch_operations: patchOperations,
    sandbox_id: sandbox.sandbox_id,
    execution_mode: "SIMULATION",
    run_record: runRecord,
    sandbox_result: sandbox,
    approval_decision: "verification",
    approver: "codespaces-verifier",
    timestamp,
  });

  console.log(`sandboxId=${sandbox.sandbox_id}`);
  console.log(`exitCode=${sandbox.exit_code}`);
  console.log(`sha256=${proof.sha256}`);
  if (sandbox.exit_code !== 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
