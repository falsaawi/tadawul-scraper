import { prisma } from "./db";
import { sendEmail } from "./alerts";
import { snapshotNetWorth } from "./net-worth";

// Cost + sizing assumptions for the P&L tracker.
const COMM = 0.00155; // commission per side (Saudi retail ~15.5 bps)
const STAKE = 10000; // SAR deployed per trade (equal weight) — for the SAR P&L view

export function riyadhDate(d = new Date()): string {
  return new Date(d.toLocaleString("en-US", { timeZone: "Asia/Riyadh" }))
    .toISOString()
    .split("T")[0];
}

type Rec = {
  symbol: string;
  companyName: string;
  scrapedAt: Date;
  lastTradePrice: number | null;
  bestBidPrice: number | null;
  bestOfferPrice: number | null;
};

// Reconstruct and score every emailed dip-buy for `date` that isn't scored yet.
// Entry (passive bid), target, stop and exit are rebuilt from that day's
// intraday StockRecord tape — same method as the backtest.
export async function scoreDay(
  date: string
): Promise<{ scored: number; already: number; alerts: number }> {
  const alerts = await prisma.alertSent.findMany({
    where: { date, kind: "dip" },
    orderBy: { createdAt: "asc" },
  });
  if (alerts.length === 0) return { scored: 0, already: 0, alerts: 0 };

  const done = new Set(
    (await prisma.tradeOutcome.findMany({ where: { date }, select: { symbol: true } })).map(
      (a) => a.symbol
    )
  );
  const todo = alerts.filter((a) => !done.has(a.symbol));
  if (todo.length === 0) return { scored: 0, already: alerts.length, alerts: alerts.length };

  const symbols = [...new Set(todo.map((a) => a.symbol))];
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(`${date}T23:59:59.999Z`);
  const recs = (await prisma.stockRecord.findMany({
    where: { symbol: { in: symbols }, scrapedAt: { gte: start, lte: end } },
    select: {
      symbol: true,
      companyName: true,
      scrapedAt: true,
      lastTradePrice: true,
      bestBidPrice: true,
      bestOfferPrice: true,
    },
    orderBy: [{ symbol: "asc" }, { scrapedAt: "asc" }],
  })) as Rec[];

  const bySym = new Map<string, Rec[]>();
  for (const r of recs) {
    if (!bySym.has(r.symbol)) bySym.set(r.symbol, []);
    bySym.get(r.symbol)!.push(r);
  }

  let scored = 0;
  for (const a of todo) {
    const seq = bySym.get(a.symbol);
    if (!seq || seq.length === 0) continue;
    const at = a.createdAt.getTime();
    // trigger snapshot = latest with scrapedAt <= alert time
    let ti = -1;
    for (let i = 0; i < seq.length; i++) {
      if (seq[i].scrapedAt.getTime() <= at) ti = i;
      else break;
    }
    if (ti < 0) ti = 0;
    const trig = seq[ti];
    const last = trig.lastTradePrice;
    if (!last || last <= 0) continue;
    const bid = trig.bestBidPrice ?? last;
    const ask = trig.bestOfferPrice ?? 0;
    const entry = bid > 0 ? bid : last;
    const prev = ti > 0 ? seq[ti - 1].lastTradePrice : null;
    const ret5 = prev && prev > 0 ? last / prev - 1 : 0;
    const drop = Math.max(-ret5, 0);
    const target = Math.max(ask, last * (1 + Math.max(drop * 0.5, 0.005)));
    const stop = entry * (1 - 0.006);

    let exit: number | null = null;
    let exitType = "close";
    for (let i = ti + 1; i < seq.length; i++) {
      const p = seq[i].lastTradePrice;
      if (p == null) continue;
      if (p >= target) {
        exit = target;
        exitType = "target";
        break;
      }
      if (p <= stop) {
        exit = stop;
        exitType = "stop";
        break;
      }
    }
    if (exit == null) {
      for (let i = seq.length - 1; i > ti; i--) {
        const p = seq[i].lastTradePrice;
        if (p != null) {
          exit = p;
          exitType = "close";
          break;
        }
      }
    }
    if (exit == null) {
      exit = entry;
      exitType = "flat";
    }

    const grossPct = exit / entry - 1;
    const netPct = grossPct - 2 * COMM;
    await prisma.tradeOutcome.upsert({
      where: { symbol_date: { symbol: a.symbol, date } },
      update: {},
      create: {
        symbol: a.symbol,
        name: trig.companyName,
        date,
        entry,
        target,
        stop,
        exit,
        exitType,
        grossPct,
        netPct,
      },
    });
    scored++;
  }
  return { scored, already: alerts.length - todo.length, alerts: alerts.length };
}

