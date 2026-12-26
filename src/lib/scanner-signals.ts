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
  // Suggested passive plan (dip-buy): buy limit at the bid, take profit on a
  // partial reversion of the drop, stop just below entry.
  entry: number | null;
  target: number | null;
  stop: number | null;
  score: number; // quality score for ranking (higher = better)
  rank: number | null; // 1 = best in its table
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

// Quality score for ranking dip-buy candidates (higher = better setup).
// Rewards a meaningful but not extreme drop, tight spread, book support
// (buyers > sellers), proximity to the day's low, and liquidity; penalizes
// names printing a new intraday low (falling-knife risk).
function dipScore(s: Sig): number {
  const drop = Math.max(-s.ret5v, 0);
  let sc = Math.min(drop, 0.015) * 1000; // dip size, capped (0..15)
  if (s.spreadBps != null) sc -= Math.min(s.spreadBps, 60) / 10; // tighter better (0..-6)
  if (s.imb != null) sc += s.imb * 3; // book support (-3..+3)
  if (s.rangePos != null) sc += (100 - s.rangePos) / 50; // near day low (0..2)
  sc += Math.min(s.trades, 3000) / 1500; // liquidity (0..2)
  if (s.newLow) sc -= 3; // falling-knife penalty
  return sc;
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
    const rv = ret5 ?? 0;
    const drop = Math.max(-rv, 0); // positive fraction of the 5-min drop
    // Passive plan: buy limit at the bid; take profit on ~half the drop
    // reverting (at least the offer / +0.3%); stop ~0.6% below entry.
    const entry = bid ?? price;
    const target = Math.max(ask ?? 0, price * (1 + Math.max(drop * 0.5, 0.003)));
    const stop = entry * (1 - 0.006);
    sigs.push({
      symbol, name: s0.companyName, price: round(price, 2),
      ret5: ret5 != null ? round(ret5 * 100, 2) : null, ret5v: rv,
      dayChg: s0.lastTradePctChange != null ? round(s0.lastTradePctChange, 2) : null,
      spreadBps: spreadBps != null ? round(spreadBps, 0) : null,
      rangePos: rangePos != null ? round(rangePos * 100, 0) : null,
      imb: imb != null ? round(imb, 2) : null,
      trades, bid: bid != null ? round(bid, 2) : null, ask: ask != null ? round(ask, 2) : null,
      liquid: trades >= 300,
      newHigh: hi != null && price >= hi, newLow: lo != null && price <= lo,
      entry: round(entry, 2), target: round(target, 2), stop: round(stop, 2),
      score: 0, rank: null,
    });
  }

  const liquidSigs = sigs.filter((s) => s.liquid);
  const dipBuy = liquidSigs
    .filter((s) => s.ret5v <= -0.003)
    .map((s) => ({ ...s, score: round(dipScore(s), 2) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 30)
    .map((s, i) => ({ ...s, rank: i + 1 }));
  const dontChase = liquidSigs
    .filter((s) => s.ret5v >= 0.003 || s.newHigh || (s.rangePos ?? 0) >= 95)
    .sort((a, b) => b.ret5v - a.ret5v)
    .slice(0, 30)
    .map((s, i) => ({ ...s, rank: i + 1 }));

  const ageMin = asOf ? (Date.now() - new Date(asOf).getTime()) / 60000 : null;
  return {
    asOf, ageMinutes: ageMin != null ? Math.round(ageMin) : null,
    fresh: ageMin != null && ageMin <= 12, universe: liquidSigs.length, dipBuy, dontChase,
  };
}
