CREATE TABLE IF NOT EXISTS "NetWorthSnapshot" (
  "date" TEXT NOT NULL PRIMARY KEY,
  "investments" REAL NOT NULL,
  "watches" REAL NOT NULL,
  "total" REAL NOT NULL
);
