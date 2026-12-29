CREATE TABLE IF NOT EXISTS "StrategyDay" (
  "date" TEXT NOT NULL PRIMARY KEY,
  "gateOn" INTEGER NOT NULL,
  "gapPct" REAL NOT NULL,
  "liquidCount" INTEGER NOT NULL,
  "newHighs" TEXT NOT NULL,
  "buys" TEXT NOT NULL,
  "sells" TEXT NOT NULL,
  "fills" TEXT NOT NULL,
  "openCount" INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "StrategyPosition" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "symbol" TEXT NOT NULL,
  "name" TEXT,
  "rank" INTEGER NOT NULL DEFAULT 0,
  "signalDate" TEXT NOT NULL,
  "entryDate" TEXT,
  "entryPrice" REAL,
  "lastDate" TEXT,
  "lastPrice" REAL,
  "exitSignalDate" TEXT,
  "exitReason" TEXT,
  "exitDate" TEXT,
  "exitPrice" REAL,
  "netPct" REAL,
  "status" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "StrategyPosition_status_idx" ON "StrategyPosition"("status");
