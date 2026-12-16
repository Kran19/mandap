-- AlterTable Plan with compare-at prices, badge, and trialDays
ALTER TABLE "Plan"
  ADD COLUMN IF NOT EXISTS "monthlyCompareAtPrice" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "yearlyCompareAtPrice" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "yearlyBadgeText" TEXT DEFAULT 'BEST VALUE',
  ADD COLUMN IF NOT EXISTS "trialDays" INTEGER;

-- CreateTable AppSetting
CREATE TABLE IF NOT EXISTS "AppSetting" (
  "id" TEXT NOT NULL,
  "defaultFreeTrialDays" INTEGER NOT NULL DEFAULT 15,
  "supportEmail" TEXT NOT NULL DEFAULT 'support@mandapbuilder.com',
  "trialBannerEnabled" BOOLEAN NOT NULL DEFAULT true,
  "trialBannerTitle" TEXT NOT NULL DEFAULT 'Free Trial Active',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AppSetting" ("id", "defaultFreeTrialDays", "supportEmail", "trialBannerEnabled", "trialBannerTitle", "updatedAt")
VALUES ('default', 15, 'support@mandapbuilder.com', true, 'Free Trial Active', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
