// store/feedbackGuard.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  The persisted (follower, position) idempotency guard for the ERC-8004 feedback loop (D-73).
//
//  WHY THIS EXISTS: `ReputationRegistry.giveFeedback` has NO on-chain dedup — every call mints a new
//  feedbackIndex (VERIFIED in 03-RESEARCH). So a retry / restart / re-run of the feedback runbook would
//  inflate reputation with DUPLICATE NewFeedback for the same realized close. This off-chain guard is the
//  ONLY thing preventing that: check-before-send (`hasFedBack`), record-after-receipt (`markFedBack`).
//
//  CRASH-SAFETY (mirrors cursor.ts EXACTLY): the guard JSON is written ATOMICALLY (write a `.tmp` sibling,
//  then renameSync over the durable path — atomic on the same filesystem). A crash mid-write can never
//  strand a half-written / corrupt guard that would re-fire feedback. An absent / corrupt file is read as
//  "nothing fed back yet" (never throws) — a missing guard must not BLOCK the loop, only a present key does.
//
//  SECURITY (T-03-10 / V7): the guard stores ONLY { feedbackTx, feedbackHash, ts } — public tx data — and
//  NEVER any private key. It is gitignored local demo state (agent/feedback-guard.json), never committed.
//  The key is `${checksummed(follower)}:${positionId}` so it is per-(follower, position), canonical
//  regardless of follower casing, and distinct per closed round-trip (a different positionId reads false).
//
//  Turns the Plan 03-01 RED spec (src/store/feedbackGuard.test.ts) GREEN.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { getAddress } from 'viem';

/** A single guard record — public tx data ONLY, never key material (T-03-10). */
interface FeedbackRecord {
  feedbackTx: string;
  feedbackHash: string;
  ts: string;
}

/** The on-disk shape — a flat map keyed by `${checksummed(follower)}:${positionId}`. */
type GuardFile = Record<string, FeedbackRecord>;

/**
 * The default guard artifact path — `agent/feedback-guard.json` (gitignored). Resolved relative to THIS
 * module (agent/src/store → ../.. → agent) like cursor.ts/cursorPath, so it resolves the same regardless
 * of the process cwd. Tests pass an explicit tmp path so they never touch this real file (T-03-03).
 */
export function guardPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // agent/src/store  ->  ../..  -> agent
  return resolve(here, '..', '..', 'feedback-guard.json');
}

/** The canonical guard key: checksummed follower + positionId, per-(follower, position). */
function guardKey(follower: `0x${string}`, positionId: string): string {
  return `${getAddress(follower)}:${positionId}`;
}

/**
 * readGuard — load the guard map. Absent / unreadable / corrupt → an EMPTY map (never throws): a missing
 * or damaged guard means "nothing fed back yet", which fails OPEN to re-check (only a PRESENT key suppresses).
 */
function readGuard(path: string): GuardFile {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return {}; // absent / unreadable → nothing fed back yet
  }
  try {
    const parsed = JSON.parse(raw) as GuardFile;
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // corrupt JSON → treat as empty (a crash mid-write must not strand a key that blocks the loop forever).
  }
  return {};
}

/**
 * hasFedBack — has feedback already been submitted for this (follower, position)? false on a FRESH /
 * absent / corrupt guard path (no false positives before any mark); true once the key is present. The
 * check-before-send half of the D-73 guard — call this BEFORE giveFeedback to suppress a re-submit.
 */
export function hasFedBack(follower: `0x${string}`, positionId: string, path: string = guardPath()): boolean {
  const map = readGuard(path);
  return Object.prototype.hasOwnProperty.call(map, guardKey(follower, positionId));
}

/**
 * markFedBack — record that feedback was submitted for this (follower, position), ATOMICALLY. The
 * record-after-receipt half of the D-73 guard — call this AFTER giveFeedback's receipt with the tx hash.
 *
 *  - reads the existing map (or {} on absent/corrupt), sets `map[key] = rec`, writes the JSON to a `.tmp`
 *    sibling, then renameSync(tmp, path) — atomic replace on the same FS (mirrors writeCursor).
 *  - a 2nd mark for the SAME key is an idempotent no-op OVERWRITE: no duplicate slot, no throw. A retry /
 *    re-run after a crash between giveFeedback and the mark simply re-writes the same key (still suppressed).
 *  - the record carries ONLY { feedbackTx, feedbackHash, ts } — NO private key is ever persisted (T-03-10).
 */
export function markFedBack(
  follower: `0x${string}`,
  positionId: string,
  rec: FeedbackRecord,
  path: string = guardPath(),
): void {
  const map = readGuard(path);
  map[guardKey(follower, positionId)] = {
    feedbackTx: rec.feedbackTx,
    feedbackHash: rec.feedbackHash,
    ts: rec.ts,
  };
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(map, null, 2) + '\n', 'utf8');
  renameSync(tmp, path); // atomic replace on the same FS (mirrors writeCursor crash-safety)
}
