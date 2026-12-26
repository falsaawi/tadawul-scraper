import { Header } from "@/components/layout/header";
import { WATCHES, collectionTotals, USD_TO_SAR, type Watch } from "@/lib/watch-collection";
import { Watch as WatchIcon, AlertTriangle } from "lucide-react";

export const dynamic = "force-dynamic";

function usd(n: number) {
  return "$" + n.toLocaleString("en-US");
}
function sar(n: number) {
  return (n * USD_TO_SAR).toLocaleString("en-US", { maximumFractionDigits: 0 }) + " SAR";
}
function confBadge(c: Watch["confidence"]) {
  const map = {
    high: "bg-green-500/10 text-green-400 border-green-500/20",
    medium: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    low: "bg-red-500/10 text-red-400 border-red-500/20",
  } as const;
  return map[c];
}

function Card({ w }: { w: Watch }) {
  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden flex flex-col">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/collection/watches/w${w.id}.jpg`}
        alt={`${w.brand} ${w.model}`}
        className="w-full aspect-[4/5] object-cover bg-black/20"
      />
      <div className="p-4 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            Tray {w.tray} · #{w.slot}
          </div>
          <div className="font-semibold text-foreground leading-tight">{w.brand}</div>
          <div className="text-sm text-foreground">{w.model}</div>
        </div>
        <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-md border ${confBadge(w.confidence)}`}>
          {w.confidence}
        </span>
      </div>
      {w.ref && <div className="text-xs text-muted-foreground">Ref: {w.ref}</div>}
      <div className="text-xs text-muted-foreground">{w.specs}</div>
      <div className="mt-1 border-t border-border/60 pt-2">
        <div className="text-[11px] text-muted-foreground">Estimated market value</div>
        <div className="text-foreground font-semibold">
          {usd(w.estLow)} – {usd(w.estHigh)}
        </div>
        <div className="text-xs text-muted-foreground">{sar(w.estLow)} – {sar(w.estHigh)}</div>
      </div>
      {w.note && <div className="text-[11px] text-amber-300/80 italic">⚠ {w.note}</div>}
      </div>
    </div>
  );
}

export default function CollectionPage() {
  const t = collectionTotals();
  const tray1 = WATCHES.filter((w) => w.tray === 1);
  const tray2 = WATCHES.filter((w) => w.tray === 2);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex items-center gap-2">
          <WatchIcon className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-bold text-foreground">Watch Collection</h1>
          <span className="text-xs text-muted-foreground">({t.count} pieces)</span>
        </div>

        {/* Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Pieces</div>
            <div className="text-2xl font-bold text-foreground">{t.count}</div>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Estimated total (USD)</div>
            <div className="text-2xl font-bold text-foreground">{usd(t.low)} – {usd(t.high)}</div>
            <div className="text-xs text-muted-foreground">midpoint {usd(t.mid)}</div>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Estimated total (SAR)</div>
            <div className="text-2xl font-bold text-foreground">{sar(t.low)} – {sar(t.high)}</div>
            <div className="text-xs text-muted-foreground">midpoint {sar(t.mid)}</div>
          </div>
        </div>

        {/* Disclaimer */}
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80 flex gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-300">Identifications & prices are estimates.</span>{" "}
            Models/references were read from the photos (confidence tagged per piece); prices are rough
            secondary-market ranges and move with the market. Confirm anything marked ⚠ or tagged{" "}
            <span className="font-semibold">low</span> so I can lock in the exact model and value.
          </div>
        </div>

        {/* Photos */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="px-4 py-2 text-sm font-medium text-foreground border-b border-border">Tray 1</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/collection/tray1.jpg" alt="Watch tray 1" className="w-full object-cover" />
          </div>
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            <div className="px-4 py-2 text-sm font-medium text-foreground border-b border-border">Tray 2</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/collection/tray2.jpg" alt="Watch tray 2" className="w-full object-cover" />
          </div>
        </div>

        {/* Tray 1 cards */}
        <div>
          <h2 className="font-semibold text-foreground mb-2">Tray 1</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tray1.map((w) => <Card key={w.id} w={w} />)}
          </div>
        </div>

        {/* Tray 2 cards */}
        <div>
          <h2 className="font-semibold text-foreground mb-2">Tray 2</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tray2.map((w) => <Card key={w.id} w={w} />)}
          </div>
        </div>
      </main>
    </div>
  );
}
