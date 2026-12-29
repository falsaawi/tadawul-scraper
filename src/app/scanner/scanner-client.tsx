"use client";

import { Fragment, useEffect, useState, useCallback } from "react";
import { StrategyPanel } from "@/components/scanner/strategy-panel";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import {
  Radar,
  RefreshCw,
  Loader2,
  TrendingDown,
  AlertTriangle,
  Circle,
  History,
  ChevronRight,
  Download,
} from "lucide-react";

interface Sig {
  symbol: string;
  name: string | null;
  price: number;
  ret5: number | null;
  dayChg: number | null;
  spreadBps: number | null;
  rangePos: number | null;
  imb: number | null;
  trades: number;
  bid: number | null;
  ask: number | null;
  entry: number | null;
  target: number | null;
  stop: number | null;
  rank: number | null;
}
interface ScanData {
  asOf: string | null;
  ageMinutes: number | null;
  fresh: boolean;
  universe: number;
  dipBuy: Sig[];
}
interface AggStat {
  n: number;
  wins: number;
  winRate: number;
  avgNet: number;
  sumNet: number;
  best: number;
  worst: number;
  pnl: number;
}
interface TrackTrade {
  symbol: string;
  name: string | null;
  entry: number;
  exit: number;
  exitType: string;
  netPct: number;
}
interface DayStat {
  date: string;
  n: number;
  winRate: number;
  sumNet: number;
  pnl: number;
  cumPnl: number;
  stratPct: number;
  mktPct: number | null;
  stratCumPct: number;
  mktCumPct: number;
  trades: TrackTrade[];
}
interface TrackData {
  stake: number;
  accumulated: AggStat;
  days: DayStat[];
  benchmark: { stratCumPct: number; mktCumPct: number; alphaPct: number; hasMarket: boolean };
}

const fmtPct = (v: number) => (v >= 0 ? "+" : "") + (v * 100).toFixed(2) + "%";
const fmtSar = (v: number) =>
  (v >= 0 ? "+" : "") + Math.round(v).toLocaleString("en-US") + " SAR";
const posCls = (v: number) => (v >= 0 ? "text-green-400" : "text-red-400");

