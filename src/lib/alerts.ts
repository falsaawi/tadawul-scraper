import { prisma } from "./db";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { computeSignals, type Sig } from "./scanner-signals";

const DISCLAIMER =
  "Execution-timing aid, not a trading signal or investment advice. Backtest: market-order trading of these lost ~23% to spread+commission; only passive limit orders were marginally positive. Figures may be stale/incomplete. Verify before acting.";

function env() {
  return getCloudflareContext().env as unknown as {
    RESEND_API_KEY?: string;
    ALERT_EMAIL?: string;
  };
}

export function alertsConfigured(): boolean {
  const e = env();
  return !!(e.RESEND_API_KEY && e.ALERT_EMAIL);
}

export async function sendEmail(subject: string, html: string, text: string) {
  const e = env();
  if (!e.RESEND_API_KEY || !e.ALERT_EMAIL) {
    return { ok: false, error: "RESEND_API_KEY / ALERT_EMAIL not configured" };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${e.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Tadawul Scanner <onboarding@resend.dev>",
      to: [e.ALERT_EMAIL],
      subject,
      html,
      text,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return { ok: false, error: `Resend ${res.status}: ${body.slice(0, 200)}` };
  }
  return { ok: true };
}

function riyadhDate(): string {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Riyadh" })
  )
    .toISOString()
    .split("T")[0];
}
function riyadhTime(): string {
  return new Date().toLocaleString("en-US", {
    timeZone: "Asia/Riyadh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function rowHtml(s: Sig, kind: "dip" | "pop"): string {
  const action =
    kind === "dip"
      ? `Potential bounce — consider a passive <b>BUY LIMIT</b> near bid ${s.bid ?? "—"} (don't market-buy).`
      : `Fading strength — <b>do not chase</b>; wait for a pullback.`;
  const col = kind === "dip" ? "#dc2626" : "#16a34a";
  return `<tr>
    <td style="padding:6px 10px;font-family:monospace;font-weight:bold">${s.symbol}</td>
    <td style="padding:6px 10px">${s.name ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.price}</td>
    <td style="padding:6px 10px;text-align:right;color:${col};font-weight:bold">${s.ret5 != null ? (s.ret5 > 0 ? "+" : "") + s.ret5 + "%" : "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.dayChg != null ? (s.dayChg > 0 ? "+" : "") + s.dayChg + "%" : "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.bid ?? "—"}/${s.ask ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.spreadBps ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.rangePos ?? "—"}%</td>
    <td style="padding:6px 10px;text-align:right">${s.imb ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.trades}</td>
    <td style="padding:6px 10px;font-size:12px;color:#475569">${action}</td>
  </tr>`;
}

function section(title: string, color: string, rows: Sig[], kind: "dip" | "pop"): string {
  if (rows.length === 0) return "";
  const head = ["Code","Name","Price","5m","Day","Bid/Ask","Spr bps","Rng","Imb","Trades","Action"]
    .map((h) => `<th style="padding:6px 10px;text-align:left;font-size:12px;color:#64748b">${h}</th>`).join("");
  return `<h3 style="color:${color};margin:18px 0 6px">${title} (${rows.length})</h3>
    <table style="border-collapse:collapse;width:100%;font-size:14px;border:1px solid #e2e8f0">
    <thead style="background:#f8fafc"><tr>${head}</tr></thead><tbody>${rows.map((r) => rowHtml(r, kind)).join("")}</tbody></table>`;
}

function buildEmail(dip: Sig[], pop: Sig[]) {
  const t = riyadhTime();
  const subject = `Tadawul alerts ${t} — ${dip.length} dip-buy, ${pop.length} don't-chase`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:860px">
    <h2 style="margin:0 0 4px">Tadawul intraday alerts</h2>
    <div style="color:#64748b;font-size:13px">${riyadhDate()} ${t} (Riyadh) · new signals this 5-min cycle</div>
    ${section("🔻 Dip-buy watch — sharp drops (passive bid entries)", "#dc2626", dip, "dip")}
    ${section("🔺 Don't chase — strength fading", "#16a34a", pop, "pop")}
    <p style="margin-top:18px;font-size:11px;color:#94a3b8;font-style:italic">${DISCLAIMER}</p>
  </div>`;
  const line = (s: Sig, k: string) =>
    `${k} ${s.symbol} ${s.name ?? ""} | px ${s.price} | 5m ${s.ret5}% | day ${s.dayChg}% | bid/ask ${s.bid}/${s.ask} | spr ${s.spreadBps}bps | rng ${s.rangePos}% | imb ${s.imb} | trades ${s.trades}`;
  const text =
    `Tadawul intraday alerts ${riyadhDate()} ${t} (Riyadh)\n\nDIP-BUY (${dip.length}):\n` +
    dip.map((s) => line(s, "DIP")).join("\n") +
    `\n\nDON'T CHASE (${pop.length}):\n` +
    pop.map((s) => line(s, "POP")).join("\n") +
    `\n\n${DISCLAIMER}`;
  return { subject, html, text };
}

// Evaluate current signals, email only STRONG + NEW ones (deduped per symbol/
// kind/day), record them. Returns a summary. Safe no-op if not configured.
export async function runAlerts(force = false): Promise<Record<string, unknown>> {
  if (!alertsConfigured()) return { sent: false, reason: "not configured" };
  const sig = await computeSignals();
  const STRONG_TRADES = 500;
  const dipAll = sig.dipBuy.filter((s) => s.trades >= STRONG_TRADES && s.ret5v <= -0.005).slice(0, 15);
  const popAll = sig.dontChase
    .filter((s) => s.trades >= STRONG_TRADES && (s.ret5v >= 0.007 || s.newHigh))
    .slice(0, 15);

  const date = riyadhDate();
  let dip = dipAll;
  let pop = popAll;
  if (!force) {
    const already = await prisma.alertSent.findMany({ where: { date }, select: { symbol: true, kind: true } });
    const seen = new Set(already.map((a) => `${a.kind}:${a.symbol}`));
    dip = dipAll.filter((s) => !seen.has(`dip:${s.symbol}`));
    pop = popAll.filter((s) => !seen.has(`pop:${s.symbol}`));
  }
  if (dip.length === 0 && pop.length === 0) {
    return { sent: false, reason: "no new signals", dipAll: dipAll.length, popAll: popAll.length };
  }

  const { subject, html, text } = buildEmail(dip, pop);
  const r = await sendEmail(subject, html, text);
  if (!r.ok) return { sent: false, error: r.error };

  if (!force) {
    const rows = [
      ...dip.map((s) => ({ symbol: s.symbol, kind: "dip", date })),
      ...pop.map((s) => ({ symbol: s.symbol, kind: "pop", date })),
    ];
    for (const row of rows) {
      await prisma.alertSent.upsert({
        where: { symbol_kind_date: { symbol: row.symbol, kind: row.kind, date: row.date } },
        update: {},
        create: row,
      });
    }
  }
  return { sent: true, dip: dip.length, pop: pop.length };
}
