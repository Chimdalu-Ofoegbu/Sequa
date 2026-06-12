// health.ts
// The D-38 observability endpoint: a tiny HTTP server exposing GET /healthz, plus the shared mutable
// status object the poll loop updates each tick. UptimeRobot (or any external pinger) hits /healthz
// and alerts if lastTickAt goes stale (> ~3× the 30s poll), catching the silent-VPS-dead scenario
// before demo day (Pitfall 5).
//
// The response contract (D-38):
//   { lastTickAt, lastSignalAt, fallbackRate, paused }
//     - lastTickAt    ISO-8601 of the most recent poll tick (liveness; staleness = hung loop)
//     - lastSignalAt  ISO-8601 of the most recent recorded signal (null until the first signal)
//     - fallbackRate  fraction of narrations that fell back to fallbackThesis (quality signal, AI-SPEC §7)
//     - paused        the agent's own pause flag (D-11)

import { createServer, type Server } from 'node:http';

/** The shared liveness/quality status the poll loop mutates and /healthz serializes. */
export interface HealthStatus {
  /** ISO-8601 of the last completed poll tick (null before the first tick). */
  lastTickAt: string | null;
  /** ISO-8601 of the last recorded signal (null until the first signal). */
  lastSignalAt: string | null;
  /** Total narrations attempted (for fallbackRate). */
  narrationsTotal: number;
  /** Narrations that fell back to fallbackThesis (validation/fidelity/phrase/call failures). */
  narrationsFallback: number;
  /** The agent pause flag (D-11). When true, the loop skips trading. */
  paused: boolean;
}

/** A fresh, zeroed status object. The loop owns and mutates this; /healthz reads it. */
export function createHealthStatus(): HealthStatus {
  return {
    lastTickAt: null,
    lastSignalAt: null,
    narrationsTotal: 0,
    narrationsFallback: 0,
    paused: false,
  };
}

/** The /healthz JSON shape (D-38). fallbackRate is derived from the counters. */
export interface HealthResponse {
  lastTickAt: string | null;
  lastSignalAt: string | null;
  fallbackRate: number;
  paused: boolean;
}

/** Project the mutable status into the public /healthz response (derives fallbackRate). */
export function toHealthResponse(status: HealthStatus): HealthResponse {
  const fallbackRate =
    status.narrationsTotal > 0 ? status.narrationsFallback / status.narrationsTotal : 0;
  return {
    lastTickAt: status.lastTickAt,
    lastSignalAt: status.lastSignalAt,
    fallbackRate: Number(fallbackRate.toFixed(4)),
    paused: status.paused,
  };
}

/**
 * startHealthServer — boot the /healthz HTTP server reading from the shared `status` object the loop
 * updates. Returns the Node Server so the caller can close it on shutdown. Any non-/healthz path 404s.
 *
 * `project` (optional) lets a DIFFERENT runtime (the Phase-2 mirror engine) supply its OWN response
 * shape from its own status object while reusing this exact server + the listen-error-degrades
 * behavior. The agent passes nothing → the D-38 source shape (toHealthResponse). The engine passes a
 * `(status) => EngineHealthResponse` projection → the D-66 engine shape. This avoids a second copy of
 * the node:http server (the source /healthz contract is unchanged for the agent).
 */
export function startHealthServer<S = HealthStatus>(
  status: S,
  port: number,
  project: (s: S) => unknown = (s) => toHealthResponse(s as unknown as HealthStatus),
): Server {
  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      const body = JSON.stringify(project(status));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });
  // A listen error (EADDRINUSE port-in-use, EACCES) must NOT crash the trading process at boot:
  // /healthz is observability, not the hot path. Log + degrade (the agent keeps trading without it)
  // instead of throwing an unhandled 'error' event. The pinger simply sees /healthz unreachable.
  server.on('error', (err) => {
    console.warn({ event: 'health_server_error', err: String(err) });
  });
  server.listen(port, () => {
    console.log({ event: 'health_server_listening', port, path: '/healthz' });
  });
  return server;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  THE PHASE-2 MIRROR-ENGINE HEALTH SHAPE (D-66). The engine is a SEPARATE long-running process from
//  the source agent, co-hosted locally this phase (no OS registration — D-66). It exposes its OWN
//  /healthz on a distinct port (ENGINE_HEALTH_PORT) with the engine-specific liveness contract:
//    { lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused }
//      - lastSignalProcessedBlock  the block of the last SignalRecorded the engine fully dispatched
//                                  (null before the first; staleness = a hung poll loop)
//      - lastDispatchAt            ISO-8601 of the last executeTrade dispatch (null until the first mirror)
//      - activeFollowers           how many active forward-only followers the last processed signal had
//      - paused                    the engine's pause flag (mirrors the agent's D-11 pause semantics)
// ════════════════════════════════════════════════════════════════════════════════════════════════

/** The shared engine liveness status the poll loop mutates and the engine /healthz serializes (D-66). */
export interface EngineHealthStatus {
  /** The last fully-dispatched SignalRecorded block number, as a decimal string (null before the first). */
  lastSignalProcessedBlock: string | null;
  /** ISO-8601 of the last executeTrade dispatch (null until the first mirror). */
  lastDispatchAt: string | null;
  /** Active forward-only follower count for the last processed signal (D-55/D-62). */
  activeFollowers: number;
  /** The engine pause flag. When true, the loop skips dispatch (mirrors the agent's D-11). */
  paused: boolean;
}

/** A fresh, zeroed engine status object. The engine loop owns and mutates this; its /healthz reads it. */
export function createEngineHealthStatus(): EngineHealthStatus {
  return {
    lastSignalProcessedBlock: null,
    lastDispatchAt: null,
    activeFollowers: 0,
    paused: false,
  };
}

/** The engine /healthz JSON shape (D-66). A pass-through projection of the mutable engine status. */
export interface EngineHealthResponse {
  lastSignalProcessedBlock: string | null;
  lastDispatchAt: string | null;
  activeFollowers: number;
  paused: boolean;
}

/** Project the mutable engine status into the public engine /healthz response (D-66). */
export function toEngineHealthResponse(status: EngineHealthStatus): EngineHealthResponse {
  return {
    lastSignalProcessedBlock: status.lastSignalProcessedBlock,
    lastDispatchAt: status.lastDispatchAt,
    activeFollowers: status.activeFollowers,
    paused: status.paused,
  };
}
