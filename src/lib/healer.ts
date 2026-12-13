import type { AuditRun, PatchOp } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function deterministicHeal(input: unknown): Pick<AuditRun, "healed_payload" | "patch_operations" | "drifts" | "root_cause" | "risk"> {
  if (!isRecord(input)) {
    return {
      healed_payload: input,
      patch_operations: [],
      drifts: [],
      root_cause: "The incoming event is not a JSON object and cannot be governed.",
      risk: "high",
    };
  }
  const root = input;
  const data = isRecord(root.data) ? root.data : root;
  const chargePath = isRecord(data.object) ? "/data/object" : isRecord(root.data) ? "/data" : "";
  const patches: PatchOp[] = [];
  const drifts: AuditRun["drifts"] = [];
  const healed = structuredClone(input) as Record<string, unknown>;
  const target = isRecord(healed.data) ? healed.data : healed;
  const charge = isRecord(target.object) ? target.object : target;

  if (typeof charge.amount === "string") {
    const amount = Number(charge.amount);
    if (Number.isFinite(amount)) {
      patches.push({ op: "REPLACE", path: `${chargePath}/amount`, value: Math.round(amount * 100) });
      charge.amount = Math.round(amount * 100);
      drifts.push({ field_path: "data.object.amount", violation_type: "type_mismatch", severity: "high", confidence: 0.99 });
    }
  }
  if (typeof charge.currency === "string" && charge.currency !== charge.currency.toUpperCase()) {
    patches.push({ op: "REPLACE", path: `${chargePath}/currency`, value: charge.currency.toUpperCase() });
    charge.currency = charge.currency.toUpperCase();
    drifts.push({ field_path: "data.object.currency", violation_type: "format_drift", severity: "medium", confidence: 0.98 });
  }
  if (typeof charge.captured !== "boolean") {
    patches.push({ op: "ADD", path: `${chargePath}/captured`, value: true });
    charge.captured = true;
    drifts.push({ field_path: "data.object.captured", violation_type: "missing_required_field", severity: "medium", confidence: 0.96 });
  }
  const metadata = isRecord(charge.metadata) ? charge.metadata : {};
  if ("order_reference" in metadata) {
    patches.push({
      op: "RENAME",
      path: `${chargePath}/metadata/order_id`,
      from: `${chargePath}/metadata/order_reference`,
      value: "order_id",
    });
    metadata.order_id = metadata.order_reference;
    delete metadata.order_reference;
    drifts.push({ field_path: "data.object.metadata.order_reference", violation_type: "deprecated_key", severity: "low", confidence: 0.93 });
  }

  return {
    healed_payload: healed,
    patch_operations: patches,
    drifts,
    root_cause: drifts.length
      ? `Canonical contract drift detected across ${drifts.length} field(s). Deterministic normalization restored Stripe-compatible types, formatting, required fields, and metadata keys.`
      : "Payload already conforms to the canonical schema. No mutation was required.",
    risk: drifts.some((d) => d.severity === "high") ? "high" : drifts.length ? "medium" : "low",
  };
}
