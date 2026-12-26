import { prisma } from "./db";

export interface Sig {
  symbol: string;
  name: string | null;
  price: number;
  ret5: number | null; // % 5-min move
  ret5v: number; // raw fraction for sorting/thresholds
  dayChg: number | null;
  spreadBps: number | null;
  rangePos: number | null;
  imb: number | null;
  trades: number;
  bid: number | null;
  ask: number | null;
  liquid: boolean;
  newHigh: boolean;
  newLow: boolean;
}

export interface SignalSet {
  asOf: string | null;
  ageMinutes: number | null;
  fresh: boolean;
  universe: number;
  dipBuy: Sig[];
  dontChase: Sig[];
}

function round(n: number, dp: number): number {
  const f = Math.pow(10, dp);
  return Math.round(n * f) / f;
}

// Compute dip-buy / don't-chase signals from the two most recent 5-min
// snapshots per liquid symbol. Shared by /api/scanner and the alert cron.
export async function computeSignals(): Promise<SignalSet> {
  const rows = await prisma.stockRecord.findMany({
    orderBy: { scrapedAt: "desc" },
    take: 1600,
    select: {
      symbol: true, companyName: true, scrapedAt: true,
      lastTradePrice: true, lastTradePctChange: true,
      todayHigh: true, todayLow: true,
      bestBidPrice: true, bestBidQuantity: true,
      bestOfferPrice: true, bestOfferQuantity: true,
      numberOfTrades: true, week52High: true, week52Low: true,
    },
  });

  const bySym = new Map<string, typeof rows>();
  for (const r of rows) {
    const a = bySym.get(r.symbol);
    if (!a) bySym.set(r.symbol, [r]);
    else if (a.length < 2) a.push(r);
  }

  let asOf: string | null = null;
  const sigs: Sig[] = [];
  for (const [symbol, pair] of bySym) {
    const s0 = pair[0];
    const s1 = pair[1];
    const price = s0.lastTradePrice ?? 0;
    if (price <= 0) continue;
    const iso = s0.scrapedAt.toISOString();
    if (!asOf || iso > asOf) asOf = iso;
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
    sigs.push({
      symbol, name: s0.companyName, price: round(price, 2),
      ret5: ret5 != null ? round(ret5 * 100, 2) : null, ret5v: ret5 ?? 0,
      dayChg: s0.lastTradePctChange != null ? round(s0.lastTradePctChange, 2) : null,
      spreadBps: spreadBps != null ? round(spreadBps, 0) : null,
      rangePos: rangePos != null ? round(rangePos * 100, 0) : null,
      imb: imb != null ? round(imb, 2) : null,
      trades, bid: bid != null ? round(bid, 2) : null, ask: ask != null ? round(ask, 2) : null,
      liquid: trades >= 300,
      newHigh: hi != null && price >= hi, newLow: lo != null && price <= lo,
    });
  }

  const liquidSigs = sigs.filter((s) => s.liquid);
  const dipBuy = liquidSigs.filter((s) => s.ret5v <= -0.003).sort((a, b) => a.ret5v - b.ret5v).slice(0, 30);
  const dontChase = liquidSigs
    .filter((s) => s.ret5v >= 0.003 || s.newHigh || (s.rangePos ?? 0) >= 95)
    .sort((a, b) => b.ret5v - a.ret5v).slice(0, 30);

  const ageMin = asOf ? (Date.now() - new Date(asOf).getTime()) / 60000 : null;
  return {
    asOf, ageMinutes: ageMin != null ? Math.round(ageMin) : null,
    fresh: ageMin != null && ageMin <= 12, universe: liquidSigs.length, dipBuy, dontChase,
  };
}
