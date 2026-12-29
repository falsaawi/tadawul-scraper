// New-high strategy — pure engine (no database, no I/O).
//
// Rules (backtested on 2011-2026 daily data, see commit message):
//   Market filter : equal-weight index of liquid stocks is above its 200-day average.
//   Buy signal    : a liquid stock closes above its previous 52-week high
//                   (split/bonus-adjusted), while the market filter is on.
//   Entry / exit  : buy at the next day's open; sell at the next open after the
//                   stock closes below its own 50-day average, or after the
//                   market filter turns off.
//   Sizing        : at most 10 positions, equal size.
//
// Everything here works on a "panel": one array per symbol, indexed by trading
// day, with NaN where a value is missing.

export const CFG = {
  NPOS: 10, // maximum simultaneous positions
  SIDE: 0.0025, // cost per side: 0.155% commission + ~0.095% spread/slippage
  MIN_VALUE: 5e6, // SAR traded per day (20-day median) to count as liquid
  MIN_PRICE: 5, // SAR
  LIQ_WINDOW: 20,
  HIGH_LOOKBACK: 252, // trading days in "52 weeks"
  MIN_HISTORY: 240, // of those 252 days, how many must have a price
  EXIT_MA: 50,
  GATE_MA: 200,
  MAX_RET: 0.35, // daily % changes beyond this are treated as bad data
  STAKE: 10000, // SAR per position, for the SAR view of the paper record
} as const;

export type PriceRow = {
  symbol: string;
  date: string; // YYYY-MM-DD
  open: number | null;
  close: number | null;
  changePct: number | null; // reported daily % change (already adjusted for corporate actions)
  value: number | null; // SAR traded
};

export type Panel = {
  dates: string[];
  symbols: string[];
  close: Float64Array[]; // [symbol][day]
  open: Float64Array[];
  ret: Float64Array[]; // daily return as a fraction
  value: Float64Array[];
};

export type Signals = {
  ready: Uint8Array; // [day] enough history loaded to trust this day
  gate: Uint8Array; // [day] market filter on
  gap: Float64Array; // [day] index / 200-day average - 1
  liquidCount: Int32Array; // [day]
  adj: Float64Array[]; // [symbol][day] adjusted price index
  ma: Float64Array[]; // [symbol][day] 50-day average of adj
  medVal: Float64Array[]; // [symbol][day] 20-day median SAR traded
  liquid: Uint8Array[]; // [symbol][day]
  newHigh: Uint8Array[]; // [symbol][day] liquid and above the prior 52-week high
};

const num = (v: number | null | undefined): number =>
  v == null || !Number.isFinite(v) ? NaN : v;

export function buildPanel(rows: PriceRow[]): Panel {
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const symbols = [...new Set(rows.map((r) => r.symbol))].sort();
  const di = new Map(dates.map((d, i) => [d, i]));
  const si = new Map(symbols.map((s, i) => [s, i]));
  const T = dates.length;
  const mk = () => symbols.map(() => new Float64Array(T).fill(NaN));
  const close = mk();
  const open = mk();
  const ret = mk();
  const value = mk();
  for (const r of rows) {
    const s = si.get(r.symbol)!;
    const t = di.get(r.date)!;
    close[s][t] = num(r.close);
    open[s][t] = num(r.open);
    const x = num(r.changePct) / 100;
    ret[s][t] = Math.abs(x) > CFG.MAX_RET ? NaN : x;
    value[s][t] = num(r.value);
  }
  return { dates, symbols, close, open, ret, value };
}

