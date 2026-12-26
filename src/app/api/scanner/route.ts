import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Live intraday scanner. From the two most recent 5-minute snapshots per symbol
// it computes the mean-reversion signals the backtest validated, framed as an
// EXECUTION-TIMING aid (not standalone alpha): sharp dips in liquid names
// (potential passive-limit bounce) and fading strength (don't chase). Signals
// are only meaningful during/just after Riyadh trading hours.
export async function GET() {
  // Pull enough recent rows to cover the last ~5 sessions across all symbols.
  const rows = await prisma.stockRecord.findMany({
    orderBy: { scrapedAt: "desc" },
    take: 1600,
    select: {
      symbol: true,
      companyName: true,
      scrapedAt: true,
      lastTradePrice: true,
      lastTradePctChange: true,
      todayHigh: true,
      todayLow: true,
      bestBidPrice: true,
      bestBidQuantity: true,
      bestOfferPrice: true,
      bestOfferQuantity: true,
      numberOfTrades: true,
      cumulativeVolume: true,
      week52High: true,
      week52Low: true,
    },
  });

  // Group: latest two snapshots per symbol (rows are already newest-first).
  const bySym = new Map<string, typeof rows>();
  for (const r of rows) {
    const a = bySym.get(r.symbol);
    if (!a) bySym.set(r.symbol, [r]);
    else if (a.length < 2) a.push(r);
  }

  let asOf: string | null = null;
  const sigs: Array<Record<string, unknown>> = [];
  for (const [symbol, pair] of bySym) {
    const s0 = pair[0];
    const s1 = pair[1];
    const price = s0.lastTradePrice ?? 0;
    if (price <= 0) continue;
    if (!asOf || s0.scrapedAt.toISOString() > asOf) asOf = s0.scrapedAt.toISOString();
    const prev = s1?.lastTradePrice ?? null;
    const ret5 = prev && prev > 0 ? price / prev - 1 : null;
    const hi = s0.todayHigh ?? null;
    const lo = s0.todayLow ?? null;
    const bid = s0.bestBidPrice ?? null;
    const ask = s0.bestOfferPrice ?? null;
    const bq = s0.bestBidQuantity ?? 0;
    const aq = s0.bestOfferQuantity ?? 0;
    const spreadBps = bid && ask && price ? ((ask - bid) / price) * 1e4 : null;
    const rangePos = hi != null && lo != null && hi > lo ? (price - lo) / (hi - lo) : null;
    const imb = bq + aq > 0 ? (bq - aq) / (bq + aq) : null;
    const trades = s0.numberOfTrades ?? 0;
    const dayChg = s0.lastTradePctChange ?? null;
    const liquid = trades >= 300;
    const newHigh = hi != null && price >= hi;
    const newLow = lo != null && price <= lo;

    sigs.push({
      symbol,
      name: s0.companyName,
      price: round(price, 2),
      ret5: ret5 != null ? round(ret5 * 100, 2) : null,
      dayChg: dayChg != null ? round(dayChg, 2) : null,
      spreadBps: spreadBps != null ? round(spreadBps, 0) : null,
      rangePos: rangePos != null ? round(rangePos * 100, 0) : null,
      imb: imb != null ? round(imb, 2) : null,
      trades,
      bid: bid != null ? round(bid, 2) : null,
      ask: ask != null ? round(ask, 2) : null,
      liquid,
      newHigh,
      newLow,
      ret5v: ret5 ?? 0,
    });
  }

  const liquidSigs = sigs.filter((s) => s.liquid);
  const dipBuy = liquidSigs
    .filter((s) => (s.ret5v as number) <= -0.003)
    .sort((a, b) => (a.ret5v as number) - (b.ret5v as number))
    .slice(0, 30);
  const dontChase = liquidSigs
    .filter((s) => (s.ret5v as number) >= 0.003 || s.newHigh || (s.rangePos as number) >= 95)
    .sort((a, b) => (b.ret5v as number) - (a.ret5v as number))
    .slice(0, 30);

  const ageMin = asOf ? (Date.now() - new Date(asOf).getTime()) / 60000 : null;
  return NextResponse.json({
    asOf,
    ageMinutes: ageMin != null ? Math.round(ageMin) : null,
    fresh: ageMin != null && ageMin <= 12,
    universe: liquidSigs.length,
    dipBuy,
    dontChase,
  });
}

function round(n: number, dp: number): number {
  const f = Math.pow(10, dp);
  return Math.round(n * f) / f;
}
