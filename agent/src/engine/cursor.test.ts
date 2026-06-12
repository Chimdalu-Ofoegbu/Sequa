// src/engine/cursor.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the persisted block cursor (D-61). `readCursor`/`writeCursor` land in
//  `src/engine/cursor.ts` in Plan 02-04, which turns this spec GREEN. Until then it is RED ONLY
//  because the import cannot resolve — the correct Wave-0 state.
//
//  D-61 cursor discipline this spec anchors BEFORE the implementation (T-02-30 — BUY re-dispatch on
//  restart): the cursor is the engine's only durable progress marker. Because `executeTrade` is NOT
//  idempotent for BUYs (re-dispatching re-pulls capital), the cursor must (a) initialise to the
//  SourceRegistry deploy block (never genesis), (b) round-trip a bigint exactly, and (c) persist
//  atomically (write-temp-then-rename) so a crash never leaves a half-written / corrupt cursor that
//  would re-scan attempted BUYs.
//
//  Tests use an isolated temp path under os.tmpdir() with a unique filename so they NEVER touch the
//  real engine.cursor.json.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect, afterEach } from 'vitest';
import { readCursor, writeCursor } from './cursor';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

// The SourceRegistry deploy block — the init default the cursor MUST start at, never block 0.
// (Same default the reconciler uses; scanning from genesis would re-process the whole history.)
const DEPLOY_BLOCK = 39799266n;

// Each test gets a fresh temp dir + unique cursor path so they never collide or touch the real file.
const tmpDirs: string[] = [];
function freshCursorPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sequa-cursor-'));
  tmpDirs.push(dir);
  return join(dir, `engine.cursor.${Math.random().toString(36).slice(2)}.json`);
}

afterEach(() => {
  for (const dir of tmpDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('cursor — persisted block cursor (D-61, init + atomic round-trip)', () => {
  it('readCursor on an ABSENT file returns the SourceRegistry deploy block (NOT 0)', () => {
    const path = freshCursorPath(); // never created
    const cursor = readCursor(path);
    expect(cursor).toBe(DEPLOY_BLOCK);
    expect(cursor).not.toBe(0n); // genesis must never be the default
  });

  it('writeCursor then readCursor round-trips a bigint EXACTLY (no precision loss)', () => {
    const path = freshCursorPath();
    writeCursor(40_000_123n, path);
    expect(readCursor(path)).toBe(40_000_123n);
  });

  it('round-trips a value well above Number.MAX_SAFE-fragile magnitudes as an exact bigint', () => {
    const path = freshCursorPath();
    const big = 9_007_199_254_740_993n; // MAX_SAFE_INTEGER + 2 → would lose precision as a JS number
    writeCursor(big, path);
    expect(readCursor(path)).toBe(big);
  });

  it('is ATOMIC: after writeCursor no .tmp sibling remains and the file is valid JSON (temp-then-rename)', () => {
    const path = freshCursorPath();
    writeCursor(40_500_000n, path);

    // the durable file exists and is valid JSON:
    expect(existsSync(path)).toBe(true);
    const raw = readFileSync(path, 'utf8');
    expect(() => JSON.parse(raw)).not.toThrow();

    // NO leftover temp sibling (the write-temp-then-rename must not strand a .tmp file):
    const siblings = readdirSync(dirname(path));
    expect(siblings.some((f) => f.endsWith('.tmp'))).toBe(false);
  });

  it('a subsequent writeCursor OVERWRITES the prior value (cursor only moves forward by replacement)', () => {
    const path = freshCursorPath();
    writeCursor(40_000_000n, path);
    writeCursor(40_009_999n, path);
    expect(readCursor(path)).toBe(40_009_999n);
  });
});