function median(xs: number[]): number {
  if (xs.length === 0) return NaN;
  xs.sort((a, b) => a - b);
  const m = xs.length >> 1;
  return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

export function computeSignals(p: Panel): Signals {
  const T = p.dates.length;
  const S = p.symbols.length;
  const adj: Float64Array[] = [];
  const ma: Float64Array[] = [];
  const medVal: Float64Array[] = [];
  const liquid: Uint8Array[] = [];
  const newHigh: Uint8Array[] = [];

  for (let s = 0; s < S; s++) {
    const c = p.close[s];
    const r = p.ret[s];
    // Adjusted price index: chain the reported daily % changes from the first
    // day that has a close. Raw prices are not adjusted for splits; this is.
    const a = new Float64Array(T).fill(NaN);
    let first = -1;
    for (let t = 0; t < T; t++) if (Number.isFinite(c[t])) { first = t; break; }
    if (first >= 0) {
      let level = 1;
      for (let t = first; t < T; t++) {
        if (t > first && Number.isFinite(r[t])) level *= 1 + r[t];
        a[t] = Number.isFinite(c[t]) ? level : NaN;
      }
    }
    adj.push(a);

    // 50-day average of the adjusted price (ignoring missing days).
    const m = new Float64Array(T).fill(NaN);
    for (let t = CFG.EXIT_MA - 1; t < T; t++) {
      let sum = 0;
      let n = 0;
      for (let k = t - CFG.EXIT_MA + 1; k <= t; k++) if (Number.isFinite(a[k])) { sum += a[k]; n++; }
      if (n > 0) m[t] = sum / n;
    }
    ma.push(m);

    // 20-day median SAR traded, and the liquid flag.
    const mv = new Float64Array(T).fill(NaN);
    const lq = new Uint8Array(T);
    for (let t = CFG.LIQ_WINDOW - 1; t < T; t++) {
      const xs: number[] = [];
      for (let k = t - CFG.LIQ_WINDOW + 1; k <= t; k++) if (Number.isFinite(p.value[s][k])) xs.push(p.value[s][k]);
      mv[t] = median(xs);
      lq[t] = mv[t] >= CFG.MIN_VALUE && c[t] >= CFG.MIN_PRICE ? 1 : 0;
    }
    medVal.push(mv);
    liquid.push(lq);

    // Fresh 52-week high: today's adjusted close is above the highest of the
    // previous 252 trading days, and the stock has (nearly) a full year of prices.
    const nh = new Uint8Array(T);
    for (let t = CFG.HIGH_LOOKBACK; t < T; t++) {
      if (!lq[t] || !Number.isFinite(a[t])) continue;
      let hi = -Infinity;
      let n = 0;
      for (let k = t - CFG.HIGH_LOOKBACK; k < t; k++) if (Number.isFinite(a[k])) { n++; if (a[k] > hi) hi = a[k]; }
      if (n >= CFG.MIN_HISTORY && a[t] > hi) nh[t] = 1;
    }
    newHigh.push(nh);
  }

  // Equal-weight index of liquid stocks, and the market filter.
  const idx = new Float64Array(T);
  const liquidCount = new Int32Array(T);
  let level = 1;
  for (let t = 0; t < T; t++) {
    let sum = 0;
    let n = 0;
    for (let s = 0; s < S; s++) {
      if (!liquid[s][t]) continue;
      liquidCount[t]++;
      const x = p.ret[s][t];
      if (Number.isFinite(x)) { sum += x; n++; }
    }
    if (n > 0) level *= 1 + sum / n;
    idx[t] = level;
  }
  const gate = new Uint8Array(T);
  const gap = new Float64Array(T).fill(NaN);
  const ready = new Uint8Array(T);
  let run = 0;
  for (let t = 0; t < T; t++) {
    run += idx[t];
    if (t >= CFG.GATE_MA) run -= idx[t - CFG.GATE_MA];
    if (t >= CFG.GATE_MA - 1) {
      const avg = run / CFG.GATE_MA;
      gap[t] = idx[t] / avg - 1;
      gate[t] = idx[t] > avg ? 1 : 0;
    }
    // The index is flat for the first LIQ_WINDOW days of whatever history was
    // loaded, so the 200-day average is only clean after that warm-up; the
    // 52-week high needs HIGH_LOOKBACK prior days.
    ready[t] = t >= Math.max(CFG.HIGH_LOOKBACK, CFG.GATE_MA + CFG.LIQ_WINDOW) ? 1 : 0;
  }
  return { ready, gate, gap, liquidCount, adj, ma, medVal, liquid, newHigh };
}

export type PositionStatus = "pending" | "open" | "exiting" | "closed" | "skipped";

export type Position = {
  id?: number;
  symbol: string;
  name: string | null;
  rank: number; // order among the same day's buy candidates (0 = most liquid)
  signalDate: string; // the close that triggered the buy
  entryDate: string | null;
  entryPrice: number | null; // open of entryDate, rebased if a split happens later
  lastDate: string | null;
  lastPrice: number | null; // latest close, for marking open positions
  exitSignalDate: string | null;
  exitReason: string | null;
  exitDate: string | null;
  exitPrice: number | null;
  netPct: number | null; // after costs, as a fraction
  status: PositionStatus;
  dirty?: boolean; // changed by stepDay and needs saving
};

export type DaySummary = {
  date: string;
  gateOn: boolean;
  gapPct: number;
  liquidCount: number;
  newHighs: Array<{ symbol: string; close: number; medVal: number }>;
  buys: string[]; // queued to buy at the next open, in priority order
  sells: Array<{ symbol: string; reason: string }>; // queued to sell at the next open
  filledBuys: Array<{ symbol: string; price: number }>; // executed at today's open
  filledSells: Array<{ symbol: string; price: number; netPct: number }>;
  openCount: number;
};

export function netReturn(entry: number, exit: number): number {
  return (exit / entry) * (1 - CFG.SIDE) * (1 - CFG.SIDE) - 1;
}

// Advance the paper portfolio by one trading day (index t, after its close).
// Mutates and returns `positions`; new positions are appended.
export function stepDay(
  positions: Position[],
  p: Panel,
  sg: Signals,
  t: number,
  names?: Map<string, string>
): { positions: Position[]; day: DaySummary } {
  const date = p.dates[t];
  const si = new Map(p.symbols.map((s, i) => [s, i]));
  const filledBuys: DaySummary["filledBuys"] = [];
  const filledSells: DaySummary["filledSells"] = [];
  const held = () => positions.filter((x) => x.status === "open" || x.status === "exiting");

  // 1) Splits / bonus issues: keep the entry price on the same basis as today's price.
  for (const x of held()) {
    const s = si.get(x.symbol);
    if (s == null || t === 0 || x.entryPrice == null || !(x.entryDate! < date)) continue;
    const c = p.close[s][t];
    const pc = p.close[s][t - 1];
    const r = p.ret[s][t];
    if (!Number.isFinite(c) || !Number.isFinite(pc) || !Number.isFinite(r) || pc <= 0) continue;
    const raw = c / pc - 1;
    if (Math.abs(raw - r) > 0.02) {
      x.entryPrice *= (1 + raw) / (1 + r);
      x.dirty = true;
    }
  }

  // 2) Sells queued at an earlier close execute at today's open.
  for (const x of positions) {
    if (x.status !== "exiting" || !(x.exitSignalDate! < date)) continue;
    const s = si.get(x.symbol);
    const o = s == null ? NaN : p.open[s][t];
    if (!Number.isFinite(o) || o <= 0 || x.entryPrice == null) continue; // no open today: try again tomorrow
    x.exitDate = date;
    x.exitPrice = o;
    x.netPct = netReturn(x.entryPrice, o);
    x.status = "closed";
    x.dirty = true;
    filledSells.push({ symbol: x.symbol, price: o, netPct: x.netPct });
  }

  // 3) Buys queued at an earlier close execute at today's open, most liquid
  //    first, while there is a free slot.
  const pending = positions
    .filter((x) => x.status === "pending" && x.signalDate < date)
    .sort((a, b) => a.rank - b.rank);
  for (const x of pending) {
    const s = si.get(x.symbol);
    const o = s == null ? NaN : p.open[s][t];
    const already = held().some((h) => h.symbol === x.symbol);
    if (held().length >= CFG.NPOS || already || !Number.isFinite(o) || o <= 0) {
      x.status = "skipped";
    } else {
      x.status = "open";
      x.entryDate = date;
      x.entryPrice = o;
      filledBuys.push({ symbol: x.symbol, price: o });
    }
    x.dirty = true;
  }

  // 4) Mark held positions at today's close.
  for (const x of held()) {
    const s = si.get(x.symbol);
    const c = s == null ? NaN : p.close[s][t];
    if (Number.isFinite(c)) {
      x.lastPrice = c;
      x.lastDate = date;
      x.dirty = true;
    }
  }

  // 5) Decisions at today's close, for tomorrow's open.
  const gateOn = sg.gate[t] === 1;
  const sells: DaySummary["sells"] = [];
  for (const x of positions) {
    if (x.status !== "open") continue;
    const s = si.get(x.symbol);
    const a = s == null ? NaN : sg.adj[s][t];
    const m = s == null ? NaN : sg.ma[s][t];
    const below = Number.isFinite(a) && Number.isFinite(m) && a < m;
    if (below || !gateOn) {
      x.status = "exiting";
      x.exitSignalDate = date;
      x.exitReason = below ? "closed below its 50-day average" : "market filter turned off";
      x.dirty = true;
      sells.push({ symbol: x.symbol, reason: x.exitReason });
    }
  }

  const newHighs: DaySummary["newHighs"] = [];
  for (let s = 0; s < p.symbols.length; s++) {
    if (sg.newHigh[s][t]) newHighs.push({ symbol: p.symbols[s], close: p.close[s][t], medVal: sg.medVal[s][t] });
  }
  newHighs.sort((a, b) => b.medVal - a.medVal);

  const buys: string[] = [];
  if (gateOn) {
    const heldSyms = new Set(held().map((h) => h.symbol));
    let rank = 0;
    for (const c of newHighs) {
      if (heldSyms.has(c.symbol)) continue;
      positions.push({
        symbol: c.symbol,
        name: names?.get(c.symbol) ?? null,
        rank: rank++,
        signalDate: date,
        entryDate: null,
        entryPrice: null,
        lastDate: null,
        lastPrice: null,
        exitSignalDate: null,
        exitReason: null,
        exitDate: null,
        exitPrice: null,
        netPct: null,
        status: "pending",
        dirty: true,
      });
      buys.push(c.symbol);
    }
  }

  return {
    positions,
    day: {
      date,
      gateOn,
      gapPct: sg.gap[t],
      liquidCount: sg.liquidCount[t],
      newHighs,
      buys,
      sells,
      filledBuys,
      filledSells,
      openCount: positions.filter((x) => x.status === "open").length,
    },
  };
}
