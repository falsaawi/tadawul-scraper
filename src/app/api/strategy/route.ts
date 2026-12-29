import { NextResponse } from "next/server";
import { getStrategyState } from "@/lib/momentum";

export const dynamic = "force-dynamic";

// GET /api/strategy -> state of the new-high strategy paper portfolio:
// market filter, queued buys/sells, open positions, closed trades and totals.
// Read-only (the end-of-day cron does the computing). Login-gated by the proxy.
export async function GET() {
  try {
    return NextResponse.json(await getStrategyState());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
