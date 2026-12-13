import { NextRequest, NextResponse } from "next/server";
import { deterministicHeal } from "@/lib/healer";
import { resolveKey } from "@/lib/provider";
import type { AuditRun, Drift, PatchOp } from "@/lib/types";

type GeminiResult = {
  drifts: Drift[];
  root_cause: string;
  patch_operations: PatchOp[];
  risk: "low" | "medium" | "high";
};

export async function POST(request: NextRequest) {
  const input = await request.json();
  const key = resolveKey(request, "gemini");
  const fallback = deterministicHeal(input);
  let result: GeminiResult = {
    drifts: fallback.drifts,
    root_cause: fallback.root_cause,
    patch_operations: fallback.patch_operations,
    risk: fallback.risk,
  };
  let mode: AuditRun["execution_mode"] = "SIMULATION";

  if (key) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `Diagnose this RevOps webhook against canonical Stripe/HubSpot schemas. Return strict JSON only. Payload: ${JSON.stringify(input)}` }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: {
                type: "object",
                properties: {
                  drifts: { type: "array", items: { type: "object" } },
                  root_cause: { type: "string" },
                  patch_operations: { type: "array", items: { type: "object" } },
                  risk: { type: "string", enum: ["low", "medium", "high"] },
                },
                required: ["drifts", "root_cause", "patch_operations", "risk"],
              },
            },
          }),
          signal: controller.signal,
        },
      );
      clearTimeout(timeout);
      if (!response.ok) throw new Error(`Gemini ${response.status}`);
      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text !== "string") throw new Error("Gemini returned no text");
      const parsed = JSON.parse(text) as GeminiResult;
      result = parsed;
      mode = "LIVE";
    } catch {
      result = {
        drifts: fallback.drifts,
        root_cause: `${fallback.root_cause} Gemini timeout or unavailable; deterministic fallback engaged.`,
        patch_operations: fallback.patch_operations,
        risk: fallback.risk,
      };
    }
  }

  return NextResponse.json({ ...result, execution_mode: mode, model: mode === "LIVE" ? "gemini-2.5-flash" : "deterministic-schema-healer" });
}
