-- Settings → Profile additions (Sujon, 2026-11-30): a per-user phone number
-- and an IANA timezone preference. Both optional; NULL timezone means the
-- account keeps the previous behaviour (viewer-local greeting, no stored
-- preference shown in Profile).
ALTER TABLE "user" ADD COLUMN "phone" TEXT;
ALTER TABLE "user" ADD COLUMN "timezone" TEXT;
