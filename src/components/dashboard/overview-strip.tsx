"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AreaChart, Area, ResponsiveContainer, Tooltip, YAxis } from "recharts";
import { Wallet, TrendingUp, Activity, Bell } from "lucide-react";

interface Overview {
  netWorth: {
    total: number;
    investments: number;
    watches: number;
    investmentsPnl: number;
    investmentsPnlPct: number;
  };
  history: { date: string; total: number; investments: number; watches: number }[];
  track: { days: number; trades: number; winRate: number; pnlSar: number; alphaPct: number; hasMarket: boolean };
  todayAlerts: number;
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

        {/* Alert strategy */}
        <Link href="/scanner" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Activity className="h-3.5 w-3.5" /> Alert strategy
          </div>
          <div className={`text-2xl font-bold mt-0.5 ${pos(ov.track.pnlSar)}`}>{sarSigned(ov.track.pnlSar)}</div>
          <div className="text-[11px] text-muted-foreground">
            {ov.track.trades} trades · {(ov.track.winRate * 100).toFixed(0)}% win
            {ov.track.hasMarket && (
              <> · <span className={pos(ov.track.alphaPct)}>alpha {pct(ov.track.alphaPct)}</span></>
            )}
          </div>
        </Link>

        {/* Today's alerts */}
        <Link href="/scanner" className="bg-card p-4 hover:bg-accent/40 transition-colors">
          <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Bell className="h-3.5 w-3.5" /> Alerts today
          </div>
          <div className="text-2xl font-bold text-foreground mt-0.5">{ov.todayAlerts}</div>
          <div className="text-[11px] text-muted-foreground">dip-buys emailed</div>
        </Link>
      </div>
    </div>
  );
}
