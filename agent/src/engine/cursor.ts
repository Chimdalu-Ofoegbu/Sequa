// engine/cursor.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  The engine's persisted block cursor (D-56/D-61) — the ONLY durable progress marker for the
//  mirror loop. Because `executeTrade` is NOT idempotent for BUYs (a re-dispatch re-pulls capital),
//  the cursor must:
//    (a) initialise to the SourceRegistry DEPLOY BLOCK (39799266), never genesis — scanning from 0
//        would re-process the entire history and re-attempt already-mirrored BUYs.
//    (b) round-trip a bigint EXACTLY (block numbers can exceed Number.MAX_SAFE_INTEGER), so the
//        artifact stores the block as a decimal STRING and parses it back with BigInt().
//    (c) persist ATOMICALLY (write-temp-then-rename) so a crash never strands a half-written /
//        corrupt cursor that would re-scan attempted BUYs (02-RESEARCH Open Q4 — rename is atomic on
//        the same filesystem).
//
//  Turns the Plan 02-02 spec (src/engine/cursor.test.ts) GREEN.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { loadAddresses } from '../chain/clients';

/** The init floor when no cursor exists yet — the SourceRegistry deploy block, never genesis (D-56/D-61). */
const DEPLOY_BLOCK_FALLBACK = 39799266n;

/** The cursor artifact's on-disk shape — block stored as a decimal STRING to survive >2^53 magnitudes. */
interface CursorFile {
  lastProcessedBlock: string;
}

/**
 * The default cursor artifact path — `agent/engine.cursor.json` (gitignored). Located relative to
 * this module (agent/src/engine → agent) like clients.ts/addressesJsonPath, so it resolves the same
 * regardless of the process cwd.
 */
export function cursorPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // agent/src/engine  ->  ../..  -> agent
  return resolve(here, '..', '..', 'engine.cursor.json');
}

/**
 * readCursor — the last fully-processed block. If the artifact is absent/unreadable/corrupt, returns
 * the SourceRegistry deploy block (from addresses.json `sourceRegistryDeployBlock`, default 39799266n)
 * — NEVER genesis. Otherwise parses `{ lastProcessedBlock }` back to an EXACT bigint.
 */
export function readCursor(path: string = cursorPath()): bigint {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    // absent / unreadable → default to the deploy block (D-56/D-61), never 0.
    return deployBlockDefault();
  }
  try {
    const parsed = JSON.parse(raw) as CursorFile;
    if (parsed && typeof parsed.lastProcessedBlock === 'string' && parsed.lastProcessedBlock.length > 0) {
      return BigInt(parsed.lastProcessedBlock);
    }
  } catch {
    // corrupt JSON → fall through to the deploy-block default (a crash mid-write must not strand us at 0).
  }
  return deployBlockDefault();
}

/**
 * writeCursor — persist `block` ATOMICALLY: write the JSON to a `.tmp` sibling then renameSync it over
 * the durable path (atomic on the same filesystem). A subsequent write OVERWRITES the prior value —
 * the cursor only moves forward by replacement. No `.tmp` sibling remains after a successful write.
 */
export function writeCursor(block: bigint, path: string = cursorPath()): void {
  const tmp = `${path}.tmp`;
  const body: CursorFile = { lastProcessedBlock: block.toString() };
  writeFileSync(tmp, JSON.stringify(body, null, 2) + '\n', 'utf8');
  renameSync(tmp, path); // atomic replace on the same FS (02-RESEARCH Open Q4)
}

/** The deploy-block init floor — addresses.json `sourceRegistryDeployBlock`, or 39799266n if unreadable. */
function deployBlockDefault(): bigint {
  try {
    const block = loadAddresses().sourceRegistryDeployBlock;
    if (block !== undefined && block !== null) return BigInt(block);
  } catch {
    // addresses.json unreadable in a bare test env → fall back to the pinned constant.
  }
  return DEPLOY_BLOCK_FALLBACK;
}
