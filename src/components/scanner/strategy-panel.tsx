"use client";

import { useEffect, useState } from "react";
import { Target, Loader2 } from "lucide-react";

type Held = {
  id: number;
  symbol: string;
  name: string | null;
  entryDate: string | null;
  entryPrice: number | null;
  lastPrice: number | null;
  status: string;
  exitReason: string | null;
  openPct: number | null;
};
type Closed = {
  id: number;
  symbol: string;
  name: string | null;
  entryDate: string | null;
  entryPrice: number | null;
  exitDate: string | null;
  exitPrice: number | null;
  exitReason: string | null;
  netPct: number | null;
};
type High = { symbol: string; name: string | null; close: number; medVal: number };
type State = {
  config: { maxPositions: number; stake: number; costPct: number };
  latest: {
    date: string;
    gateOn: boolean;
    gapPct: number;
    liquidCount: number;
    newHighs: High[];
    buys: string[];
    sells: { symbol: string; reason: string }[];
  } | null;
  freeSlots: number;
  held: Held[];
  closed: Closed[];
  stats: { closed: number; winRate: number; avgNet: number; pnlSar: number; openPnlSar: number };
};

const pct = (v: number | null, dp = 2) => (v == null ? "-" : (v >= 0 ? "+" : "") + (v * 100).toFixed(dp) + "%");
const sar = (v: number) => (v >= 0 ? "+" : "-") + Math.abs(Math.round(v)).toLocaleString("en-US") + " SAR";
const cls = (v: number | null) => ((v ?? 0) >= 0 ? "text-green-400" : "text-red-400");
const th = "px-3 py-2 text-left text-[11px] uppercase tracking-wider text-muted-foreground font-medium";
const td = "px-3 py-2";

