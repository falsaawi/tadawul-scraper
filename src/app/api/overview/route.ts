import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { snapshotNetWorth } from "@/lib/net-worth";
import { riyadhDate } from "@/lib/trade-tracker";
import { CFG, netReturn } from "@/lib/momentum-core";

export const dynamic = "force-dynamic";

// GET /api/overview -> personal finance overview for the dashboard:
// net worth (+history), investment P/L and the new-high strategy summary.
// Also records today's net-worth snapshot. Login-gated by the proxy.
export async function GET() {
  const date = riyadhDate();
  let nw;
  try {
    nw = await snapshotNetWorth(date);
  } catch {
    nw = { investments: 0, investmentsCost: 0, watches: 0, total: 0, cash: 0, saudi: 0, funds: 0, usa: 0, gulf: 0 };
  }

  const [history, day, held, closed] = await Promise.all([
    prisma.netWorthSnapshot.findMany({ orderBy: { date: "asc" } }),
    prisma.strategyDay.findFirst({ orderBy: { date: "desc" } }),
    prisma.strategyPosition.findMany({ where: { status: { in: ["open", "exiting"] } } }),
    prisma.strategyPosition.findMany({ where: { status: "closed" }, select: { netPct: true } }),
  ]);

  // New-high strategy summary (paper portfolio).
  const nets = closed.map((c) => c.netPct ?? 0);
  const openSum = held.reduce(
    (a, x) => a + (x.entryPrice != null && x.lastPrice != null ? netReturn(x.entryPrice, x.lastPrice) : 0),
    0
  );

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
    strategy: day
      ? {
          date: day.date,
          gateOn: day.gateOn === 1,
          gapPct: day.gapPct,
          open: held.length,
          maxPositions: CFG.NPOS,
          buys: (JSON.parse(day.buys) as string[]).length,
          sells: (JSON.parse(day.sells) as unknown[]).length,
          closed: nets.length,
          winRate: nets.length ? nets.filter((v) => v > 0).length / nets.length : 0,
          pnlSar: CFG.STAKE * (nets.reduce((x, y) => x + y, 0) + openSum),
        }
      : null,
    stake: CFG.STAKE,
  });
}
