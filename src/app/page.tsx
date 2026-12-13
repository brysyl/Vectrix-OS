"use client";

import { useEffect, useMemo, useState } from "react";
import type { AuditRun, ProofReceipt } from "@/lib/types";

const cleanCharge = {
  type: "charge.succeeded",
  data: { object: { id: "ch_clean_001", amount: 4250, currency: "USD", captured: true, metadata: { order_id: "ORD-1842" } } },
};
const mutatedCharge = {
  type: "charge.succeeded",
  data: { object: { id: "ch_mutated_001", amount: "42.50", currency: "usd", metadata: { order_reference: "ORD-1842" } } },
};

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(",")}}`;
}

async function browserSha(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalize(value)));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(value: unknown) {
  return JSON.stringify(value, null, 2);
}

function outputTail(value: string, lines = 6) {
  return value.split("\n").filter(Boolean).slice(-lines).join("\n");
}

function Badge({ children, tone = "cyan" }: { children: React.ReactNode; tone?: "cyan" | "emerald" | "rose" | "amber" }) {
  const colors = { cyan: "text-cyan border-cyan/30", emerald: "text-emerald border-emerald/30", rose: "text-rose border-rose/30", amber: "text-amber border-amber/30" };
  return <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold tracking-wider ${colors[tone]}`}>{children}</span>;
}

