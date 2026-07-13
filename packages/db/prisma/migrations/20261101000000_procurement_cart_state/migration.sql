CREATE TABLE "ProcurementCart" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT,
  "locale" TEXT,
  "items" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "total" INTEGER NOT NULL DEFAULT 0,
  "itemCount" INTEGER NOT NULL DEFAULT 0,
  "snapshotHash" TEXT,
  "lastSentAt" TIMESTAMP(3),
  "lastManualSentAt" TIMESTAMP(3),
  "lastAutoSentAt" TIMESTAMP(3),
  "lastSentHash" TEXT,
  "lastAutoSentHash" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "lastError" TEXT,
  CONSTRAINT "ProcurementCart_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ProcurementCart_itemCount_updatedAt_idx" ON "ProcurementCart"("itemCount", "updatedAt");
CREATE INDEX "ProcurementCart_lastSentAt_idx" ON "ProcurementCart"("lastSentAt");
CREATE INDEX "ProcurementCart_snapshotHash_idx" ON "ProcurementCart"("snapshotHash");

UPDATE "AppSetting"
SET
  "value" = jsonb_set(COALESCE("value", '{}'::jsonb), '{procurementModeEnabled}', 'true'::jsonb, true),
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'catalog';
