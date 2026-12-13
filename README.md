# Vectrix OS

**Autonomous RevOps & Self-Healing MCP Governance Engine**

Vectrix OS implements `Reason -> Connect -> Act -> Prove` for live RevOps webhooks. It diagnoses schema drift, proposes atomic JSON patches, verifies transformations in an isolated sandbox, enforces a Human-in-the-Loop gate, and seals completed runs with a canonical SHA-256 receipt.

## Architecture

```text
External Webhooks / curl
        |
        v
POST /api/webhook/ingest
        |
        v
01 REASON ---- Google Gemini 2.5 Flash
  |             (structured JSON)
  |             fallback: deterministic healer
  v
02 CONNECT --- Wellknown MCP Registry
  |             Native MCP /api/mcp
  v
03 ACT ------- Sandcovery ephemeral sandbox
  |             fallback: local child-process verifier
  v
04 PROVE ----- HITL approval + canonical SHA-256
                server ledger + browser re-verification
```

The control room is a Next.js App Router client. API routes run on the server and persist to `data/audit-ledger.json` using atomic temporary-file writes.

## Stack

- Next.js 15 App Router + React 19
- TypeScript (strict mode)
- Tailwind CSS
- Server-side JSON atomic ledger (zero database dependency)
- Google Gemini REST API
- Native MCP JSON-RPC 2.0 gateway
- Wellknown MCP discovery
- Sandcovery REST API
- Web Crypto SHA-256

## Codespaces Quickstart

```bash
npm install
cp .env.example .env.local
npm run dev
```

The development server binds to `0.0.0.0:3000`. Open the forwarded port in Codespaces. API keys are optional: no-key execution uses deterministic local fallback mode.

Environment variables:

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Gemini structured diagnosis |
| `SANDCOVERY_API_KEY` | Ephemeral sandbox execution |
| `WELLKNOWN_MCP_URL` | MCP endpoint; defaults to `https://wellknownhq.com/mcp` |
| `WELLKNOWN_API_KEY` | Optional registry authorization |
| `PORT` | Port, default `3000` |

Browser session overrides are accepted through `x-session-gemini-key`, `x-session-sandcovery-key`, and `x-session-wellknown-key`.

## Demo Scenarios

1. **Clean Charge** - valid Stripe settlement; low-risk auto-proof.
2. **Mutated Charge** - string amount, lowercase currency, missing captured field, and legacy metadata key; high-risk HITL gate.
3. **Wellknown Tool Discovery** - discovers and hot-binds registry connectors.
4. **Custom JSON** - paste arbitrary JSON into the inline editor.

For a public webhook:

```bash
curl -X POST http://localhost:3000/api/webhook/ingest \
  -H 'Content-Type: application/json' \
  -d '{"type":"charge.succeeded","data":{"object":{"amount":"42.50","currency":"usd","metadata":{"order_reference":"ORD-1842"}}}}'
```

## API Surface

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/orchestrate` | POST | Gemini diagnosis with deterministic fallback |
| `/api/mcp` | GET/POST | MCP discovery and JSON-RPC tool gateway |
| `/api/wellknown/discover` | GET/POST | Registry discovery and health |
| `/api/sandcovery/execute` | POST | Sandbox verification with local fallback |
| `/api/webhook/ingest` | POST/OPTIONS | CORS-enabled public ingestion |
| `/api/audit` | GET | Persisted audit runs |
| `/api/audit/approve` | POST | Approve/reject HITL decision |

## MCP Tool Schema

Native MCP requests use JSON-RPC 2.0:

```json
{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}
```

Exposed tools:

| Tool | Input |
|---|---|
| `inspect_schema_drift` | `{ "payload": object }` |
| `propose_payload_patch` | `{ "payload": object }` |
| `execute_sandbox_verification` | `{ "payload": object, "patch_operations": array }` |
| `verify_audit_proof` | `{ "receipt": object }` |

Call with `method: "tools/call"` and `params: { "name": "...", "arguments": {...} }`.

## Proof Receipt

The proof body is canonicalized by recursively sorting object keys. SHA-256 is derived over:

```text
input_payload
healed_payload
patch_operations
sandbox_id
execution_mode
approver
timestamp
```

The browser independently re-derives the digest with `crypto.subtle.digest("SHA-256", ...)`.

## Verification

```bash
npm run typecheck
npm run test:smoke
npm run build
```

`test:smoke` boots the Next.js server, checks MCP tools/list, Wellknown discovery, webhook ingestion, and SHA-256 proof generation.

## BoxLite Container Deployment

BoxLite uses the same Node 22 runtime and port:

```bash
npm install
npm run build
PORT=3000 npm run start
```

Expose TCP 3000 through the BoxLite route. For a 1 vCPU / 1 GiB container, the deterministic fallback remains fully functional without external provider credentials.
