-- Trial system (Sujon, locked 2026-11-30): 14-day free trial per workspace.
-- trialStartedAt/trialEndsAt are set when a NEW workspace is created; rows
-- that predate the trial system (the demo workspace) keep NULL and stay
-- unenforced Beta. paidAt is written only by the future Paddle webhook —
-- a workspace with paidAt set is never read-only.
ALTER TABLE "workspace" ADD COLUMN "trialStartedAt" TIMESTAMP(3);
ALTER TABLE "workspace" ADD COLUMN "trialEndsAt" TIMESTAMP(3);
ALTER TABLE "workspace" ADD COLUMN "paidAt" TIMESTAMP(3);