// Compute & store the day's equal-weight market return (TASI proxy): the mean
// cumulative day-change across liquid names, from the last snapshot per symbol.
export async function computeMarketDay(date: string): Promise<{ retPct: number; n: number } | null> {
  const start = `${date}T00:00:00.000Z`;
  const end = `${date}T23:59:59.999Z`;
  const rows = (await prisma.$queryRawUnsafe(
    `SELECT AVG(lastTradePctChange)/100.0 AS ret, COUNT(*) AS n FROM (
       SELECT lastTradePctChange,
         ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY scrapedAt DESC) rn,
         numberOfTrades
       FROM StockRecord WHERE scrapedAt >= ? AND scrapedAt <= ?
     ) WHERE rn = 1 AND lastTradePctChange IS NOT NULL AND numberOfTrades > 100`,
    start,
    end
  )) as Array<{ ret: number | null; n: number | bigint }>;
  const ret = rows?.[0]?.ret;
  const n = Number(rows?.[0]?.n ?? 0);
  if (ret == null || n === 0) return null;
  await prisma.marketDay.upsert({
    where: { date },
    update: { retPct: ret, n },
    create: { date, retPct: ret, n },
  });
  return { retPct: ret, n };
}

type Row = { netPct: number; grossPct: number; exitType: string };
function stats(rows: Row[]) {
  const n = rows.length;
  if (n === 0)
    return { n: 0, wins: 0, winRate: 0, avgNet: 0, sumNet: 0, best: 0, worst: 0, pnl: 0, exits: {} as Record<string, number> };
  const nets = rows.map((r) => r.netPct);
  const wins = nets.filter((v) => v > 0).length;
  const sumNet = nets.reduce((a, b) => a + b, 0);
  const exits: Record<string, number> = {};
  for (const r of rows) exits[r.exitType] = (exits[r.exitType] ?? 0) + 1;
  return {
    n,
    wins,
    winRate: wins / n,
    avgNet: sumNet / n,
    sumNet,
    best: Math.max(...nets),
    worst: Math.min(...nets),
    pnl: STAKE * sumNet,
    exits,
  };
}

const pct = (v: number) => (v >= 0 ? "+" : "") + (v * 100).toFixed(2) + "%";
const sar = (v: number) => (v >= 0 ? "+" : "") + Math.round(v).toLocaleString("en-US") + " SAR";

