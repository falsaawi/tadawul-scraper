import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { snapshotNetWorth } from "@/lib/net-worth";
import { riyadhDate } from "@/lib/trade-tracker";

export const dynamic = "force-dynamic";

const STAKE = 10000;

// GET /api/overview -> personal finance overview for the dashboard:
// net worth (+history), investment P/L, alert-strategy summary, today's alerts.
// Also records today's net-worth snapshot. Login-gated by the proxy.
export async function GET() {
  const date = riyadhDate();
  let nw;
  try {
    nw = await snapshotNetWorth(date);
  } catch {
    nw = { investments: 0, investmentsCost: 0, watches: 0, total: 0, cash: 0, saudi: 0, funds: 0, usa: 0, gulf: 0 };
  }

  const [history, outcomes, marketDays, todayAlerts] = await Promise.all([
    prisma.netWorthSnapshot.findMany({ orderBy: { date: "asc" } }),
    prisma.tradeOutcome.findMany({ select: { date: true, netPct: true } }),
    prisma.marketDay.findMany(),
    prisma.alertSent.count({ where: { date, kind: "dip" } }),
  ]);

  // Alert-strategy summary (cumulative, + alpha vs market)
  const nets = outcomes.map((o) => o.netPct);
  const n = nets.length;
  const wins = nets.filter((v) => v > 0).length;
  const sumNet = nets.reduce((a, b) => a + b, 0);

  const mkt = new Map(marketDays.map((m) => [m.date, m.retPct]));
  const byDate = new Map<string, number[]>();
  for (const o of outcomes) {
    if (!byDate.has(o.date)) byDate.set(o.date, []);
    byDate.get(o.date)!.push(o.netPct);
  }
  let stratCum = 0;
  let mktCum = 0;
  for (const [d, arr] of byDate) {
    stratCum += arr.reduce((a, b) => a + b, 0) / arr.length;
    const m = mkt.get(d);
    if (m != null) mktCum += m;
  }

  return NextResponse.json({
    netWorth: {
      total: nw.total,
      investments: nw.investments,
      watches: nw.watches,
      investmentsCost: nw.investmentsCost,
      investmentsPnl: nw.investments - nw.investmentsCost,
      investmentsPnlPct: nw.investmentsCost > 0 ? (nw.investments - nw.investmentsCost) / nw.investmentsCost : 0,
    },
    history: history.map((h) => ({ date: h.date, total: h.total, investments: h.investments, watches: h.watches })),
    track: {
      days: byDate.size,
      trades: n,
      winRate: n > 0 ? wins / n : 0,
      pnlSar: STAKE * sumNet,
      stratCumPct: stratCum,
      mktCumPct: mktCum,
      alphaPct: stratCum - mktCum,
      hasMarket: mkt.size > 0,
    },
    todayAlerts,
    stake: STAKE,
  });
}
