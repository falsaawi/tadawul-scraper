import { NextResponse } from "next/server";
import { computeSignals } from "@/lib/scanner-signals";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Live intraday scanner: dip-buy / don't-chase signals from the latest two
// 5-min snapshots per liquid symbol (shared logic with the alert cron).
export async function GET() {
  const s = await computeSignals();
  return NextResponse.json(s);
}
