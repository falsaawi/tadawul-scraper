-- CreateTable
CREATE TABLE "AlertSent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "symbol" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- CreateIndex
CREATE UNIQUE INDEX "AlertSent_symbol_kind_date_key" ON "AlertSent"("symbol", "kind", "date");
-- CreateIndex
CREATE INDEX "AlertSent_date_idx" ON "AlertSent"("date");
