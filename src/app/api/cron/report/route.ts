import { NextRequest, NextResponse } from "next/server";
import { runDailyReport } from "@/lib/trade-tracker";
import { runStrategy, buildStrategyEmail } from "@/lib/momentum";
import { sendEmail } from "@/lib/alerts";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// End-of-day run of the new-high strategy. Guarded by CRON_SECRET (excluded
// from the login gate).
//   GET            -> advance the paper portfolio and email the summary (the cron path)
//   GET ?noemail=1 -> advance and save, but send nothing
//   GET ?dry=1     -> compute the latest day and return it; nothing saved or sent
//   GET ?resend=1  -> email the latest saved summary again
export async function GET(request: NextRequest) {
  if (process.env.CRON_SECRET) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const q = new URL(request.url).searchParams;
  try {
    if (q.get("dry") === "1") return NextResponse.json(await runStrategy({ dry: true }));
    if (q.get("resend") === "1") {
      const m = await buildStrategyEmail();
      if (!m) return NextResponse.json({ sent: false, reason: "nothing saved yet" });
      const r = await sendEmail(m.subject, m.html, m.text);
      return NextResponse.json({ sent: r.ok, error: r.ok ? undefined : r.error, subject: m.subject });
    }
    return NextResponse.json(await runDailyReport({ email: q.get("noemail") !== "1" }));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