// New-high strategy: market filter, tomorrow's orders, open positions and the
// paper record. Computed once a day after the close by the end-of-day cron.
export function StrategyPanel() {
  const [st, setSt] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/strategy")
      .then((r) => r.json())
      .then((j) => (j.error ? setFailed(true) : setSt(j)))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return null;
  const d = st?.latest;
  const nameOf = new Map<string, string>();
  for (const h of d?.newHighs ?? []) if (h.name) nameOf.set(h.symbol, h.name);
  for (const x of st?.held ?? []) if (x.name) nameOf.set(x.symbol, x.name);
  const closeOf = new Map((d?.newHighs ?? []).map((h) => [h.symbol, h.close]));

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="px-4 py-3 border-b border-border flex flex-wrap items-center gap-2">
        <Target className="h-4 w-4 text-primary" />
        <h2 className="font-semibold text-foreground">New-high strategy</h2>
        <span className="text-xs text-muted-foreground">
          (paper portfolio · one update a day after the close{d ? ` · as of ${d.date}` : ""})
        </span>
      </div>

      {!st ? (
        <div className="py-8 text-center text-muted-foreground text-sm">
          <Loader2 className="h-4 w-4 animate-spin inline mr-2" /> Loading…
        </div>
      ) : !d ? (
        <div className="px-4 py-6 text-sm text-muted-foreground">
          No run yet. The first update arrives after the next market close (15:30 Riyadh).
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-border">
            <div className="bg-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Market filter</div>
              <div className={`text-2xl font-bold mt-0.5 ${d.gateOn ? "text-green-400" : "text-amber-400"}`}>
                {d.gateOn ? "ON" : "OFF"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                index {pct(d.gapPct, 1)} vs 200-day average
              </div>
            </div>
            <div className="bg-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Open positions</div>
              <div className="text-2xl font-bold text-foreground mt-0.5">
                {st.held.length} <span className="text-base text-muted-foreground">of {st.config.maxPositions}</span>
              </div>
              <div className={`text-[11px] ${st.held.length ? cls(st.stats.openPnlSar) : "text-muted-foreground"}`}>
                {st.held.length ? `${sar(st.stats.openPnlSar)} open` : "all in cash"}
              </div>
            </div>
            <div className="bg-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Closed-trade P/L</div>
              <div className={`text-2xl font-bold mt-0.5 ${st.stats.closed ? cls(st.stats.pnlSar) : "text-foreground"}`}>
                {st.stats.closed ? sar(st.stats.pnlSar) : "0 SAR"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {st.stats.closed
                  ? `${st.stats.closed} trades · ${(st.stats.winRate * 100).toFixed(0)}% winners · avg ${pct(st.stats.avgNet)}`
                  : "no closed trades yet"}
              </div>
            </div>
            <div className="bg-card p-4">
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">New 52-week highs</div>
              <div className="text-2xl font-bold text-foreground mt-0.5">{d.newHighs.length}</div>
              <div className="text-[11px] text-muted-foreground">of {d.liquidCount} liquid stocks</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-border border-t border-border">
            <div className="bg-card p-4">
              <div className="text-sm font-semibold text-foreground mb-1">Buy at the next open</div>
              {!d.gateOn ? (
                <div className="text-sm text-muted-foreground">None. The market filter is off, so the strategy stays out.</div>
              ) : d.buys.length === 0 ? (
                <div className="text-sm text-muted-foreground">None. No liquid stock closed at a new 52-week high.</div>
              ) : (
                <>
                  <div className="text-xs text-muted-foreground mb-2">
                    {st.freeSlots} free slot{st.freeSlots === 1 ? "" : "s"}; buy in this order until they are filled.
                  </div>
                  <ol className="space-y-1 text-sm">
                    {d.buys.map((s, i) => (
                      <li key={s} className={i >= st.freeSlots ? "text-muted-foreground" : "text-foreground"}>
                        <span className="text-muted-foreground mr-2">{i + 1}.</span>
                        <span className="font-mono font-semibold">{s}</span> {nameOf.get(s) ?? ""}
                        {closeOf.get(s) != null && (
                          <span className="text-muted-foreground"> · close {closeOf.get(s)!.toFixed(2)}</span>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
            <div className="bg-card p-4">
              <div className="text-sm font-semibold text-foreground mb-1">Sell at the next open</div>
              {d.sells.length === 0 ? (
                <div className="text-sm text-muted-foreground">None.</div>
              ) : (
                <ul className="space-y-1 text-sm">
                  {d.sells.map((s) => (
                    <li key={s.symbol} className="text-foreground">
                      <span className="font-mono font-semibold">{s.symbol}</span> {nameOf.get(s.symbol) ?? ""}
                      <span className="text-muted-foreground"> · {s.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {st.held.length > 0 && (
            <div className="border-t border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className={th}>Open position</th>
                    <th className={th}>Bought</th>
                    <th className={`${th} text-right`}>Entry</th>
                    <th className={`${th} text-right`}>Last close</th>
                    <th className={`${th} text-right`}>P/L after costs</th>
                  </tr>
                </thead>
                <tbody>
                  {st.held.map((x) => (
                    <tr key={x.id} className="border-b border-border/50">
                      <td className={td}>
                        <span className="font-mono font-semibold text-foreground">{x.symbol}</span>{" "}
                        <span className="text-muted-foreground">{x.name}</span>
                        {x.status === "exiting" && <span className="ml-2 text-[11px] text-amber-400">selling at next open</span>}
                      </td>
                      <td className={`${td} text-muted-foreground`}>{x.entryDate}</td>
                      <td className={`${td} text-right`}>{x.entryPrice?.toFixed(2) ?? "-"}</td>
                      <td className={`${td} text-right`}>{x.lastPrice?.toFixed(2) ?? "-"}</td>
                      <td className={`${td} text-right font-semibold ${cls(x.openPct)}`}>{pct(x.openPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!d.gateOn && d.newHighs.length > 0 && (
            <div className="border-t border-border px-4 py-3 text-sm">
              <span className="text-muted-foreground">New highs today, not bought while the filter is off: </span>
              {d.newHighs.map((h) => `${h.symbol}${h.name ? " " + h.name : ""}`).join(", ")}
            </div>
          )}

          {st.closed.length > 0 && (
            <div className="border-t border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className={th}>Closed trade</th>
                    <th className={th}>Bought</th>
                    <th className={th}>Sold</th>
                    <th className={th}>Why sold</th>
                    <th className={`${th} text-right`}>Net</th>
                  </tr>
                </thead>
                <tbody>
                  {st.closed.slice(0, 50).map((x) => (
                    <tr key={x.id} className="border-b border-border/50">
                      <td className={td}>
                        <span className="font-mono font-semibold text-foreground">{x.symbol}</span>{" "}
                        <span className="text-muted-foreground">{x.name}</span>
                      </td>
                      <td className={`${td} text-muted-foreground`}>
                        {x.entryDate} @ {x.entryPrice?.toFixed(2)}
                      </td>
                      <td className={`${td} text-muted-foreground`}>
                        {x.exitDate} @ {x.exitPrice?.toFixed(2)}
                      </td>
                      <td className={`${td} text-muted-foreground`}>{x.exitReason}</td>
                      <td className={`${td} text-right font-semibold ${cls(x.netPct)}`}>{pct(x.netPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-4 py-3 text-[11px] text-muted-foreground border-t border-border italic">
            Rules: buy a liquid stock when it closes above its 52-week high and the market index is above its 200-day
            average; sell when it closes below its own 50-day average or the filter turns off; at most{" "}
            {st.config.maxPositions} positions of {st.config.stake.toLocaleString("en-US")} SAR. Paper trades fill at
            the next open and pay {(st.config.costPct * 100).toFixed(2)}% per round trip. In a 2011–2026 backtest
            these rules returned about 8% a year after costs (buy-and-hold: about 4%), with 39% of trades winning and
            a worst drop of 34%; the backtest only covers stocks still listed today. Not investment advice.
          </div>
        </>
      )}
    </div>
  );
}
