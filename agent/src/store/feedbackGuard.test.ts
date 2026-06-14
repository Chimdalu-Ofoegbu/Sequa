// src/store/feedbackGuard.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the (follower, positionId) idempotency guard (Plan 03-03 → src/store/feedbackGuard.ts).
//  D-73: giveFeedback has NO on-chain dedup (every call = a new feedbackIndex, VERIFIED in 03-RESEARCH);
//  Sequa MUST guard against double-submission per (follower, position) off-chain, or a retry / restart /
//  re-run of the feedback runbook would inflate reputation with duplicate NewFeedback for the same close.
//
//  This pins the OBSERVABLE behavior BEFORE the implementation:
//    - hasFedBack(follower, posId) === false on a FRESH guard path.
//    - after markFedBack(...), hasFedBack(...) === true (the position is now suppressed).
//    - a SECOND markFedBack/hasFedBack for the SAME (follower, posId) still reads true (no duplicate
//      slot, no throw) — the guard suppresses re-submission idempotently.
//    - a DIFFERENT posId for the same follower reads false (the guard is per-(follower, position),
//      NOT per-follower — distinct closed round-trips each accrue their own honest feedback).
//
//  WHY LAZY IMPORT: `./feedbackGuard` does NOT exist yet (lands in 03-03). A STATIC top-level import of
//  the unwritten module crashes this file's collection at load; resolving it LAZILY inside each `it`
//  (`await import('./feedbackGuard')`) keeps the file collectible so the 119+ existing tests stay green
//  — the ONLY failure is module resolution (`Failed to load url ./feedbackGuard`), the correct Wave-0 RED.
//
//  ISOLATION (T-03-03): the guard JSON is written under os.tmpdir() with a unique filename and cleaned up
//  in afterEach — NEVER the real agent/feedback-guard.json (mirrors cursor.test.ts's tmpdir discipline).
//  No secret material is involved: the guard stores only tx hashes / positionIds, never keys.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Lazily load the not-yet-written 03-03 guard module. Dynamic import (rather than a static top-level
 * import of the unwritten `./feedbackGuard` MODULE) keeps this file collectible so the existing 119+
 * tests stay green; each `it` awaiting this loader is RED until 03-03 lands (the Wave-0 state).
 */
async function loadGuard(): Promise<{
  hasFedBack: (follower: `0x${string}`, positionId: string, path?: string) => boolean;
  markFedBack: (
    follower: `0x${string}`,
    positionId: string,
    rec: { feedbackTx: `0x${string}`; feedbackHash: `0x${string}`; ts: string },
    path?: string,
  ) => void;
}> {
  const mod = await import('./feedbackGuard');
  return {
    hasFedBack: (mod as Record<string, unknown>).hasFedBack as never,
    markFedBack: (mod as Record<string, unknown>).markFedBack as never,
  };
}

// A real demo-follower EOA literal (the impl checksums via viem getAddress; the test passes plain hex).
const FOLLOWER = '0x28071D753010D01E1E4F1b9b98585520fD316675' as const;
const POSITION_A = '0x28071D753010D01E1E4F1b9b98585520fD316675:42';
const POSITION_B = '0x28071D753010D01E1E4F1b9b98585520fD316675:43';

// A representative guard record (tx hashes / hash / timestamp — NO secret material, T-03-03).
const REC = {
  feedbackTx: ('0x' + 'ab'.repeat(32)) as `0x${string}`,
  feedbackHash: ('0x' + 'cd'.repeat(32)) as `0x${string}`,
  ts: '2026-06-14T00:00:00.000Z',
};

// Each test gets a fresh temp dir + unique guard path so they never collide or touch the real file.
const tmpDirs: string[] = [];
function freshGuardPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sequa-fbguard-'));
  tmpDirs.push(dir);
  return join(dir, `feedback-guard.${Math.random().toString(36).slice(2)}.json`);
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('feedbackGuard — per-(follower, position) idempotency guard (D-73)', () => {
  it('hasFedBack is FALSE on a fresh guard path (no false positives before any mark)', async () => {
    const { hasFedBack } = await loadGuard(); // RED until 03-03
    const path = freshGuardPath(); // never created
    expect(hasFedBack(FOLLOWER, POSITION_A, path)).toBe(false);
  });

  it('after markFedBack, hasFedBack is TRUE for that (follower, position)', async () => {
    const { hasFedBack, markFedBack } = await loadGuard(); // RED until 03-03
    const path = freshGuardPath();
    markFedBack(FOLLOWER, POSITION_A, REC, path);
    expect(hasFedBack(FOLLOWER, POSITION_A, path)).toBe(true);
  });

  it('a SECOND mark/read for the SAME (follower, position) still reads true (idempotent, no throw)', async () => {
    const { hasFedBack, markFedBack } = await loadGuard(); // RED until 03-03
    const path = freshGuardPath();
    markFedBack(FOLLOWER, POSITION_A, REC, path);
    // A retry / re-run must NOT throw and must NOT create a duplicate slot — the guard suppresses it.
    expect(() => markFedBack(FOLLOWER, POSITION_A, REC, path)).not.toThrow();
    expect(hasFedBack(FOLLOWER, POSITION_A, path)).toBe(true);
  });

  it('a DIFFERENT position for the same follower reads FALSE (per-position, NOT per-follower)', async () => {
    const { hasFedBack, markFedBack } = await loadGuard(); // RED until 03-03
    const path = freshGuardPath();
    markFedBack(FOLLOWER, POSITION_A, REC, path);
    // POSITION_B is a distinct closed round-trip → it has NOT been fed back → false (it can still accrue).
    expect(hasFedBack(FOLLOWER, POSITION_B, path)).toBe(false);
  });
});