export function ScannerClient() {
  const [data, setData] = useState<ScanData | null>(null);
  const [track, setTrack] = useState<TrackData | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, tr] = await Promise.all([fetch("/api/scanner"), fetch("/api/track")]);
      const j = await r.json();
      setData(j);
      try {
        setTrack(await tr.json());
      } catch {}
      setUpdated(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 5 * 60 * 1000); // refresh every 5 min
    return () => clearInterval(t);
  }, [load]);

  const downloadCsv = useCallback(() => {
    if (!track) return;
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ["date", "symbol", "name", "entry", "exit", "exitType", "netPct", "pnlSar"];
    const lines = [header.join(",")];
    for (const d of track.days) {
      for (const t of d.trades) {
        lines.push(
          [
            d.date,
            t.symbol,
            esc(t.name ?? ""),
            t.entry.toFixed(2),
            t.exit.toFixed(2),
            t.exitType,
            (t.netPct * 100).toFixed(3),
            Math.round(t.netPct * track.stake),
          ].join(",")
        );
      }
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tadawul-track-record-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [track]);

  const Table = ({
    title,
    icon,
    rows,
    tone,
    note,
    showPlan,
  }: {
    title: string;
    icon: React.ReactNode;
    rows: Sig[];
    tone: "buy" | "avoid";
    note: string;
    showPlan?: boolean;
  }) => (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="font-semibold text-foreground">{title}</h2>
          <span className="text-xs text-muted-foreground">({rows.length})</span>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">{note}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-xs border-b border-border">
            <tr>
              <th className="px-3 py-2 text-right font-medium">#</th>
              <th className="px-3 py-2 text-left font-medium">Code</th>
              <th className="px-3 py-2 text-left font-medium">Name</th>
              <th className="px-3 py-2 text-right font-medium">Price</th>
              <th className="px-3 py-2 text-right font-medium">5m %</th>
              <th className="px-3 py-2 text-right font-medium">vs Yest %</th>
              <th className="px-3 py-2 text-right font-medium">Bid/Ask</th>
              <th className="px-3 py-2 text-right font-medium">Spr bps</th>
              <th className="px-3 py-2 text-right font-medium">Rng %</th>
              <th className="px-3 py-2 text-right font-medium">Imb</th>
              <th className="px-3 py-2 text-right font-medium">Trades</th>
              {showPlan && (
                <>
                  <th className="px-3 py-2 text-right font-medium text-green-400">Entry</th>
                  <th className="px-3 py-2 text-right font-medium text-green-400">Target</th>
                  <th className="px-3 py-2 text-right font-medium text-red-400">Stop</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={showPlan ? 14 : 11} className="px-3 py-6 text-center text-muted-foreground text-xs">
                  No signals right now.
                </td>
              </tr>
            ) : (
              rows.map((s) => (
                <tr key={s.symbol} className="border-b border-border/50 hover:bg-accent/40">
                  <td className="px-3 py-2 text-right font-semibold text-muted-foreground">{s.rank ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-foreground">{s.symbol}</td>
                  <td className="px-3 py-2 text-foreground max-w-[180px] truncate" title={s.name || ""}>
                    {s.name || "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-foreground">{s.price}</td>
                  <td
                    className={`px-3 py-2 text-right font-medium ${
                      tone === "buy" ? "text-red-400" : "text-green-400"
                    }`}
                  >
                    {s.ret5 != null ? (s.ret5 > 0 ? "+" : "") + s.ret5 + "%" : "—"}
                  </td>
                  <td
                    className={`px-3 py-2 text-right ${
                      (s.dayChg ?? 0) > 0 ? "text-green-400" : (s.dayChg ?? 0) < 0 ? "text-red-400" : "text-muted-foreground"
                    }`}
                  >
                    {s.trades > 0 && s.dayChg != null ? (s.dayChg > 0 ? "+" : "") + s.dayChg + "%" : "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-muted-foreground text-xs">
                    {s.bid ?? "—"}/{s.ask ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-muted-foreground">{s.spreadBps ?? "—"}</td>
                  <td className="px-3 py-2 text-right text-muted-foreground">{s.rangePos ?? "—"}</td>
                  <td
                    className={`px-3 py-2 text-right ${
                      (s.imb ?? 0) > 0.2 ? "text-green-400" : (s.imb ?? 0) < -0.2 ? "text-red-400" : "text-muted-foreground"
                    }`}
                  >
                    {s.imb ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-muted-foreground">{s.trades}</td>
                  {showPlan && (
                    <>
                      <td className="px-3 py-2 text-right font-medium text-green-400">{s.entry ?? "—"}</td>
                      <td className="px-3 py-2 text-right text-green-300">{s.target ?? "—"}</td>
                      <td className="px-3 py-2 text-right text-red-300">{s.stop ?? "—"}</td>
                    </>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radar className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-bold text-foreground">Intraday Scanner</h1>
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                data.fresh
                  ? "bg-green-500/10 text-green-400 border-green-500/20"
                  : "bg-amber-500/10 text-amber-400 border-amber-500/20"
              }`}
            >
              <Circle className={`h-2 w-2 ${data.fresh ? "fill-green-400" : "fill-amber-400"}`} />
              {data.fresh ? "Live" : `Stale — market closed (${data.ageMinutes}m old)`}
            </span>
          )}
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent border border-border"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      </div>

      <StrategyPanel />

      {/* What the intraday list below is, and is not */}
      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80 flex gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
        <div>
          <span className="font-semibold text-amber-300">The intraday dip list below is information only.</span>{" "}
          Replayed over 186 trading days (Apr–Dec 2026), buying these dips lost money after commission and spread on
          about 97% of days, so the dip-buy emails were stopped on 29 Dec 2026. The list still updates every 5 min
          during Riyadh trading hours. Not investment advice.
        </div>
      </div>

      {loading && !data ? (
        <div className="py-12 text-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Scanning…
        </div>
      ) : (
        <>
          <div className="text-xs text-muted-foreground">
            {data?.asOf ? `Snapshot: ${new Date(data.asOf).toLocaleString("en-GB")} · ` : ""}
            {data?.universe ?? 0} liquid names scanned
            {updated ? ` · checked ${updated.toLocaleTimeString("en-GB")}` : ""}
          </div>
          <div className="grid grid-cols-1 gap-5">
            <Table
              title="Intraday dips (information only)"
              icon={<TrendingDown className="h-4 w-4 text-green-400" />}
              rows={data?.dipBuy ?? []}
              tone="buy"
              showPlan
              note="Ranked best-first by setup quality (dip size, tight spread, buyer support, near day-low, liquidity). vs Yest % = gain over yesterday's last trade (when traded). Entry = passive limit at the bid · Target = ~half the drop reverting · Stop = ~0.6% below entry. Shown for reference: buying these did not pay after costs."
            />
          </div>

          {/* Track record of the emailed dip-buy recommendations */}
          {track && track.accumulated.n > 0 && (
            <div className="rounded-lg border border-border bg-card overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex items-center gap-2">
                <History className="h-4 w-4 text-primary" />
                <h2 className="font-semibold text-foreground">Archive: dip-buy alert record</h2>
                <span className="text-xs text-muted-foreground">
                  (stopped 29 Dec 2026 · {track.days.length} day{track.days.length === 1 ? "" : "s"} · {track.stake.toLocaleString("en-US")} SAR/trade)
                </span>
                <button
                  onClick={() => setShowArchive((v) => !v)}
                  className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent border border-border"
                >
                  {showArchive ? "Hide" : "Show"}
                </button>
                <button
                  onClick={downloadCsv}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent border border-border"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
              </div>

              {showArchive && (
                <>
              {/* Accumulated stat cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-border">
                <div className="bg-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Accumulated P/L</div>
                  <div className={`text-2xl font-bold ${posCls(track.accumulated.pnl)}`}>{fmtSar(track.accumulated.pnl)}</div>
                </div>
                <div className="bg-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Win rate</div>
                  <div className="text-2xl font-bold text-foreground">{(track.accumulated.winRate * 100).toFixed(0)}%</div>
                  <div className="text-[11px] text-muted-foreground">{track.accumulated.wins}/{track.accumulated.n} trades</div>
                </div>
                <div className="bg-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Avg / trade</div>
                  <div className={`text-2xl font-bold ${posCls(track.accumulated.avgNet)}`}>{fmtPct(track.accumulated.avgNet)}</div>
                  <div className="text-[11px] text-muted-foreground">net of costs</div>
                </div>
                <div className="bg-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Best / Worst</div>
                  <div className="text-sm font-bold text-green-400">{fmtPct(track.accumulated.best)}</div>
                  <div className="text-sm font-bold text-red-400">{fmtPct(track.accumulated.worst)}</div>
                </div>
              </div>

              {/* Equity curve — cumulative P/L over time */}
              {(() => {
                const curve = track.days.map((d) => ({ date: d.date.slice(5), cum: Math.round(d.cumPnl) }));
                const last = curve.length ? curve[curve.length - 1].cum : 0;
                const col = last >= 0 ? "#22c55e" : "#ef4444";
                const cums = curve.map((c) => c.cum);
                const mn = Math.min(0, ...cums);
                const mx = Math.max(0, ...cums);
                const pad = Math.max(200, (mx - mn) * 0.15);
                const dom: [number, number] = [
                  Math.floor((mn - pad) / 100) * 100,
                  Math.ceil((mx + pad) / 100) * 100,
                ];
                const yfmt = (v: number) =>
                  Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + "k" : String(Math.round(v));
                return (
                  <div className="border-t border-border px-2 pt-4 pb-1">
                    <div className="px-2 text-xs text-muted-foreground mb-1">Cumulative P/L (SAR)</div>
                    <ResponsiveContainer width="100%" height={200}>
                      <AreaChart data={curve} margin={{ top: 5, right: 16, left: 4, bottom: 0 }}>
                        <defs>
                          <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={col} stopOpacity={0.25} />
                            <stop offset="95%" stopColor={col} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(215 20% 16%)" />
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: "hsl(215 16% 56%)" }} stroke="hsl(215 20% 16%)" />
                        <YAxis domain={dom} tick={{ fontSize: 10, fill: "hsl(215 16% 56%)" }} tickFormatter={yfmt} stroke="hsl(215 20% 16%)" width={44} />
                        <Tooltip
                          contentStyle={{ background: "hsl(222 47% 9%)", border: "1px solid hsl(215 20% 16%)", borderRadius: "8px", color: "hsl(210 40% 92%)", fontSize: 12 }}
                          formatter={(v) => [Math.round(Number(v)).toLocaleString("en-US") + " SAR", "Cumulative"]}
                          labelStyle={{ fontWeight: 600, color: "hsl(210 40% 92%)" }}
                        />
                        <ReferenceLine y={0} stroke="hsl(215 16% 56%)" strokeDasharray="4 4" />
                        <Area type="monotone" dataKey="cum" stroke={col} fill="url(#eqGrad)" strokeWidth={2} dot={{ r: 2, fill: col }} connectNulls />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                );
              })()}

              {/* Strategy vs market (TASI equal-weight proxy) */}
              {track.benchmark.hasMarket && (
                <div className="grid grid-cols-3 gap-px bg-border border-t border-border">
                  <div className="bg-card p-4">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Strategy (cum.)</div>
                    <div className={`text-xl font-bold ${posCls(track.benchmark.stratCumPct)}`}>{fmtPct(track.benchmark.stratCumPct)}</div>
                  </div>
                  <div className="bg-card p-4">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Market / TASI proxy</div>
                    <div className={`text-xl font-bold ${posCls(track.benchmark.mktCumPct)}`}>{fmtPct(track.benchmark.mktCumPct)}</div>
                  </div>
                  <div className="bg-card p-4">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Alpha vs market</div>
                    <div className={`text-xl font-bold ${posCls(track.benchmark.alphaPct)}`}>{fmtPct(track.benchmark.alphaPct)}</div>
                  </div>
                </div>
              )}

              {/* Per-day summary — click a day to expand its trades */}
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Day</th>
                      <th className="px-3 py-2 text-right font-medium">Trades</th>
                      <th className="px-3 py-2 text-right font-medium">Win %</th>
                      <th className="px-3 py-2 text-right font-medium">Mkt %</th>
                      <th className="px-3 py-2 text-right font-medium">Day P/L</th>
                      <th className="px-3 py-2 text-right font-medium">Cumulative</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...track.days].reverse().map((d) => {
                      const open = openDay === d.date;
                      return (
                        <Fragment key={d.date}>
                          <tr
                            onClick={() => setOpenDay(open ? null : d.date)}
                            className="border-t border-border cursor-pointer hover:bg-accent/50"
                          >
                            <td className="px-3 py-2 font-mono text-foreground">
                              <span className="inline-flex items-center gap-1.5">
                                <ChevronRight className={`h-3.5 w-3.5 text-muted-foreground transition-transform ${open ? "rotate-90" : ""}`} />
                                {d.date}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{d.n}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{(d.winRate * 100).toFixed(0)}%</td>
                            <td className={`px-3 py-2 text-right ${d.mktPct == null ? "text-muted-foreground" : posCls(d.mktPct)}`}>{d.mktPct == null ? "—" : fmtPct(d.mktPct)}</td>
                            <td className={`px-3 py-2 text-right font-medium ${posCls(d.pnl)}`}>{fmtSar(d.pnl)}</td>
                            <td className={`px-3 py-2 text-right font-bold ${posCls(d.cumPnl)}`}>{fmtSar(d.cumPnl)}</td>
                          </tr>
                          {open && (
                            <tr className="bg-muted/20">
                              <td colSpan={6} className="px-3 py-3">
                                <div className="text-xs text-muted-foreground mb-2">
                                  {d.n} trade{d.n === 1 ? "" : "s"} on {d.date}
                                </div>
                                <div className="overflow-x-auto rounded-md border border-border">
                                  <table className="w-full text-sm">
                                    <thead className="bg-card text-muted-foreground">
                                      <tr>
                                        <th className="px-3 py-2 text-left font-medium">Code</th>
                                        <th className="px-3 py-2 text-left font-medium">Name</th>
                                        <th className="px-3 py-2 text-right font-medium">Entry</th>
                                        <th className="px-3 py-2 text-right font-medium">Exit</th>
                                        <th className="px-3 py-2 text-center font-medium">Via</th>
                                        <th className="px-3 py-2 text-right font-medium">Net</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {d.trades.map((t) => (
                                        <tr key={t.symbol} className="border-t border-border">
                                          <td className="px-3 py-2 font-mono font-bold text-foreground">{t.symbol}</td>
                                          <td className="px-3 py-2 text-muted-foreground truncate max-w-[180px]">{t.name ?? "—"}</td>
                                          <td className="px-3 py-2 text-right text-foreground">{t.entry.toFixed(2)}</td>
                                          <td className="px-3 py-2 text-right text-foreground">{t.exit.toFixed(2)}</td>
                                          <td className="px-3 py-2 text-center text-xs text-muted-foreground">{t.exitType}</td>
                                          <td className={`px-3 py-2 text-right font-bold ${posCls(t.netPct)}`}>{fmtPct(t.netPct)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 text-[11px] text-muted-foreground border-t border-border italic">
                Click a day to see its trades. Each emailed dip-buy scored end-of-day: passive bid entry (assumes fill), exit at target/stop/close on 5-min data, {track.stake.toLocaleString("en-US")} SAR/trade, ~0.31% round-trip cost. Tracking only — not investment advice.
              </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