function Panel({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel rounded-md ${className}`}>
      {title && <div className="border-b border-slate-800 px-4 py-3 text-xs font-semibold tracking-[0.18em] text-slate-300">{title}</div>}
      {children}
    </section>
  );
}

export default function Page() {
  const [runs, setRuns] = useState<AuditRun[]>([]);
  const [active, setActive] = useState<AuditRun | null>(null);
  const [tab, setTab] = useState<"Received" | "Proposed" | "Diff">("Received");
  const [logs, setLogs] = useState<string[]>(["[BOOT] Vectrix governance kernel ready", "[SYNC] Atomic ledger connected"]);
  const [drawer, setDrawer] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");
  const [sandKey, setSandKey] = useState("");
  const [wellknownKey, setWellknownKey] = useState("");
  const [custom, setCustom] = useState('{ "type": "custom.event", "data": { "amount": "19.99", "currency": "usd" } }');
  const [autoApprove, setAutoApprove] = useState(false);
  const [proofValid, setProofValid] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const log = (line: string) => setLogs((items) => [...items.slice(-40), `[${new Date().toLocaleTimeString()}] ${line}`]);

  async function refresh() {
    const response = await fetch("/api/audit");
    const data = await response.json();
    setRuns(data.runs || []);
    if (!active && data.runs?.[0]) setActive(data.runs[0]);
  }

  useEffect(() => {
    refresh();
  }, []);

  const headers = () => ({
    "Content-Type": "application/json",
    ...(geminiKey ? { "x-session-gemini-key": geminiKey } : {}),
    ...(sandKey ? { "x-session-sandcovery-key": sandKey } : {}),
    ...(wellknownKey ? { "x-session-wellknown-key": wellknownKey } : {}),
    ...(autoApprove ? { "x-session-auto-approve": "true" } : {}),
  });

  async function ingest(payload: unknown, label: string) {
    setBusy(true);
    log(`INGEST ${label}`);
    try {
      const response = await fetch("/api/webhook/ingest", { method: "POST", headers: headers(), body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Ingest failed");
      setActive(data.run);
      log(`REASON ${data.run.risk.toUpperCase()} risk · ${data.run.drifts.length} drift(s)`);
      log(`ACT ${data.run.sandbox.sandbox_id} · ${data.run.sandbox.duration_ms}ms`);
      log(`SANDBOX ${data.run.sandbox.mode} exit=${data.run.sandbox.exit_code}`);
      if (data.run.sandbox.stdout) log(outputTail(data.run.sandbox.stdout));
      if (data.run.sandbox.stderr) log(`STDERR ${outputTail(data.run.sandbox.stderr)}`);
      if (data.run.status === "PROVEN") log(`PROVE SHA-256 receipt sealed`);
      else log("HITL operator review required");
      await refresh();
    } catch (error) {
      log(`ERROR ${error instanceof Error ? error.message : "unknown failure"}`);
    } finally {
      setBusy(false);
    }
  }

  async function discover() {
    setBusy(true);
    log("CONNECT querying Wellknown registry");
    try {
      const response = await fetch("/api/wellknown/discover", { method: "POST", headers: headers(), body: "{}" });
      const data = await response.json();
      log(`CONNECT ${data.connectors.length} connectors · ${data.latency_ms}ms · ${data.execution_mode}`);
    } finally {
      setBusy(false);
    }
  }

  async function decision(value: "approve" | "reject") {
    if (!active) return;
    setBusy(true);
    const response = await fetch("/api/audit/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ run: active, decision, approver: "operator@vectrix.local" }),
    });
    const data = await response.json();
    setActive(data.run);
    log(value === "approve" ? "PROVE operator approved · receipt sealed" : "REJECT payload rejected");
    await refresh();
    setBusy(false);
  }

  async function verifyProof(receipt: ProofReceipt) {
    const { sha256, ...body } = receipt;
    setProofValid((await browserSha(body)) === sha256);
  }

  const kpis = useMemo(() => {
    const proven = runs.filter((run) => run.status === "PROVEN").length;
    const repaired = runs.filter((run) => run.patch_operations.length > 0).length;
    const avg = runs.length ? Math.round(runs.reduce((sum, run) => sum + run.sandbox.duration_ms, 0) / runs.length) : 0;
    const approvals = runs.filter((run) => run.status === "PROVEN").length;
    return [
      ["Runs", runs.length.toString()],
      ["Auto-Repaired", repaired.toString()],
      ["Verified Proofs", proven.toString()],
      ["Avg Sandbox Time", `${avg} ms`],
      ["HITL Approval Rate", `${runs.length ? Math.round((approvals / runs.length) * 100) : 0}%`],
    ];
  }, [runs]);

  const proof = active?.proof;
  const curl = `curl -X POST ${typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}/api/webhook/ingest -H "Content-Type: application/json" -d '${JSON.stringify(mutatedCharge)}'`;

  return (
    <main className="grid-fade min-h-screen bg-obsidian pb-10">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-obsidian/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
          <div>
            <div className="text-sm font-bold tracking-[0.14em] text-white">VECTRIX OS <span className="text-cyan">//</span> AUTONOMOUS REVOPS & MCP GOVERNANCE ENGINE</div>
            <div className="mt-1 text-[10px] tracking-[0.22em] text-slate-500">REASON → CONNECT → ACT → PROVE</div>
          </div>
          <div className="flex items-center gap-3">
            <Badge tone={active?.sandbox.mode === "LIVE_SANDBOX" ? "emerald" : "amber"}>{active?.sandbox.mode || active?.execution_mode || "SIMULATION"} MODE</Badge>
            <button onClick={() => setDrawer(true)} className="rounded border border-cyan/40 px-3 py-2 text-xs text-cyan hover:bg-cyan/10">Configure Keys & Webhook</button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1600px] px-5">
        <section className="grid grid-cols-2 gap-3 py-5 md:grid-cols-5">
          {kpis.map(([label, value]) => (
            <div key={label} className="panel rounded-md px-4 py-3">
              <div className="text-[10px] tracking-wider text-slate-500">{label.toUpperCase()}</div>
              <div className="mt-1 text-xl font-semibold text-white">{value}</div>
            </div>
          ))}
        </section>

        <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Clean Charge", "valid Stripe settlement", () => ingest(cleanCharge, "Clean Charge")],
            ["Mutated Charge", "corrupted charge · HITL", () => ingest(mutatedCharge, "Mutated Charge")],
            ["Wellknown Tool Discovery", "hot-bind compliance tool", discover],
            ["Custom JSON Payload", "run inline editor", () => { try { ingest(JSON.parse(custom), "Custom JSON"); } catch { log("ERROR invalid custom JSON"); } }],
          ].map(([name, sub, action]) => (
            <button disabled={busy} key={name as string} onClick={action as () => void} className="panel group rounded-md px-4 py-3 text-left hover:border-cyan/50 disabled:opacity-50">
              <div className="text-xs font-semibold text-slate-200 group-hover:text-cyan">{name as string}</div>
              <div className="mt-1 text-[10px] text-slate-500">{sub as string}</div>
            </button>
          ))}
        </section>

        <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)_330px]">
          <aside className="space-y-4">
            <Panel title="AUDIT LEDGER">
              <div className="max-h-[330px] overflow-auto">
                {runs.map((run) => (
                  <button key={run.id} onClick={() => setActive(run)} className={`w-full border-b border-slate-800 px-4 py-3 text-left hover:bg-slate-800/50 ${active?.id === run.id ? "bg-cyan/5" : ""}`}>
                    <div className="flex items-center justify-between">
                      <span className="mono text-[10px] text-slate-300">{run.id.slice(0, 20)}</span>
                      <Badge tone={run.status === "PROVEN" ? "emerald" : run.status === "REJECTED" ? "rose" : "amber"}>{run.status}</Badge>
                    </div>
                    <div className="mt-2 text-[10px] text-slate-500">{run.source} · {new Date(run.timestamp).toLocaleTimeString()}</div>
                  </button>
                ))}
              </div>
            </Panel>
            <Panel title="REGISTRY & CONNECTORS">
              <div className="space-y-3 p-4 text-[11px]">
                {["Gemini reasoning", "Sandcovery sandbox", "Wellknown registry", "MCP gateway", "Ingest webhook"].map((item) => (
                  <div key={item} className="flex items-center justify-between"><span className="text-slate-400">{item}</span><Badge tone="emerald">HEALTHY</Badge></div>
                ))}
              </div>
            </Panel>
          </aside>

          <section className="space-y-4">
            <Panel title="AUTONOMOUS GOVERNANCE PIPELINE">
              <div className="grid grid-cols-4 gap-2 p-4">
                {["01 INGEST", "02 REASON", "03 CONNECT", "04 ACT"].map((stage, index) => (
                  <div key={stage} className={`rounded border px-2 py-3 text-center text-[10px] ${active ? "animate-pulse border-cyan/40 text-cyan" : "border-slate-800 text-slate-600"}`}>
                    <div>{stage}</div><div className="mt-2 text-[9px] text-slate-500">{["WEBHOOK", "GEMINI", "MCP", "SANDBOX"][index]}</div>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="GEMINI ROOT-CAUSE DIAGNOSIS">
              <div className="p-4">
                <div className="text-xs leading-5 text-slate-300">{active?.root_cause || "Run a scenario to begin diagnosis."}</div>
                {active && <div className="mt-3 flex gap-2"><Badge tone={active.risk === "high" ? "rose" : "amber"}>{active.risk.toUpperCase()} RISK</Badge><Badge>{active.drifts.length} DRIFT(S)</Badge></div>}
              </div>
            </Panel>
            <Panel title="JSON INSPECTOR">
              <div className="flex border-b border-slate-800">
                {(["Received", "Proposed", "Diff"] as const).map((item) => (
                  <button key={item} onClick={() => setTab(item)} className={`px-4 py-2 text-[10px] ${tab === item ? "border-b-2 border-cyan text-cyan" : "text-slate-500"}`}>{item.toUpperCase()}</button>
                ))}
              </div>
              <pre className="mono max-h-[310px] overflow-auto p-4 text-[11px] leading-5 text-slate-300">
                {tab === "Received" ? json(active?.input_payload || {}) : tab === "Proposed" ? json(active?.healed_payload || {}) : json(active?.patch_operations || [])}
              </pre>
              {active && (
                <div className="border-t border-slate-800 p-4">
                  <div className="mb-2 flex flex-wrap gap-2 text-[10px] text-slate-500">
                    <span>{active.sandbox.sandbox_id}</span>
                    <span>{active.sandbox.mode}</span>
                    <span>exit={active.sandbox.exit_code}</span>
                    <span>{active.sandbox.duration_ms}ms</span>
                  </div>
                  <pre className="mono max-h-32 overflow-auto rounded bg-black/30 p-3 text-[9px] text-emerald">{outputTail(active.sandbox.stdout) || "No stdout"}</pre>
                  {active.sandbox.stderr && <pre className="mono mt-2 max-h-20 overflow-auto rounded bg-black/30 p-3 text-[9px] text-rose">{outputTail(active.sandbox.stderr)}</pre>}
                </div>
              )}
            </Panel>
            {active?.status === "PENDING HITL" && (
              <Panel title="HUMAN APPROVAL GATE">
                <div className="p-4">
                  <div className="mb-3 flex items-center justify-between"><span className="text-xs text-slate-300">Medium/high-risk mutation paused for review</span><label className="text-[10px] text-slate-500">Auto-Approve High-Risk <input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} className="ml-2 accent-cyan" /></label></div>
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    <pre className="mono max-h-28 overflow-auto rounded bg-black/30 p-2 text-[9px] text-slate-400">{json(active.input_payload)}</pre>
                    <pre className="mono max-h-28 overflow-auto rounded bg-black/30 p-2 text-[9px] text-cyan">{json(active.patch_operations)}</pre>
                  </div>
                  <div className="mb-3 rounded border border-slate-800 bg-black/20 p-3">
                    <div className="mb-2 text-[10px] text-slate-500">{active.sandbox.sandbox_id} · {active.sandbox.mode} · exit={active.sandbox.exit_code} · {active.sandbox.duration_ms}ms</div>
                    <pre className="mono max-h-24 overflow-auto text-[9px] text-emerald">{outputTail(active.sandbox.stdout) || "No stdout"}</pre>
                    {active.sandbox.stderr && <pre className="mono mt-2 max-h-16 overflow-auto text-[9px] text-rose">{outputTail(active.sandbox.stderr)}</pre>}
                  </div>
                  <div className="flex gap-3">
                    <button disabled={busy} onClick={() => decision("approve")} className="rounded bg-emerald px-4 py-2 text-xs font-semibold text-obsidian">Approve & Commit Patch</button>
                    <button disabled={busy} onClick={() => decision("reject")} className="rounded border border-rose/40 px-4 py-2 text-xs text-rose">Reject Payload</button>
                  </div>
                </div>
              </Panel>
            )}
          </section>

          <aside className="space-y-4">
            <Panel title="EXECUTION LOG">
              <div className="mono h-[270px] overflow-auto p-4 text-[10px] leading-5 text-emerald">
                {logs.map((line, index) => <div key={index}>{line}</div>)}
              </div>
            </Panel>
            <Panel title="CRYPTOGRAPHIC PROOF RECEIPT">
              <div className="p-4">
                {proof ? (
                  <>
                    <div className="text-[10px] text-slate-500">SHA-256</div>
                    <div className="mono mt-1 break-all text-[10px] text-cyan">{proof.sha256}</div>
                    <button onClick={() => verifyProof(proof)} className="mt-3 text-xs text-emerald">{proofValid === null ? "VERIFY LOCALLY" : proofValid ? "PROOF VERIFIED ✓" : "PROOF INVALID ✕"}</button>
                    <pre className="mono mt-3 max-h-[180px] overflow-auto rounded bg-black/30 p-3 text-[9px] text-slate-400">{json(proof)}</pre>
                    <div className="mt-3 flex gap-2">
                      <button onClick={() => navigator.clipboard.writeText(json(proof))} className="rounded border border-slate-700 px-3 py-2 text-[10px]">Copy Proof JSON</button>
                      <button onClick={() => {
                        const url = URL.createObjectURL(new Blob([json(proof)], { type: "application/json" }));
                        const anchor = document.createElement("a"); anchor.href = url; anchor.download = `vectrix-proof-${active?.id}.json`; anchor.click(); URL.revokeObjectURL(url);
                      }} className="rounded border border-slate-700 px-3 py-2 text-[10px]">Download Certificate</button>
                    </div>
                  </>
                ) : <div className="text-xs text-slate-600">No proof receipt. Approve or run a low-risk payload.</div>}
              </div>
            </Panel>
          </aside>
        </div>

        <section className="mt-4">
          <Panel title="CUSTOM JSON PAYLOAD">
            <textarea value={custom} onChange={(e) => setCustom(e.target.value)} className="mono h-32 w-full resize-y bg-transparent p-4 text-xs text-slate-300 outline-none" />
          </Panel>
        </section>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onMouseDown={() => setDrawer(false)}>
          <aside onMouseDown={(e) => e.stopPropagation()} className="h-full w-full max-w-md border-l border-slate-700 bg-panel p-6 shadow-2xl">
            <div className="flex items-center justify-between"><h2 className="text-sm font-semibold tracking-wider">CONFIGURE KEYS & WEBHOOK</h2><button onClick={() => setDrawer(false)} className="text-slate-500">×</button></div>
            <p className="mt-2 text-xs leading-5 text-slate-500">Session keys override environment variables for this browser session. Values are masked and never stored by Vectrix OS.</p>
            <div className="mt-6 space-y-4">
              {[
                ["Gemini", geminiKey, setGeminiKey],
                ["Sandcovery", sandKey, setSandKey],
                ["Wellknown", wellknownKey, setWellknownKey],
              ].map(([label, value, setter]) => (
                <label key={label as string} className="block text-[10px] tracking-wider text-slate-500">{(label as string).toUpperCase()} SESSION KEY
                  <input type="password" value={value as string} onChange={(e) => (setter as (v: string) => void)(e.target.value)} className="mt-2 w-full rounded border border-slate-700 bg-obsidian px-3 py-2 text-xs text-white" />
                </label>
              ))}
            </div>
            <div className="mt-6 text-[10px] tracking-wider text-slate-500">COPYABLE WEBHOOK CURL</div>
            <pre className="mono mt-2 max-h-52 overflow-auto rounded border border-slate-800 bg-black/40 p-3 text-[9px] text-cyan">{curl}</pre>
            <button onClick={() => navigator.clipboard.writeText(curl)} className="mt-3 rounded border border-cyan/40 px-3 py-2 text-xs text-cyan">Copy curl command</button>
          </aside>
        </div>
      )}
    </main>
  );
}
