import { NextResponse } from "next/server";
import { getRuns } from "@/lib/ledger";

export async function GET() {
  return NextResponse.json({ runs: await getRuns() });
}
