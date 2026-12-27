import { NextRequest, NextResponse } from "next/server";
import { runDailyReport, scoreDay, buildReport, riyadhDate } from "@/lib/trade-tracker";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

// End-of-day P&L tracker: scores the day's emailed dip-buys and emails the
// daily + accumulated summary. Guarded by CRON_SECRET (excluded from login).
//   GET                 -> score today + send the EOD email (the cron path)
//   GET ?preview=1      -> build today's report and send it, without needing the cron
//   GET ?date=YYYY-MM-DD&dry=1 -> score that day and return JSON, no email
export async function GET(request: NextRequest) {
  if (process.env.CRON_SECRET) {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const url = new URL(request.url);
  const date = url.searchParams.get("date") || riyadhDate();

  try {
    if (url.searchParams.get("dry") === "1") {
      const s = await scoreDay(date);
      const { today, accumulated } = await buildReport(date);
      return NextResponse.json({ dry: true, date, ...s, today, accumulated });
    }
    const result = await runDailyReport();
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
