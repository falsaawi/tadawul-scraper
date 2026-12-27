import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const STAKE = 10000; // SAR per trade (equal weight) — matches the daily email

type Row = { netPct: number; exitType: string };
function agg(rows: Row[]) {
  const n = rows.length;
  if (n === 0) return { n: 0, wins: 0, winRate: 0, avgNet: 0, sumNet: 0, best: 0, worst: 0, pnl: 0 };
  const nets = rows.map((r) => r.netPct);
  const wins = nets.filter((v) => v > 0).length;
  const sumNet = nets.reduce((a, b) => a + b, 0);
  return {
    n,
    wins,
    winRate: wins / n,
    avgNet: sumNet / n,
    sumNet,
    best: Math.max(...nets),
    worst: Math.min(...nets),
    pnl: STAKE * sumNet,
  };
}

// GET /api/track -> accumulated + per-day P&L of emailed dip-buys, plus the
// latest day's individual trades. Login-gated by the proxy.
export async function GET() {
  const all = await prisma.tradeOutcome.findMany({ orderBy: { date: "asc" } });

  const byDate = new Map<string, Row[]>();
  for (const r of all) {
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date)!.push({ netPct: r.netPct, exitType: r.exitType });
  }

  let cum = 0;
  const days = [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, rows]) => {
      const s = agg(rows);
      cum += s.pnl;
      return { date, n: s.n, winRate: s.winRate, sumNet: s.sumNet, pnl: s.pnl, cumPnl: cum };
    });

  const latestDate = days.length ? days[days.length - 1].date : null;
  const trades = latestDate
    ? all
        .filter((r) => r.date === latestDate)
        .map((r) => ({
          symbol: r.symbol,
          name: r.name,
          entry: r.entry,
          exit: r.exit,
          exitType: r.exitType,
          netPct: r.netPct,
        }))
        .sort((a, b) => b.netPct - a.netPct)
    : [];

  return NextResponse.json({
    stake: STAKE,
    accumulated: agg(all.map((r) => ({ netPct: r.netPct, exitType: r.exitType }))),
    days: days.slice(-30),
    latestDate,
    trades,
  });
}
