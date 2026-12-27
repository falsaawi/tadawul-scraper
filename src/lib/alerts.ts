import { prisma } from "./db";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { computeSignals, type Sig } from "./scanner-signals";

const DISCLAIMER =
  "Execution-timing aid, not a trading signal or investment advice. Backtest: market-order trading of these lost ~23% to spread+commission; only passive limit orders were marginally positive. Figures may be stale/incomplete. Verify before acting.";

const FROM = "trade@saudistock.ai";
const TO = "falsaawi@gmail.com";

function env() {
  return getCloudflareContext().env as unknown as {
    SEND_EMAIL?: { send(m: unknown): Promise<void> };
  };
}

export function alertsConfigured(): boolean {
  return !!env().SEND_EMAIL;
}

// Base64-encode a UTF-8 string, wrapped at 76 cols (RFC 2045).
function b64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/.{76}/g, "$&\r\n");
}

function buildMime(subject: string, html: string, text: string): string {
  const boundary = "b_" + Math.random().toString(36).slice(2);
  const asciiSubject = subject.replace(/[^\x20-\x7E]/g, "-"); // keep header ASCII
  return [
    `From: Tadawul Scanner <${FROM}>`,
    `To: ${TO}`,
    `Subject: ${asciiSubject}`,
    `Message-ID: <${crypto.randomUUID()}@saudistock.ai>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(text),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    b64(html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

// Send via the Cloudflare Email Routing send binding (from trade@saudistock.ai
// to the verified destination). cloudflare:email is a workerd built-in, so it's
// imported dynamically and left external to the bundler.
export async function sendEmail(subject: string, html: string, text: string) {
  const e = env();
  if (!e.SEND_EMAIL) return { ok: false, error: "SEND_EMAIL binding not configured" };
  try {
    const { EmailMessage } = await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ "cloudflare:email"
    );
    const raw = buildMime(subject, html, text);
    await e.SEND_EMAIL.send(new EmailMessage(FROM, TO, raw));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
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

function rowHtml(s: Sig): string {
  const action = `Passive <b>BUY LIMIT</b> @ ${s.entry ?? s.bid ?? "—"}; take profit ${s.target ?? "—"}, stop ${s.stop ?? "—"}. Don't market-buy.`;
  const vsYest = s.trades > 0 && s.dayChg != null ? (s.dayChg > 0 ? "+" : "") + s.dayChg + "%" : "—";
  return `<tr>
    <td style="padding:6px 10px;text-align:right;font-weight:bold;color:#64748b">${s.rank ?? "—"}</td>
    <td style="padding:6px 10px;font-family:monospace;font-weight:bold">${s.symbol}</td>
    <td style="padding:6px 10px">${s.name ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.price}</td>
    <td style="padding:6px 10px;text-align:right;color:#dc2626;font-weight:bold">${s.ret5 != null ? (s.ret5 > 0 ? "+" : "") + s.ret5 + "%" : "—"}</td>
    <td style="padding:6px 10px;text-align:right;color:${(s.dayChg ?? 0) >= 0 ? "#16a34a" : "#dc2626"}">${vsYest}</td>
    <td style="padding:6px 10px;text-align:right">${s.bid ?? "—"}/${s.ask ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.spreadBps ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right">${s.trades}</td>
    <td style="padding:6px 10px;text-align:right;color:#16a34a;font-weight:bold">${s.entry ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right;color:#16a34a">${s.target ?? "—"}</td>
    <td style="padding:6px 10px;text-align:right;color:#dc2626">${s.stop ?? "—"}</td>
    <td style="padding:6px 10px;font-size:12px;color:#475569">${action}</td>
  </tr>`;
}

function section(title: string, color: string, rows: Sig[]): string {
  if (rows.length === 0) return "";
  const head = ["#","Code","Name","Price","5m","vs Yest","Bid/Ask","Spr bps","Trades","Entry","Target","Stop","Action"]
    .map((h) => `<th style="padding:6px 10px;text-align:left;font-size:12px;color:#64748b">${h}</th>`).join("");
  return `<h3 style="color:${color};margin:18px 0 6px">${title} (${rows.length})</h3>
    <table style="border-collapse:collapse;width:100%;font-size:14px;border:1px solid #e2e8f0">
    <thead style="background:#f8fafc"><tr>${head}</tr></thead><tbody>${rows.map((r) => rowHtml(r)).join("")}</tbody></table>`;
}

function buildEmail(dip: Sig[]) {
  const t = riyadhTime();
  const subject = `Tadawul alerts ${t} — ${dip.length} dip-buy`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;max-width:900px">
    <h2 style="margin:0 0 4px">Tadawul intraday alerts</h2>
    <div style="color:#64748b;font-size:13px">${riyadhDate()} ${t} (Riyadh) · new signals this 5-min cycle</div>
    ${section("🔻 Dip-buy watch — sharp drops (passive bid entries)", "#dc2626", dip)}
    <p style="margin-top:18px;font-size:11px;color:#94a3b8;font-style:italic">${DISCLAIMER}</p>
  </div>`;
  const line = (s: Sig) => {
    const vsYest = s.trades > 0 && s.dayChg != null ? `${s.dayChg}%` : "n/a";
    return `#${s.rank ?? "-"} ${s.symbol} ${s.name ?? ""} | px ${s.price} | 5m ${s.ret5}% | vs yest ${vsYest} | bid/ask ${s.bid}/${s.ask} | spr ${s.spreadBps}bps | trades ${s.trades} | ENTRY ${s.entry} -> TARGET ${s.target} / STOP ${s.stop} (passive buy limit)`;
  };
  const text =
    `Tadawul intraday alerts ${riyadhDate()} ${t} (Riyadh)\n\nDIP-BUY (${dip.length}):\n` +
    dip.map((s) => line(s)).join("\n") +
    `\n\n${DISCLAIMER}`;
  return { subject, html, text };
}

