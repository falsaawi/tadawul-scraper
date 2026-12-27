"use client";

import { useEffect, useState, useCallback } from "react";
import { Watch as WatchIcon, AlertTriangle, Pencil, Check, Loader2 } from "lucide-react";

interface Item {
  id: number;
  tray: number;
  slot: number;
  brand: string;
  model: string;
  ref: string | null;
  specs: string | null;
  estSar: number;
  confidence: "high" | "medium" | "low";
  note: string | null;
}

const sar = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 }) + " SAR";
const conf = (c: Item["confidence"]) =>
  ({
    high: "bg-green-500/10 text-green-400 border-green-500/20",
    medium: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    low: "bg-red-500/10 text-red-400 border-red-500/20",
  }[c]);

export function CollectionClient() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<number, { model: string; estSar: string }>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [invest, setInvest] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, ir] = await Promise.all([fetch("/api/collection"), fetch("/api/investment")]);
      const j = await r.json();
      setItems(j.items ?? []);
      const d: Record<number, { model: string; estSar: string }> = {};
      for (const it of j.items ?? []) d[it.id] = { model: it.model, estSar: String(it.estSar) };
      setDraft(d);
      try {
        const ij = await ir.json();
        setInvest(typeof ij?.totals?.grandTotal === "number" ? ij.totals.grandTotal : null);
      } catch {
        setInvest(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const total = items.reduce((a, w) => a + w.estSar, 0);

  const changed = (it: Item) => {
    const d = draft[it.id];
    return d && (d.model !== it.model || Number(d.estSar) !== it.estSar);
  };

  async function save(it: Item) {
    const d = draft[it.id];
    if (!d) return;
    setSavingId(it.id);
    try {
      const r = await fetch("/api/collection", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: it.id, model: d.model, estSar: Number(d.estSar) }),
      });
      const j = await r.json();
      if (j.ok && j.item) {
        setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, ...j.item } : x)));
      }
    } finally {
      setSavingId(null);
    }
  }

  const trays = [1, 2] as const;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <WatchIcon className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-bold text-foreground">Watch Collection</h1>
          <span className="text-xs text-muted-foreground">({items.length} pieces)</span>
        </div>
        <button
          onClick={() => setEditing((e) => !e)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
            editing
              ? "bg-primary text-primary-foreground border-primary"
              : "text-muted-foreground hover:text-foreground hover:bg-accent border-border"
          }`}
        >
          {editing ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      {/* Net worth rollup: investments + watches */}
      {invest != null && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Total net worth</div>
          <div className="text-3xl font-bold text-foreground">{sar(invest + total)}</div>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
            <span>Investments <span className="font-semibold text-foreground">{sar(invest)}</span> <span className="text-xs">({Math.round((invest / (invest + total)) * 100)}%)</span></span>
            <span>Watches <span className="font-semibold text-foreground">{sar(total)}</span> <span className="text-xs">({Math.round((total / (invest + total)) * 100)}%)</span></span>
          </div>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Pieces</div>
          <div className="text-2xl font-bold text-foreground">{items.length}</div>
        </div>
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Watch collection value</div>
          <div className="text-2xl font-bold text-foreground">{sar(total)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200/80 flex gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
        <div>
          <span className="font-semibold text-amber-300">Editable estimates.</span> Click{" "}
          <span className="font-semibold">Edit</span> to change any watch&apos;s name or estimated value (SAR); each
          card saves on its own. Prices are rough secondary-market estimates — confirm items tagged{" "}
          <span className="font-semibold">low</span> / ⚠.
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Loading…
        </div>
      ) : (
        trays.map((tray) => (
          <div key={tray}>
            <h2 className="font-semibold text-foreground mb-2">Tray {tray}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {items
                .filter((w) => w.tray === tray)
                .map((w) => (
                  <div key={w.id} className="rounded-lg border border-border bg-card overflow-hidden flex flex-col">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/collection/watches/w${w.id}.jpg`}
                      alt={`${w.brand} ${w.model}`}
                      className="w-full aspect-[4/5] object-cover bg-black/20"
                    />
                    <div className="p-4 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                            Tray {w.tray} · #{w.slot}
                          </div>
                          <div className="font-semibold text-foreground leading-tight">{w.brand}</div>
                          {editing ? (
                            <input
                              value={draft[w.id]?.model ?? ""}
                              onChange={(e) =>
                                setDraft((d) => ({ ...d, [w.id]: { ...d[w.id], model: e.target.value } }))
                              }
                              className="mt-1 w-full rounded border border-border bg-background px-2 py-1 text-sm text-foreground"
                            />
                          ) : (
                            <div className="text-sm text-foreground">{w.model}</div>
                          )}
                        </div>
                        <span className={`shrink-0 text-[10px] px-2 py-0.5 rounded-md border ${conf(w.confidence)}`}>
                          {w.confidence}
                        </span>
                      </div>
                      {w.ref && <div className="text-xs text-muted-foreground">Ref: {w.ref}</div>}
                      {w.specs && <div className="text-xs text-muted-foreground">{w.specs}</div>}
                      <div className="mt-1 border-t border-border/60 pt-2">
                        <div className="text-[11px] text-muted-foreground">Estimated value (SAR)</div>
                        {editing ? (
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="number"
                              value={draft[w.id]?.estSar ?? ""}
                              onChange={(e) =>
                                setDraft((d) => ({ ...d, [w.id]: { ...d[w.id], estSar: e.target.value } }))
                              }
                              className="w-32 rounded border border-border bg-background px-2 py-1 text-sm text-foreground"
                            />
                            <span className="text-xs text-muted-foreground">SAR</span>
                            <button
                              onClick={() => save(w)}
                              disabled={!changed(w) || savingId === w.id}
                              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-primary text-primary-foreground disabled:opacity-40"
                            >
                              {savingId === w.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="text-foreground font-semibold">{sar(w.estSar)}</div>
                        )}
                      </div>
                      {w.note && <div className="text-[11px] text-amber-300/80 italic">⚠ {w.note}</div>}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
