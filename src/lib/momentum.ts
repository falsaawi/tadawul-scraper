import { prisma } from "./db";
import { sendEmail } from "./alerts";
import {
  CFG,
  buildPanel,
  computeSignals,
  netReturn,
  stepDay,
  type DaySummary,
  type Position,
  type PriceRow,
} from "./momentum-core";

// New-high strategy — database layer, daily run and the end-of-day email.
// The rules live in momentum-core.ts; this file loads prices, advances the
// paper portfolio one trading day at a time and stores the result.

const HISTORY_DAYS = 480; // calendar days of prices to load (~330 trading days)
const MAX_CATCH_UP = 10; // trading days processed in one run at most

function riyadhNow(): Date {
  return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Riyadh" }));
}
function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
}

type TapeRow = {
  symbol: string;
  companyName: string;
  lastTradePrice: number | null;
  lastTradePctChange: number | null;
  todayOpen: number | null;
  cumulativeVolume: number | null;
};

// Daily prices: the official history, plus — for days the history does not
// have yet (normally just today) — a row built from that day's final scrape.
async function loadPrices(): Promise<{ rows: PriceRow[]; names: Map<string, string>; tapeDates: string[] }> {
  const now = riyadhNow();
  const today = ymd(now);
  const cutoff = addDays(today, -HISTORY_DAYS);

  const rows: PriceRow[] = [];
  // Four date slices keep each D1 result to a moderate size.
  const edges = [0, 1, 2, 3, 4].map((i) => addDays(cutoff, Math.round((i * (HISTORY_DAYS + 2)) / 4)));
  for (let i = 0; i < 4; i++) {
    const part = await prisma.$queryRawUnsafe<PriceRow[]>(
      `SELECT symbol, date, open, close, changePct, value FROM "HistoricalPrice" WHERE date >= ? AND date < ?`,
      edges[i],
      edges[i + 1]
    );
    for (const r of part) rows.push(r);
  }
  let histMax = "";
  for (const r of rows) if (r.date > histMax) histMax = r.date;

  // Scrape sessions after the last official day; keep the last one of each day.
  const sessions = await prisma.$queryRawUnsafe<Array<{ id: string; d: string }>>(
    `SELECT id, substr(startedAt, 1, 10) AS d FROM "ScrapeSession"
     WHERE status = 'completed' AND startedAt >= ? ORDER BY startedAt`,
    addDays(histMax || cutoff, 1)
  );
  const lastOfDay = new Map<string, string>();
  for (const s of sessions) lastOfDay.set(s.d, s.id);
  // Today only counts once the closing auction is over (15:10 Riyadh).
  const afterClose = now.getHours() * 60 + now.getMinutes() >= 15 * 60 + 10;
  if (!afterClose) lastOfDay.delete(today);

  const names = new Map<string, string>();
  const tapeDates = [...lastOfDay.keys()].sort().slice(-MAX_CATCH_UP);
  for (const d of tapeDates) {
    const recs = await prisma.$queryRawUnsafe<TapeRow[]>(
      `SELECT symbol, companyName, lastTradePrice, lastTradePctChange, todayOpen, cumulativeVolume
       FROM "StockRecord" WHERE sessionId = ?`,
      lastOfDay.get(d)
    );
    for (const r of recs) {
      names.set(r.symbol, r.companyName);
      if (r.lastTradePrice == null) continue;
      rows.push({
        symbol: r.symbol,
        date: d,
        open: r.todayOpen,
        close: r.lastTradePrice,
        changePct: r.lastTradePctChange,
        value: r.cumulativeVolume != null ? r.cumulativeVolume * r.lastTradePrice : null,
      });
    }
  }
  if (names.size === 0) {
    // History is already up to date: still need company names for the report.
    const recs = await prisma.$queryRawUnsafe<Array<{ symbol: string; companyName: string }>>(
      `SELECT symbol, companyName FROM "StockRecord"
       WHERE sessionId = (SELECT id FROM "ScrapeSession" WHERE status = 'completed' ORDER BY startedAt DESC LIMIT 1)`
    );
    for (const r of recs) names.set(r.symbol, r.companyName);
  }
  return { rows, names, tapeDates };
}

async function loadActive(): Promise<Position[]> {
  const rows = await prisma.strategyPosition.findMany({
    where: { status: { in: ["pending", "open", "exiting"] } },
    orderBy: { id: "asc" },
  });
  return rows.map((r) => ({ ...r, status: r.status as Position["status"], dirty: false }));
}

async function savePositions(positions: Position[]): Promise<void> {
  for (const x of positions) {
    if (!x.dirty) continue;
    const { id, dirty: _dirty, ...data } = x;
    void _dirty;
    if (x.status === "skipped") {
      // A queued buy that was not filled (no free slot / no open) leaves no trace.
      if (id != null) await prisma.strategyPosition.delete({ where: { id } });
    } else if (id != null) {
      await prisma.strategyPosition.update({ where: { id }, data });
    } else {
      const created = await prisma.strategyPosition.create({ data });
      x.id = created.id;
    }
    x.dirty = false;
  }
}

