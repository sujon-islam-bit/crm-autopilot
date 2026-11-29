-- Settings → Security & Billing additions (Sujon, 2026-11-30):
-- 1. Better Auth two-factor plugin: user flag + the two_factor table
--    (TOTP secret, encrypted backup codes, lockout counters).
-- 2. Per-user idle auto sign-out preference (minutes; NULL = Never).
-- 3. sign_in_log: Access Logs rows — one per completed sign-in, with the
--    new-device flag and alert-dispatched flag for the login alert.
ALTER TABLE "user" ADD COLUMN "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "user" ADD COLUMN "idleTimeoutMinutes" INTEGER;

CREATE TABLE "two_factor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "two_factor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "two_factor_userId_key" ON "two_factor"("userId");

ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "sign_in_log" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "deviceKey" TEXT NOT NULL,
    "isNewDevice" BOOLEAN NOT NULL DEFAULT false,
    "alertDispatched" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sign_in_log_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sign_in_log_userId_createdAt_idx" ON "sign_in_log"("userId", "createdAt");

ALTER TABLE "sign_in_log" ADD CONSTRAINT "sign_in_log_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
