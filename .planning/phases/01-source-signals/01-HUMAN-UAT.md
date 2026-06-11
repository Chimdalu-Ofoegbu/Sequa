---
status: partial
phase: 01-source-signals
source: [01-VERIFICATION.md]
started: 2026-06-11
updated: 2026-06-11
---

## Current Test

[awaiting human action — durable hosting; deferred per user decision 2026-06-11]

## Tests

### 1. Always-on VPS host for the source agent (D-35/D-36)
expected: `agent/Dockerfile` deployed to a host (Railway / Fly.io / cheap VPS) off the local
machine; continuous 30s poll loop; `GET /healthz` returns a fresh `lastTickAt` (≤ 2 min). Must use
the SAME operator EOA / SourceRegistry `0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` / agentId 147 so
the on-chain track record continues seamlessly (RUN.md documents the verified <3-min failover).
result: [pending]

### 2. UptimeRobot monitor on /healthz (D-38)
expected: an UptimeRobot (or equivalent) monitor on the host's `/healthz` with a Discord/Slack alert
when `lastTickAt` goes stale; force a brief outage and confirm the alert fires.
result: [pending]

## Summary

total: 2
passed: 0
issues: 0
pending: 2
skipped: 0
blocked: 0

## Gaps

(none — the Phase 1 D-40 acceptance gate passed; these are durability/ops items deferred by user
decision, not functional gaps. The agent currently runs locally and is accruing the track record.)