export type RunResult = {
  processed: string[]; // dates advanced in this run
  latest: DaySummary | null; // decisions at the last processed close
  dry: boolean;
  note?: string;
};

// Advance the paper portfolio through every trading day not processed yet.
// `dry` computes the latest day without saving anything.
export async function runStrategy(opts: { dry?: boolean } = {}): Promise<RunResult> {
  const dry = !!opts.dry;
  const { rows, names } = await loadPrices();
  const panel = buildPanel(rows);
  const sg = computeSignals(panel);
  const T = panel.dates.length;
  if (T === 0 || !sg.ready[T - 1]) return { processed: [], latest: null, dry, note: "not enough price history" };

  const last = await prisma.strategyDay.findFirst({ orderBy: { date: "desc" }, select: { date: true } });
  let todo: number[] = [];
  for (let t = 0; t < T; t++) if (sg.ready[t] && (!last || panel.dates[t] > last.date)) todo.push(t);
  // First ever run starts from the latest day only; later runs catch up on anything missed.
  todo = !last ? todo.slice(-1) : todo.slice(-MAX_CATCH_UP);
  if (dry && todo.length === 0) todo = [T - 1];
  if (todo.length === 0) return { processed: [], latest: null, dry, note: "already up to date" };

  let positions = await loadActive();
  let latest: DaySummary | null = null;
  const processed: string[] = [];
  for (const t of todo) {
    const r = stepDay(positions, panel, sg, t, names);
    latest = r.day;
    processed.push(r.day.date);
    if (dry) continue;
    await savePositions(r.positions);
    positions = r.positions.filter((x) => x.status === "pending" || x.status === "open" || x.status === "exiting");
    const row = {
      gateOn: r.day.gateOn ? 1 : 0,
      gapPct: Number.isFinite(r.day.gapPct) ? r.day.gapPct : 0,
      liquidCount: r.day.liquidCount,
      newHighs: JSON.stringify(r.day.newHighs.map((h) => ({ ...h, name: names.get(h.symbol) ?? null }))),
      buys: JSON.stringify(r.day.buys),
      sells: JSON.stringify(r.day.sells),
      fills: JSON.stringify({ buys: r.day.filledBuys, sells: r.day.filledSells }),
      openCount: r.day.openCount,
    };
    await prisma.strategyDay.upsert({ where: { date: r.day.date }, update: row, create: { date: r.day.date, ...row } });
  }
  return { processed, latest, dry };
}

// ---------------------------------------------------------------------------
// Read model for the page and the email
// ---------------------------------------------------------------------------

type StoredHigh = { symbol: string; name: string | null; close: number; medVal: number };

export async function getStrategyState() {
  const [days, active, closed] = await Promise.all([
    prisma.strategyDay.findMany({ orderBy: { date: "desc" }, take: 250 }),
    prisma.strategyPosition.findMany({
      where: { status: { in: ["pending", "open", "exiting"] } },
      orderBy: [{ signalDate: "asc" }, { rank: "asc" }],
    }),
    prisma.strategyPosition.findMany({ where: { status: "closed" }, orderBy: { exitDate: "desc" } }),
  ]);
  const d = days[0];
  const latest = d
    ? {
        date: d.date,
        gateOn: d.gateOn === 1,
        gapPct: d.gapPct,
        liquidCount: d.liquidCount,
        newHighs: JSON.parse(d.newHighs) as StoredHigh[],
        buys: JSON.parse(d.buys) as string[],
        sells: JSON.parse(d.sells) as Array<{ symbol: string; reason: string }>,
        fills: JSON.parse(d.fills) as {
          buys: Array<{ symbol: string; price: number }>;
          sells: Array<{ symbol: string; price: number; netPct: number }>;
        },
        openCount: d.openCount,
      }
    : null;

  const held = active
    .filter((x) => x.status === "open" || x.status === "exiting")
    .map((x) => ({
      ...x,
      // Open P/L after the cost of both sides, so it is comparable with closed trades.
      openPct: x.entryPrice != null && x.lastPrice != null ? netReturn(x.entryPrice, x.lastPrice) : null,
    }));
  const pending = active.filter((x) => x.status === "pending");
  const nets = closed.map((x) => x.netPct ?? 0);
  const wins = nets.filter((v) => v > 0).length;
  const sum = nets.reduce((a, b) => a + b, 0);
  const openSum = held.reduce((a, x) => a + (x.openPct ?? 0), 0);

  return {
    config: {
      maxPositions: CFG.NPOS,
      stake: CFG.STAKE,
      costPct: 1 - (1 - CFG.SIDE) * (1 - CFG.SIDE),
      minValue: CFG.MIN_VALUE,
      minPrice: CFG.MIN_PRICE,
    },
    latest,
    freeSlots: Math.max(0, CFG.NPOS - held.filter((x) => x.status === "open").length),
    days: days.map((x) => ({ date: x.date, gateOn: x.gateOn === 1, gapPct: x.gapPct, openCount: x.openCount })).reverse(),
    held,
    pending,
    closed,
    stats: {
      closed: nets.length,
      wins,
      winRate: nets.length ? wins / nets.length : 0,
      avgNet: nets.length ? sum / nets.length : 0,
      pnlSar: CFG.STAKE * sum,
      openPnlSar: CFG.STAKE * openSum,
    },
  };
}

