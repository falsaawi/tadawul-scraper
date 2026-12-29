"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AreaChart, Area, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import { Wallet, TrendingUp, Activity, Target } from "lucide-react";

interface Overview {
  netWorth: {
    total: number;
    investments: number;
    watches: number;
    investmentsPnl: number;
    investmentsPnlPct: number;
  };
  history: { date: string; total: number; investments: number; watches: number }[];
  strategy: {
    date: string;
    gateOn: boolean;
    gapPct: number;
    open: number;
    maxPositions: number;
    buys: number;
    sells: number;
    closed: number;
    winRate: number;
    pnlSar: number;
  } | null;
}

const sar = (v: number) => Math.round(v).toLocaleString("en-US") + " SAR";
const sarSigned = (v: number) => (v >= 0 ? "+" : "") + sar(v);
const pct = (v: number) => (v >= 0 ? "+" : "") + (v * 100).toFixed(2) + "%";
const pos = (v: number) => (v >= 0 ? "text-green-400" : "text-red-400");

export function OverviewStrip() {
  const [ov, setOv] = useState<Overview | null>(null);

  useEffect(() => {
    fetch("/api/overview")
      .then((r) => r.json())
      .then(setOv)
      .catch(() => {});
  }, []);

  if (!ov) return null;
  const nw = ov.netWorth;
  const st = ov.strategy;
  const curve = ov.history.map((h) => ({ date: h.date.slice(5), total: Math.round(h.total) }));

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-border">
        {/* Net worth + sparkline */}
        <Link href="/collection" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Wallet className="h-3.5 w-3.5" /> Net worth
          </div>
          <div className="text-2xl font-bold text-foreground mt-0.5">{sar(nw.total)}</div>
          <div className="text-[11px] text-muted-foreground">
            Inv {sar(nw.investments)} · Watches {sar(nw.watches)}
          </div>
          {curve.length > 1 && (
            <div className="h-10 mt-1 -mx-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={curve}>
                  <defs>
                    <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <YAxis domain={["dataMin", "dataMax"]} hide />
                  <Tooltip
                    contentStyle={{ background: "hsl(222 47% 9%)", border: "1px solid hsl(215 20% 16%)", borderRadius: 8, fontSize: 11 }}
                    formatter={(v) => [sar(Number(v)), "Net worth"]}
                  />
                  <Area type="monotone" dataKey="total" stroke="#818cf8" fill="url(#nwGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Link>

        {/* Investment P/L */}
        <Link href="/portfolio" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <TrendingUp className="h-3.5 w-3.5" /> Investments P/L
          </div>
          <div className={`text-2xl font-bold mt-0.5 ${pos(nw.investmentsPnl)}`}>{sarSigned(nw.investmentsPnl)}</div>
          <div className={`text-[11px] ${pos(nw.investmentsPnlPct)}`}>{pct(nw.investmentsPnlPct)} on cost</div>
        </Link>

        {/* New-high strategy: market filter */}
        <Link href="/scanner" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Activity className="h-3.5 w-3.5" /> Market filter
          </div>
          {st ? (
            <>
              <div className={`text-2xl font-bold mt-0.5 ${st.gateOn ? "text-green-400" : "text-amber-400"}`}>
                {st.gateOn ? "ON" : "OFF"}
              </div>
              <div className="text-[11px] text-muted-foreground">
                index {pct(st.gapPct)} vs 200-day avg · {st.gateOn ? `${st.buys} to buy, ${st.sells} to sell` : "no buying"}
              </div>
            </>
          ) : (
            <>
              <div className="text-2xl font-bold text-foreground mt-0.5">-</div>
              <div className="text-[11px] text-muted-foreground">first update after the next close</div>
            </>
          )}
        </Link>

        {/* New-high strategy: paper portfolio */}
        <Link href="/scanner" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Target className="h-3.5 w-3.5" /> Strategy P/L
          </div>
          <div className={`text-2xl font-bold mt-0.5 ${st && (st.closed || st.open) ? pos(st.pnlSar) : "text-foreground"}`}>
            {st && (st.closed || st.open) ? sarSigned(st.pnlSar) : "0 SAR"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            {st ? `${st.open} of ${st.maxPositions} positions open · ${st.closed} closed` : "paper portfolio"}
          </div>
        </Link>
      </div>
    </div>
  );
}
