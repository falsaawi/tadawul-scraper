import { prisma } from "./db";

export interface NetWorth {
  cash: number;
  saudi: number;
  funds: number;
  usa: number;
  gulf: number;
  investments: number;
  investmentsCost: number;
  watches: number;
  total: number;
}

// Compute current net worth = investment portfolio (latest upload, live Saudi
// prices with broker fallback) + watch collection. Mirrors /api/investment's
// grandTotal so the dashboard figure matches the portfolio page.
export async function computeNetWorth(): Promise<NetWorth> {
  const upload = await prisma.investmentUpload.findFirst({ orderBy: { uploadedAt: "desc" } });
  let cash = 0,
    saudi = 0,
    saudiCost = 0,
    funds = 0,
    fundsCost = 0,
    usa = 0,
    usaCost = 0,
    gulf = 0;

  if (upload) {
    const [cashRows, saudiRows, fundRows, usaRows, gulfRows, lastSession] = await Promise.all([
      prisma.investmentCash.findMany({ where: { uploadId: upload.id } }),
      prisma.investmentSaudiStock.findMany({ where: { uploadId: upload.id } }),
      prisma.investmentSaudiFund.findMany({ where: { uploadId: upload.id } }),
      prisma.investmentUsaStock.findMany({ where: { uploadId: upload.id } }),
      prisma.investmentGulfStock.findMany({ where: { uploadId: upload.id } }),
      prisma.scrapeSession.findFirst({ where: { status: "completed" }, orderBy: { startedAt: "desc" } }),
    ]);

    cash = cashRows.reduce((s, c) => s + c.amount, 0);

    const priceMap = new Map<string, number>();
    if (lastSession) {
      const recs = await prisma.stockRecord.findMany({
        where: { sessionId: lastSession.id },
        select: { symbol: true, lastTradePrice: true },
      });
      for (const r of recs) {
        if (r.lastTradePrice == null) continue;
        priceMap.set(r.symbol, r.lastTradePrice);
        const p = r.symbol.padStart(4, "0");
        if (!priceMap.has(p)) priceMap.set(p, r.lastTradePrice);
        const u = r.symbol.replace(/^0+/, "");
        if (u && !priceMap.has(u)) priceMap.set(u, r.lastTradePrice);
      }
    }
    for (const h of saudiRows) {
      const price =
        priceMap.get(h.stockCode) ??
        priceMap.get(h.stockCode.padStart(4, "0")) ??
        priceMap.get(h.stockCode.replace(/^0+/, "")) ??
        h.brokerMarketPrice ??
        null;
      saudi += price != null ? price * h.qty : h.brokerCurrentValue ?? 0;
      saudiCost += h.totalCost ?? 0;
    }
    funds = fundRows.reduce((s, f) => s + (f.marketValue ?? 0), 0);
    fundsCost = fundRows.reduce((s, f) => s + (f.totalCost ?? 0), 0);
    usa = usaRows.reduce((s, u) => s + (u.marketValue ?? 0), 0);
    usaCost = usaRows.reduce((s, u) => s + (u.costValue ?? 0), 0);
    gulf = gulfRows.reduce((s, g) => s + (g.currentValue ?? 0), 0);
  }

  const investments = cash + saudi + funds + usa + gulf;
  const investmentsCost = saudiCost + fundsCost + usaCost;
  const watchRows = await prisma.watchItem.findMany({ select: { estSar: true } });
  const watches = watchRows.reduce((s, w) => s + w.estSar, 0);

  return { cash, saudi, funds, usa, gulf, investments, investmentsCost, watches, total: investments + watches };
}

// Compute net worth and upsert today's snapshot (Riyadh date).
export async function snapshotNetWorth(date: string): Promise<NetWorth> {
  const nw = await computeNetWorth();
  await prisma.netWorthSnapshot.upsert({
    where: { date },
    update: { investments: nw.investments, watches: nw.watches, total: nw.total },
    create: { date, investments: nw.investments, watches: nw.watches, total: nw.total },
  });
  return nw;
}