// Build the end-of-day email: today's scored trades + accumulated since inception.
export async function buildReport(date: string) {
  const todayRows = (await prisma.tradeOutcome.findMany({
    where: { date },
    orderBy: { netPct: "desc" },
  })) as (Row & { symbol: string; name: string | null; entry: number; exit: number })[];
  const allRows = (await prisma.tradeOutcome.findMany({})) as Row[];
  const dates = [...new Set((await prisma.tradeOutcome.findMany({ select: { date: true } })).map((r) => r.date))];

  const td = stats(todayRows);
  const acc = stats(allRows);

  const card = (label: string, s: ReturnType<typeof stats>) => `
    <div style="border:1px solid #e2e8f0;border-radius:8px;padding:14px;flex:1">
      <div style="font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.05em">${label}</div>
      <div style="font-size:26px;font-weight:bold;color:${s.pnl >= 0 ? "#16a34a" : "#dc2626"}">${sar(s.pnl)}</div>
      <div style="font-size:13px;color:#475569;margin-top:4px">
        ${s.n} trades · ${(s.winRate * 100).toFixed(0)}% win · avg ${pct(s.avgNet)}<br/>
        best ${pct(s.best)} · worst ${pct(s.worst)}
      </div>
    </div>`;

  const tradeRows = todayRows
    .map(
      (r) => `<tr>
      <td style="padding:5px 9px;font-family:monospace;font-weight:bold">${r.symbol}</td>
      <td style="padding:5px 9px">${r.name ?? "—"}</td>
      <td style="padding:5px 9px;text-align:right">${r.entry.toFixed(2)}</td>
      <td style="padding:5px 9px;text-align:right">${r.exit.toFixed(2)}</td>
      <td style="padding:5px 9px;text-align:center;font-size:12px;color:#64748b">${r.exitType}</td>
      <td style="padding:5px 9px;text-align:right;font-weight:bold;color:${r.netPct >= 0 ? "#16a34a" : "#dc2626"}">${pct(r.netPct)}</td>
    </tr>`
    )
    .join("");

  const exitsStr = (e: Record<string, number>) =>
    Object.entries(e)
      .map(([k, v]) => `${v} ${k}`)
      .join(", ") || "—";

  const subject = `Tadawul daily P&L — ${date}: today ${sar(td.pnl)} · total ${sar(acc.pnl)}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:820px">
    <h2 style="margin:0 0 2px">Tadawul alerts — daily P&amp;L</h2>
    <div style="color:#64748b;font-size:13px">${date} (Riyadh) · ${dates.length} trading day(s) tracked · ${STAKE.toLocaleString("en-US")} SAR/trade assumed</div>
    <div style="display:flex;gap:12px;margin:14px 0">${card("Today", td)}${card("Accumulated", acc)}</div>
    <div style="font-size:12px;color:#64748b;margin-bottom:10px">Today exits: ${exitsStr(td.exits)} · All-time exits: ${exitsStr(acc.exits)}</div>
    ${
      todayRows.length
        ? `<table style="border-collapse:collapse;width:100%;font-size:13px;border:1px solid #e2e8f0">
      <thead style="background:#f8fafc"><tr>
        ${["Code", "Name", "Entry", "Exit", "Via", "Net"].map((h) => `<th style="padding:5px 9px;text-align:left;font-size:12px;color:#64748b">${h}</th>`).join("")}
      </tr></thead><tbody>${tradeRows}</tbody></table>`
        : `<div style="color:#64748b">No dip-buy recommendations were emailed today.</div>`
    }
    <p style="margin-top:16px;font-size:11px;color:#94a3b8;font-style:italic">
      Simulated: passive buy-limit at the bid (assumes fill — optimistic), exit at the small target / stop / close, scored on 5-min closes. Commission ${(COMM * 2 * 100).toFixed(2)}% round-trip. Equal ${STAKE.toLocaleString("en-US")} SAR/trade. Tracking only — not investment advice.
    </p>
  </div>`;

  const text =
    `Tadawul daily P&L — ${date} (Riyadh)\n` +
    `TODAY: ${td.n} trades, ${(td.winRate * 100).toFixed(0)}% win, avg ${pct(td.avgNet)}, P/L ${sar(td.pnl)} (sum ${pct(td.sumNet)})\n` +
    `ACCUMULATED (${dates.length} day(s)): ${acc.n} trades, ${(acc.winRate * 100).toFixed(0)}% win, avg ${pct(acc.avgNet)}, P/L ${sar(acc.pnl)} (sum ${pct(acc.sumNet)})\n\n` +
    todayRows
      .map((r) => `${r.symbol} ${r.name ?? ""} | ${r.entry.toFixed(2)}->${r.exit.toFixed(2)} (${r.exitType}) ${pct(r.netPct)}`)
      .join("\n") +
    `\n\nAssumes ${STAKE.toLocaleString("en-US")} SAR/trade, passive fills, ${(COMM * 2 * 100).toFixed(2)}% round-trip cost. Tracking only.`;

  return { subject, html, text, today: td, accumulated: acc };
}

// Score today and email the end-of-day summary. Called by the EOD cron.
export async function runDailyReport(): Promise<Record<string, unknown>> {
  const date = riyadhDate();
  const s = await scoreDay(date);
  await computeMarketDay(date).catch(() => null);
  await snapshotNetWorth(date).catch(() => null);
  const any = await prisma.tradeOutcome.count();
  if (any === 0) return { sent: false, reason: "no outcomes yet", ...s };
  const { subject, html, text, today, accumulated } = await buildReport(date);
  const r = await sendEmail(subject, html, text);
  return {
    sent: r.ok,
    error: r.ok ? undefined : r.error,
    scored: s.scored,
    todayTrades: today.n,
    todayPnl: Math.round(today.pnl),
    accumPnl: Math.round(accumulated.pnl),
  };
}
