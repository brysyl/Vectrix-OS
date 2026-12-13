export type ExecutionMode = "LIVE" | "SIMULATION";
export type SandboxMode = "LIVE_SANDBOX" | "ISOLATED_WORKER";
export type RunStatus = "PROVEN" | "PENDING HITL" | "REJECTED";
export type PatchOp = {
  op: "REPLACE" | "ADD" | "REMOVE" | "RENAME";
  path: string;
  value?: unknown;
  from?: string;
};
export type Drift = {
  field_path: string;
  violation_type: string;
  severity: "low" | "medium" | "high";
  confidence: number;
};
export type ProofReceipt = {
  input_payload: unknown;
  healed_payload: unknown;
  patch_operations: PatchOp[];
  sandbox_id: string;
  execution_mode: ExecutionMode;
  run_record: unknown;
  sandbox_result: unknown;
  approval_decision: string;
  approver: string;
  timestamp: string;
  sha256: string;
};
export type AuditRun = {
  id: string;
  timestamp: string;
  source: string;
  status: RunStatus;
  execution_mode: ExecutionMode;
  input_payload: unknown;
  healed_payload: unknown;
  patch_operations: PatchOp[];
  drifts: Drift[];
  root_cause: string;
  risk: "low" | "medium" | "high";
  sandbox: {
    sandbox_id: string;
    duration_ms: number;
    exit_code: number;
    stdout: string;
    stderr: string;
    provider: string;
    mode: SandboxMode;
    provider_error?: string;
    cleanup_error?: string;
  };
  proof?: ProofReceipt;
};