const pct = (v: number | null | undefined, dp = 2) =>
  v == null || !Number.isFinite(v) ? "-" : `${v >= 0 ? "+" : ""}${(v * 100).toFixed(dp)}%`;
const sar = (v: number) => `${v >= 0 ? "+" : "-"}${Math.abs(Math.round(v)).toLocaleString("en-US")} SAR`;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export async function buildStrategyEmail(): Promise<{ subject: string; html: string; text: string } | null> {
  const st = await getStrategyState();
  const d = st.latest;
  if (!d) return null;
  const nameOf = new Map<string, string>();
  for (const h of d.newHighs) if (h.name) nameOf.set(h.symbol, h.name);
  for (const x of [...st.held, ...st.pending]) if (x.name) nameOf.set(x.symbol, x.name);
  const label = (s: string) => `${s}${nameOf.get(s) ? " " + nameOf.get(s) : ""}`;

  const buys = d.buys;
  const sells = d.sells;
  const action =
    buys.length || sells.length
      ? [buys.length ? `buy ${Math.min(buys.length, st.freeSlots)}` : "", sells.length ? `sell ${sells.length}` : ""]
          .filter(Boolean)
          .join(", ")
      : "no trades";
  const subject = `Tadawul strategy ${d.date}: market filter ${d.gateOn ? "ON" : "OFF"}, ${action}`;

  const th = (h: string) => `<th style="padding:5px 9px;text-align:left;font-size:12px;color:#64748b">${h}</th>`;
  const td = (v: string, extra = "") => `<td style="padding:5px 9px;${extra}">${v}</td>`;
  const table = (head: string[], body: string) =>
    `<table style="border-collapse:collapse;width:100%;font-size:13px;border:1px solid #e2e8f0;margin:6px 0 14px"><thead style="background:#f8fafc"><tr>${head.map(th).join("")}</tr></thead><tbody>${body}</tbody></table>`;
  const h3 = (s: string) => `<h3 style="margin:14px 0 2px;font-size:14px">${s}</h3>`;
  const muted = (s: string) => `<div style="color:#64748b;font-size:13px;margin:4px 0 12px">${s}</div>`;
  const high = new Map(d.newHighs.map((h) => [h.symbol, h]));

  const slots = st.freeSlots; // positions queued to sell are already counted as free
  const buyBlock = !d.gateOn
    ? muted("None. The market filter is off, so the strategy does not buy.")
    : buys.length === 0
      ? muted("None. No liquid stock closed at a new 52-week high today.")
      : muted(`${slots} free slot(s). Buy in this order until the slots are filled.`) +
        table(
          ["#", "Code", "Name", "Close"],
          buys
            .map(
              (s, i) =>
                `<tr style="border-top:1px solid #e2e8f0${i >= slots ? ";color:#94a3b8" : ""}">${td(String(i + 1))}${td(`<b>${s}</b>`)}${td(esc(nameOf.get(s) ?? ""))}${td(high.get(s)?.close?.toFixed(2) ?? "-")}</tr>`
            )
            .join("")
        );
  const sellBlock = sells.length
    ? table(
        ["Code", "Name", "Why"],
        sells.map((s) => `<tr style="border-top:1px solid #e2e8f0">${td(`<b>${s.symbol}</b>`)}${td(esc(nameOf.get(s.symbol) ?? ""))}${td(s.reason)}</tr>`).join("")
      )
    : muted("None.");
  const heldBlock = st.held.length
    ? table(
        ["Code", "Name", "Bought", "Entry", "Last", "P/L after costs"],
        st.held
          .map(
            (x) =>
              `<tr style="border-top:1px solid #e2e8f0">${td(`<b>${x.symbol}</b>`)}${td(esc(x.name ?? ""))}${td(x.entryDate ?? "-")}${td(x.entryPrice?.toFixed(2) ?? "-")}${td(x.lastPrice?.toFixed(2) ?? "-")}${td(pct(x.openPct), `font-weight:bold;color:${(x.openPct ?? 0) >= 0 ? "#16a34a" : "#dc2626"}`)}</tr>`
          )
          .join("")
      )
    : muted("No open positions.");
  const watch =
    !d.gateOn && d.newHighs.length
      ? h3("New 52-week highs today (not bought while the filter is off)") + muted(d.newHighs.map((h) => esc(label(h.symbol))).join(", "))
      : "";
  const fills =
    d.fills.buys.length || d.fills.sells.length
      ? h3("Executed at today's open") +
        muted(
          [
            ...d.fills.buys.map((f) => `Bought ${esc(label(f.symbol))} at ${f.price.toFixed(2)}`),
            ...d.fills.sells.map((f) => `Sold ${esc(label(f.symbol))} at ${f.price.toFixed(2)} (${pct(f.netPct)})`),
          ].join("<br>")
        )
      : "";

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:760px">
    <h2 style="margin:0 0 2px">Tadawul new-high strategy</h2>
    <div style="color:#64748b;font-size:13px">${d.date} (Riyadh), after the close</div>
    <div style="margin:14px 0;padding:10px 14px;border:1px solid #e2e8f0;border-radius:8px">
      <b>Market filter: ${d.gateOn ? "ON" : "OFF"}</b>
      <span style="color:#64748b"> &middot; the market index is ${pct(d.gapPct, 1)} vs its 200-day average &middot; ${d.liquidCount} liquid stocks</span>
    </div>
    ${h3("Buy at tomorrow's open")}${buyBlock}
    ${h3("Sell at tomorrow's open")}${sellBlock}
    ${fills}
    ${h3(`Open positions (${st.held.length} of ${st.config.maxPositions})`)}${heldBlock}
    ${watch}
    ${h3("Paper record since 29 Dec 2026")}
    ${muted(`${st.stats.closed} closed trade(s)${st.stats.closed ? `, ${(st.stats.winRate * 100).toFixed(0)}% winners, average ${pct(st.stats.avgNet)}, total ${sar(st.stats.pnlSar)}` : ""}; open positions ${sar(st.stats.openPnlSar)}. ${st.config.stake.toLocaleString("en-US")} SAR per position.`)}
    <p style="margin-top:16px;font-size:11px;color:#94a3b8;font-style:italic">
      Rules: buy liquid stocks closing above their 52-week high while the market is above its 200-day average; sell when a stock closes below its 50-day average or the filter turns off; at most ${st.config.maxPositions} positions. Paper trades are filled at the next open and charged ${(st.config.costPct * 100).toFixed(2)}% per round trip. Based on a backtest; past results do not guarantee future ones. Not investment advice.
    </p>
  </div>`;

  const text =
    `Tadawul new-high strategy - ${d.date} (Riyadh)\n` +
    `Market filter: ${d.gateOn ? "ON" : "OFF"} (index ${pct(d.gapPct, 1)} vs 200-day average, ${d.liquidCount} liquid stocks)\n\n` +
    `BUY at tomorrow's open: ${!d.gateOn ? "none (filter off)" : buys.length ? buys.map(label).join(", ") + ` [${slots} free slot(s), in this order]` : "none"}\n` +
    `SELL at tomorrow's open: ${sells.length ? sells.map((s) => `${label(s.symbol)} (${s.reason})`).join(", ") : "none"}\n\n` +
    `Open positions (${st.held.length}/${st.config.maxPositions}):\n` +
    (st.held.map((x) => `  ${label(x.symbol)} | in ${x.entryDate} @ ${x.entryPrice?.toFixed(2)} | last ${x.lastPrice?.toFixed(2)} | ${pct(x.openPct)}`).join("\n") || "  none") +
    `\n\nPaper record: ${st.stats.closed} closed, total ${sar(st.stats.pnlSar)}; open ${sar(st.stats.openPnlSar)}.\n` +
    `Fills at next open, ${(st.config.costPct * 100).toFixed(2)}% round-trip cost. Backtest-based; not investment advice.`;

  return { subject, html, text };
}

// Called by the end-of-day cron: advance the portfolio, then email the summary.
export async function runStrategyDaily(opts: { email?: boolean } = {}): Promise<Record<string, unknown>> {
  const run = await runStrategy();
  let sent = false;
  let error: string | undefined;
  // Only email when a new day was processed, so a retry never sends twice.
  if (opts.email !== false && run.processed.length > 0) {
    const m = await buildStrategyEmail();
    if (m) {
      const r = await sendEmail(m.subject, m.html, m.text);
      sent = r.ok;
      error = r.ok ? undefined : r.error;
    }
  }
  return {
    processed: run.processed,
    note: run.note,
    gateOn: run.latest?.gateOn,
    buys: run.latest?.buys,
    sells: run.latest?.sells,
    sent,
    error,
  };
}
