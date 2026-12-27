-- Scored outcomes of emailed dip-buy recommendations (accumulates daily).
CREATE TABLE IF NOT EXISTS "TradeOutcome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "symbol" TEXT NOT NULL,
    "name" TEXT,
    "date" TEXT NOT NULL,
    "entry" REAL NOT NULL,
    "target" REAL NOT NULL,
    "stop" REAL NOT NULL,
    "exit" REAL NOT NULL,
    "exitType" TEXT NOT NULL,
    "grossPct" REAL NOT NULL,
    "netPct" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "TradeOutcome_symbol_date_key" ON "TradeOutcome" ("symbol", "date");
CREATE INDEX IF NOT EXISTS "TradeOutcome_date_idx" ON "TradeOutcome" ("date");
