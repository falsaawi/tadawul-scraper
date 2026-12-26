import { NextResponse } from "next/server";
import { alertsConfigured, runAlerts } from "@/lib/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// POST /api/alerts/test  -> send an alert email now (ignores de-dup & trading
// hours) so you can verify delivery. Login-gated. GET reports config status.
export async function GET() {
  return NextResponse.json({ configured: alertsConfigured() });
}

export async function POST() {
  if (!alertsConfigured()) {
    return NextResponse.json(
      { error: "Set RESEND_API_KEY and ALERT_EMAIL Worker secrets first." },
      { status: 503 }
    );
  }
  try {
    const r = await runAlerts(true); // force = ignore dedup, send current signals
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