// Send a preview email built from the current top signals (ignores the strong
// filter, dedup and trading hours) so the live layout can be verified anytime.
export async function sendPreview(): Promise<Record<string, unknown>> {
  if (!alertsConfigured()) return { sent: false, reason: "not configured" };
  const sig = await computeSignals();
  const dip = sig.dipBuy.slice(0, 10);
  const { subject, html, text } = buildEmail(dip);
  const r = await sendEmail(`[PREVIEW] ${subject}`, html, text);
  return { ...r, dip: dip.length };
}

// Evaluate current signals, email only STRONG + NEW ones (deduped per symbol/
// kind/day), record them. Returns a summary. Safe no-op if not configured.
export async function runAlerts(force = false): Promise<Record<string, unknown>> {
  if (!alertsConfigured()) return { sent: false, reason: "not configured" };
  const sig = await computeSignals();
  // Quality gate (tuned on live results — shallow dips lost to costs, falling
  // knives bounce poorly): require a real drop (>=0.8%), skip deepest knives
  // (<=2.5% and not a new intraday low), keep liquid names. Cap at 10/cycle.
  const STRONG_TRADES = 500;
  const dipAll = sig.dipBuy
    .filter(
      (s) =>
        s.trades >= STRONG_TRADES &&
        s.ret5v <= -0.008 &&
        s.ret5v >= -0.025 &&
        !s.newLow
    )
    .slice(0, 10);

  const date = riyadhDate();
  let dip = dipAll;
  if (!force) {
    const already = await prisma.alertSent.findMany({ where: { date }, select: { symbol: true, kind: true } });
    const seen = new Set(already.map((a) => `${a.kind}:${a.symbol}`));
    dip = dipAll.filter((s) => !seen.has(`dip:${s.symbol}`));
  }
  if (dip.length === 0) {
    return { sent: false, reason: "no new signals", dipAll: dipAll.length };
  }

  const { subject, html, text } = buildEmail(dip);
  const r = await sendEmail(subject, html, text);
  if (!r.ok) return { sent: false, error: r.error };

  if (!force) {
    for (const s of dip) {
      await prisma.alertSent.upsert({
        where: { symbol_kind_date: { symbol: s.symbol, kind: "dip", date } },
        update: {},
        create: { symbol: s.symbol, kind: "dip", date },
      });
    }
  }
  return { sent: true, dip: dip.length };
}
