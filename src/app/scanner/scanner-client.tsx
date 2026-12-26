"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Radar,
  RefreshCw,
  Loader2,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  Circle,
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
  dontChase: Sig[];
}

export function ScannerClient() {
  const [data, setData] = useState<ScanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/scanner");
      const j = await r.json();
      setData(j);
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
              <th className="px-3 py-2 text-right font-medium">Day %</th>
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
                    {s.dayChg != null ? (s.dayChg > 0 ? "+" : "") + s.dayChg + "%" : "—"}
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

      {/* Honest framing */}
      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80 flex gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
        <div>
          <span className="font-semibold text-amber-300">Execution-timing aid, not a trading signal.</span>{" "}
          Backtest on 60 days of 5-min data: the Tadawul intraday tape mean-reverts (sharp moves fade),
          but <span className="font-semibold">market-order</span> trading of these signals <span className="font-semibold">lost ~23%</span> to
          spread + commission. Only <span className="font-semibold">passive limit orders</span> (buy at the
          bid on dips, sell at the offer) were marginally positive (~+3% before realistic fills). Use this
          to time entries you already intend to make — <span className="font-semibold">don&apos;t chase</span>,
          accumulate on dips with limits. Updates every 5 min during Riyadh trading hours. Not investment advice.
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
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <Table
              title="Dip-buy watch"
              icon={<TrendingDown className="h-4 w-4 text-green-400" />}
              rows={data?.dipBuy ?? []}
              tone="buy"
              showPlan
              note="Ranked best-first by setup quality (dip size, tight spread, buyer support, near day-low, liquidity). Entry = passive limit at the bid · Target = ~half the drop reverting · Stop = ~0.6% below entry. Suggestions, not advice — never market-buy."
            />
            <Table
              title="Don't chase"
              icon={<TrendingUp className="h-4 w-4 text-red-400" />}
              rows={data?.dontChase ?? []}
              tone="avoid"
              note="Sharp up-ticks / new highs / top-of-range — historically fade over the next 5–15 min. Avoid market-buying; scale in later on weakness."
            />
          </div>
        </>
      )}
    </div>
  );
}
