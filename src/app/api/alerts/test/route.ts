import { NextResponse } from "next/server";
import { alertsConfigured, runAlerts, sendEmail, sendPreview } from "@/lib/alerts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET  /api/alerts/test            -> report whether the send binding is configured.
// POST /api/alerts/test            -> run the alert engine now (ignores de-dup &
//                                     trading hours) and email any current signals.
// POST /api/alerts/test?sample=1   -> send a fixed sample email to verify delivery
//                                     even when the market is closed / no signals.
export async function GET() {
  return NextResponse.json({ configured: alertsConfigured() });
}

export async function POST(req: Request) {
  if (!alertsConfigured()) {
    return NextResponse.json(
      { error: "SEND_EMAIL binding not configured (Email Routing)." },
      { status: 503 }
    );
  }
  const url = new URL(req.url);
  const sample = url.searchParams.get("sample");
  const preview = url.searchParams.get("preview");
  try {
    if (preview) {
      // Full alert layout built from the current top signals (no strong filter).
      return NextResponse.json(await sendPreview());
    }
    if (sample) {
      const now = new Date().toISOString();
      const html = `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:600px">
        <h2 style="margin:0 0 8px">✅ Tadawul alerts — test email</h2>
        <p style="color:#444">This confirms alert delivery from <b>trade@saudistock.ai</b> is working.</p>
        <p style="color:#666;font-size:13px">Sent ${now} UTC. You'll receive messages like this automatically
        during Riyadh trading hours when a strong dip-buy or don't-chase signal fires.</p>
        <p style="color:#999;font-size:12px">Educational execution-timing aid, not investment advice.</p>
      </div>`;
      const text = `Tadawul alerts - test email\n\nThis confirms delivery from trade@saudistock.ai is working.\nSent ${now} UTC.\n\nEducational execution-timing aid, not investment advice.`;
      const r = await sendEmail("Tadawul alerts - test email", html, text);
      return NextResponse.json({ sample: true, ...r });
    }
    const r = await runAlerts(true); // force = ignore dedup, send current signals
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
