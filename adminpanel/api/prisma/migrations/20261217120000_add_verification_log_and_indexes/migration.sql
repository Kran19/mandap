-- Create enums for verification logs if they do not already exist
DO $$ BEGIN
    CREATE TYPE "VerificationChannel" AS ENUM ('SMS', 'EMAIL');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "VerificationPurpose" AS ENUM ('REGISTRATION', 'LOGIN', 'PASSWORD_RESET');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'FAILED', 'EXPIRED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Create VerificationLog table if missing
CREATE TABLE IF NOT EXISTS "VerificationLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "identifier" TEXT NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "purpose" "VerificationPurpose" NOT NULL DEFAULT 'REGISTRATION',
    "codeHash" TEXT NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "gatewayMsgId" TEXT,
    "gatewayStatus" TEXT,
    "metadata" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationLog_pkey" PRIMARY KEY ("id")
);

DO $$ BEGIN
    ALTER TABLE "VerificationLog" ADD CONSTRAINT "VerificationLog_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Idempotently ensure all schema indexes exist across tables
CREATE INDEX IF NOT EXISTS "User_status_createdAt_idx" ON "User"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "OrganizationMember_userId_idx" ON "OrganizationMember"("userId");
CREATE INDEX IF NOT EXISTS "Project_organizationId_status_idx" ON "Project"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "Project_organizationId_createdAt_idx" ON "Project"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProjectVersion_projectId_idx" ON "ProjectVersion"("projectId");
CREATE INDEX IF NOT EXISTS "ProjectVersion_projectId_createdAt_idx" ON "ProjectVersion"("projectId", "createdAt");
CREATE INDEX IF NOT EXISTS "Subscription_organizationId_updatedAt_idx" ON "Subscription"("organizationId", "updatedAt");
CREATE INDEX IF NOT EXISTS "Subscription_organizationId_status_idx" ON "Subscription"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "Subscription_planId_idx" ON "Subscription"("planId");
CREATE INDEX IF NOT EXISTS "SubscriptionEvent_subscriptionId_createdAt_idx" ON "SubscriptionEvent"("subscriptionId", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_organizationId_idx" ON "Order"("organizationId");
CREATE INDEX IF NOT EXISTS "Order_userId_idx" ON "Order"("userId");
CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX IF NOT EXISTS "Payment_organizationId_idx" ON "Payment"("organizationId");
CREATE INDEX IF NOT EXISTS "Payment_orderId_idx" ON "Payment"("orderId");
CREATE INDEX IF NOT EXISTS "Payment_providerOrderId_idx" ON "Payment"("providerOrderId");
CREATE INDEX IF NOT EXISTS "Payment_status_idx" ON "Payment"("status");
CREATE INDEX IF NOT EXISTS "Refund_paymentId_idx" ON "Refund"("paymentId");
CREATE INDEX IF NOT EXISTS "WebhookEvent_status_idx" ON "WebhookEvent"("status");
CREATE INDEX IF NOT EXISTS "UsageMetric_organizationId_metric_idx" ON "UsageMetric"("organizationId", "metric");
CREATE INDEX IF NOT EXISTS "AdminMembership_roleId_idx" ON "AdminMembership"("roleId");
CREATE INDEX IF NOT EXISTS "AuditLog_adminId_idx" ON "AuditLog"("adminId");
CREATE INDEX IF NOT EXISTS "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");
CREATE INDEX IF NOT EXISTS "AuditLog_organizationId_idx" ON "AuditLog"("organizationId");
CREATE INDEX IF NOT EXISTS "AuditLog_resourceType_idx" ON "AuditLog"("resourceType");
CREATE INDEX IF NOT EXISTS "AuditLog_resourceId_idx" ON "AuditLog"("resourceId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "RefreshSession_userId_idx" ON "RefreshSession"("userId");
CREATE INDEX IF NOT EXISTS "RefreshSession_familyId_idx" ON "RefreshSession"("familyId");
CREATE INDEX IF NOT EXISTS "RefreshSession_expiresAt_idx" ON "RefreshSession"("expiresAt");
CREATE INDEX IF NOT EXISTS "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");
CREATE INDEX IF NOT EXISTS "TrialSetup_userId_idx" ON "TrialSetup"("userId");
CREATE INDEX IF NOT EXISTS "TrialSetup_organizationId_idx" ON "TrialSetup"("organizationId");
CREATE INDEX IF NOT EXISTS "TrialSetup_status_idx" ON "TrialSetup"("status");
CREATE INDEX IF NOT EXISTS "TrialClaim_userId_idx" ON "TrialClaim"("userId");
CREATE INDEX IF NOT EXISTS "TrialClaim_organizationId_idx" ON "TrialClaim"("organizationId");
CREATE INDEX IF NOT EXISTS "TrialClaim_status_idx" ON "TrialClaim"("status");
CREATE INDEX IF NOT EXISTS "VerificationLog_identifier_idx" ON "VerificationLog"("identifier");
CREATE INDEX IF NOT EXISTS "VerificationLog_userId_idx" ON "VerificationLog"("userId");
CREATE INDEX IF NOT EXISTS "VerificationLog_channel_status_idx" ON "VerificationLog"("channel", "status");
CREATE INDEX IF NOT EXISTS "VerificationLog_createdAt_idx" ON "VerificationLog"("createdAt");
