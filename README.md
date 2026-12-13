# 🛡️ VECTRIX OS

### Autonomous RevOps & Self-Healing MCP Governance Engine

[![Agent Stack 48](https://img.shields.io/badge/Hackathon-Agent%20Stack%2048-06B6D4?style=for-the-badge)](https://lablab.build)
[![Architecture](https://img.shields.io/badge/Loop-Reason%20%E2%86%92%20Connect%20%E2%86%92%20Act%20%E2%86%92%20Prove-10B981?style=for-the-badge)](#architecture-reason--connect--act--prove)
[![MCP Ready](https://img.shields.io/badge/Protocol-Model%20Context%20Protocol%20(MCP)-8B5CF6?style=for-the-badge)](#mcp-server--tool-manifest)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)](LICENSE)

> **When enterprise billing and CRM webhooks silently mutate mid-flight, revenue pipelines break. Vectrix OS detects schema drift in real time, synthesizes deterministic repairs via Gemini, verifies patches inside isolated Sandcovery microVM sandboxes, enforces Human-in-the-Loop (HITL) governance, and seals every healed transaction with a verifiable SHA-256 cryptographic audit proof.**

---

## 🎯 The Problem

Modern Revenue Operations (RevOps) stacks depend on tightly coupled event pipelines connecting **Stripe, HubSpot, Salesforce, billing engines, and internal ledgers**. When an upstream provider introduces an unannounced API version bump, renames a metadata key, alters currency formatting, or changes a numeric type to a string:

1. **Silent Pipeline Failures:** Downstream CRM deals fail to close, ledger reconciliations stall, and finance teams lose visibility into thousands of dollars of active revenue.
2. **Unsafe Auto-Remediation:** Letting an LLM blindly rewrite live financial payloads in production without sandbox testing or human oversight creates severe compliance and data-corruption risks.
3. **Zero Auditability:** Traditional webhook retries leave no cryptographic trail proving what arrived, how it was transformed, who approved it, and whether the healed payload passed deterministic validation.

-----

## ⚡ The Solution: Vectrix OS

**Vectrix OS** acts as an autonomous, self-healing governance layer sitting between external webhook producers and internal RevOps systems—built around the **`Reason → Connect → Act → Prove`** execution loop:

* **01 · REASON (Gemini Core):** Diagnoses incoming webhook anomalies, maps field/type/schema drifts against canonical contracts, computes a confidence & risk score, and generates atomic JSON patch operations (`REPLACE`, `ADD`, `REMOVE`, `RENAME`).
* **02 · CONNECT (Wellknown MCP Registry & Native MCP Gateway):** Discovers, verifies, and hot-binds external tools via **Wellknown MCP** while exposing Vectrix OS's own governance capabilities over a standard **Model Context Protocol (MCP)** endpoint (`/api/mcp`).
* **03 · ACT (Sandcovery Ephemeral Sandbox):** Spins up an isolated **Sandcovery** microVM sandbox per incident, executes deterministic Python/Node transformation and assertion checks against the patched payload, captures stdout/stderr + exit code, and destroys the sandbox immediately.
* **04 · PROVE (Human+Tech HITL Gate & SHA-256 Audit Ledger):** Pauses high-risk financial mutations at an interactive **Human Approval Gate** with side-by-side JSON diff inspection, then computes a canonical **SHA-256 Execution Proof Receipt** independently verifiable in the browser via Web Crypto API.

-----

## 🏗️ Architecture (`Reason → Connect → Act → Prove`)

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                     EXTERNAL REVOPS PRODUCERS / JUDGES                       │
│         Stripe Webhooks  │  HubSpot Events  │  Live /api/webhook/ingest      │
└──────────────────────────────────────┬───────────────────────────────────────┘
                                       │ POST JSON Payload
                                       ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                        VECTRIX OS CONTROL CENTER                             │
│                                                                              │
│  ┌─────────────────────┐      ┌───────────────────────────────────────────┐  │
│  │  01 · REASON        │      │  02 · CONNECT                             │  │
│  │  Google Gemini API  │─────▶│  • Wellknown MCP Discovery & Hot-Binding  │  │
│  │  • Drift Detection  │      │  • Native MCP JSON-RPC Server (/api/mcp)  │  │
│  │  • Patch Synthesis  │      └─────────────────────┬─────────────────────┘  │
│  │  • Risk Scoring     │                            │                        │
│  └─────────────────────┘                            ▼                        │
│                               ┌───────────────────────────────────────────┐  │
│  ┌─────────────────────┐      │  03 · ACT                                 │  │
│  │  04 · PROVE         │      │  Sandcovery Isolated MicroVM Sandbox      │  │
│  │  • Human+Tech HITL  │◀─────│  • Ephemeral Container Spin-Up            │  │
│  │    Diff Approval    │      │  • Isolated Schema & Type Assertion Run   │  │
│  │  • Web Crypto       │      │  • Capture stdout/stderr + Exit Code      │  │
│  │    SHA-256 Receipt  │      └───────────────────────────────────────────┘  │
│  └─────────────────────┘                                                     │
└──────────────────────────────────────────────────────────────────────────────┘

```

-----


## 🏆 Ecosystem & Sponsor Integrations
| Integration | Role in Vectrix OS | Implementation Highlights |
|---|---|---|
| Google Gemini API | Autonomous Reasoning Engine | Structured JSON diagnosis of malformed payloads, root-cause explanation, confidence scoring, and atomic patch generation (gemini-2.5-flash). |
| Sandcovery | Isolated Execution Sandbox | Ephemeral sandbox provisioning (sandcovery/2x4), isolated schema-transformation verification, execution telemetry (ms), and automatic teardown. |
| Wellknown MCP | Agent & Tool Discovery | Live MCP server/tool discovery, latency health checks, and dynamic hot-binding of compliance & RevOps connectors (audit_gdpr_compliance, sync_stripe_ledger). |
| Human+Tech Governance | Human Agency & Oversight | Interactive HITL Approval Gate with side-by-side Received → Proposed diff viewer, risk thresholds, and explicit human approval/rejection tracking. |
| BoxLite Cloud | Container Runtime | Lightweight, portable deployment target (Shoebox 1 vCPU / 1 GiB RAM) with public HTTPS preview routing. |

----
## ✨ Key Features
 * 30-Second Interactive Demo Scenarios:
   * Clean Charge: Runs a valid Stripe charge.succeeded settlement straight through verification and cryptographic sealing.
   * Mutated Charge (Self-Heal Demo): Injects a multi-drift Stripe payload (stringified decimal amount "42.50" instead of minor integer units 4250, lowercase currency "usd", missing captured boolean, legacy order_reference metadata key) and heals it end-to-end.
   * Wellknown Tool Discovery: Queries the Wellknown registry to discover, verify, and hot-bind new MCP tools into the live agent graph.
   * Custom JSON Payload Editor & Public Webhook: Paste any custom broken JSON in the UI or POST directly to /api/webhook/ingest via curl.
 * Dual-Mode Execution (LIVE + Deterministic Fallback):
   * Automatically activates LIVE MODE when GEMINI_API_KEY, SANDCOVERY_API_KEY, or WELLKNOWN_API_KEY are configured via environment variables or session headers.
   * Falls back seamlessly to a deterministic local reasoning and verification engine (SIMULATION MODE) if keys are omitted, guaranteeing zero broken demos.
 * Verifiable SHA-256 Audit Certificates:
   * Every completed run hashes the canonicalized JSON (input_payload, proposed_patch, sandbox_output, execution_mode, approver, timestamp) using SHA-256 and re-derives the digest client-side (crypto.subtle.digest) to verify tamper-free integrity.
   * One-click Copy Proof JSON and Download Audit Certificate (.json).

----

## 🛠️ Tech Stack
 * Frontend & Full-Stack Runtime: Next.js (App Router), React, TypeScript, Tailwind CSS
 * Typography & Design System: Cyber-Executive Dark UI (#090D16 obsidian slate, #06B6D4 cyan, #10B981 emerald, #F43F5E rose, JetBrains Mono + Inter)
 * AI & Tooling: Google Gemini REST API (generativelanguage.googleapis.com), Model Context Protocol (MCP JSON-RPC 2.0), Wellknown MCP Registry, Sandcovery Sandbox API
 * Cryptography & Persistence: Web Crypto API (SHA-256), Atomic Server Ledger + Client Session Sync

----


## 🚀 Quickstart (Local, GitHub Codespaces, or BoxLite)
1. Clone the Repository
git clone https://github.com/brysyl/Vectrix-os.git
cd vectrix-os

3. Install Dependencies
npm install

4. Configure Environment Variables
Copy .env.example to .env.local and add your API keys (optional—Vectrix OS runs in deterministic fallback mode even without keys, and switches automatically to LIVE mode when keys are present):
cp .env.example .env.local

# Google AI Studio (Gemini Reasoning Engine)
GEMINI_API_KEY=your_gemini_api_key

# Sandcovery (Isolated Ephemeral Execution Sandboxes)
SANDCOVERY_API_KEY=your_sandcovery_api_key

# Wellknown MCP Registry & Discovery
WELLKNOWN_MCP_URL=https://wellknownhq.com/mcp
WELLKNOWN_API_KEY=your_wellknown_api_key

# Server Binding
PORT=3000

4. Start the Server
# Development mode (GitHub Codespaces / Local)
npm run dev

# Production build (BoxLite Shoebox / Cloud Container)
NODE_OPTIONS="--max-old-space-size=768" npm run build
HOSTNAME=0.0.0.0 PORT=3000 npm run start

Open http://localhost:3000 (or your forwarded Codespaces / BoxLite HTTPS URL).

----

## 🔌 API & MCP Reference
Public Webhook Ingestion (POST /api/webhook/ingest)
Send any live or mutated JSON payload directly into Vectrix OS from curl, Postman, or an external webhook emitter:
curl -X POST http://localhost:3000/api/webhook/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "id": "evt_live_drift_001",
    "type": "charge.succeeded",
    "api_version": "2024-06-20",
    "data": {
      "object": {
        "id": "ch_9928174",
        "amount": "14500.00",
        "currency": "usd",
        "metadata": {
          "order_reference": "ORD-88412"
        }
      }
    }
  }'

Native MCP Server (POST /api/mcp)
Vectrix OS exposes governance tools over Model Context Protocol (MCP) so external orchestrators and agents can invoke schema healing programmatically:
| MCP Tool Name | Description |
|---|---|
| inspect_schema_drift | Analyzes a raw webhook payload against target RevOps schemas and returns field-level drift diagnostics. |
| propose_payload_patch | Synthesizes deterministic JSON patch operations (REPLACE, ADD, REMOVE, RENAME) with risk scoring. |
| execute_sandbox_verification | Runs the proposed transformation inside an isolated Sandcovery sandbox and returns exit status & stdout. |
| verify_audit_proof | Re-computes and validates the canonical SHA-256 digest of a sealed Vectrix OS execution receipt. |

-----
-----

## 📄 License
Built by Bright Sylvester (Founder & Lead Systems Architect, SparkleNET) for Agent Stack 48. Released under the MIT License.
