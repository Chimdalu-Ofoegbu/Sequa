// store/thesisStore.ts
// Off-chain thesis persistence (D-09/D-37). For every narrated signal the runtime writes
//   theses/<agentId>/<signalId>.json   = { agentId, signalId, thesis, ts }
// locally (gitignored) AND publishes it to the dedicated `sequa-agent` repo via the GitHub Contents
// API, so the Phase 4 frontend can read it over CDN-fronted raw.githubusercontent.com.
//
// WHY THE CONTENTS API (not local git): the agent runs INSIDE the Sequa repo working tree. The first
// design git-committed `theses/` in place and tried to push the Sequa repo HEAD to the sequa-agent
// remote — which polluted Sequa's history (a stray chore(theses) commit per signal) and failed at the
// push (unrelated histories / unstaged changes). The Contents API publishes ONE file to the dedicated
// repo with zero local git: no cross-repo contamination, no rebase race, no commit-flood debounce.
//
// IMPORTANT (AI-SPEC §4 stateless): the thesis JSON is WRITE-ONLY from the agent's perspective — it is
// never read back into a prompt; it is commentary on the card, never an input to the next call.
//
// Degradation (Pitfall 5): a write or publish failure NEVER throws to the caller. It runs off the hot
// path, after the trade settled — the local JSON stays on disk and each signal's publish is fully
// independent, so one failure never affects the trade or a later signal.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repo root that holds the local (gitignored) `theses/` tree (repo root = agent/../). */
function repoRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // agent/src/store -> ../../.. -> repo root
  return resolve(here, '..', '..', '..');
}

/** Absolute path to theses/<agentId>/<signalId>.json under the repo root (local cache, gitignored). */
export function thesisPath(agentId: string, signalId: string): string {
  return resolve(repoRoot(), 'theses', String(agentId), `${String(signalId)}.json`);
}

/** The JSON record persisted per (agentId, signalId). */
export interface ThesisRecord {
  agentId: string;
  signalId: string;
  thesis: string;
  ts: string; // ISO-8601 write time
}

/** Publishing is enabled only when a PAT and a remote are present and not explicitly disabled. */
function publishEnabled(): boolean {
  return Boolean(
    process.env.GITHUB_PAT && process.env.THESIS_GIT_REMOTE && process.env.THESIS_GIT_PUSH !== 'false',
  );
}

/** Parse `owner/repo` from THESIS_GIT_REMOTE (https://github.com/owner/repo[.git]). */
export function parseOwnerRepo(remote: string): { owner: string; repo: string } | null {
  const m = remote.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (!m || !m[1] || !m[2]) return null;
  return { owner: m[1], repo: m[2] };
}

/**
 * publishThesis — PUT theses/<agentId>/<signalId>.json into the dedicated repo via the GitHub Contents
 * API. Each thesis is a unique new file (create); on the rare pre-existing path we fetch its sha and
 * update (idempotent re-publish/backfill). Best-effort: returns false + logs a structured warning on
 * any non-2xx or network error. NEVER throws.
 */
export async function publishThesis(record: ThesisRecord, jsonBody: string): Promise<boolean> {
  const pat = process.env.GITHUB_PAT;
  const remote = process.env.THESIS_GIT_REMOTE;
  if (!pat || !remote) return false;
  const parsed = parseOwnerRepo(remote);
  if (!parsed) {
    console.warn({ reason: 'thesis_remote_unparseable', remote });
    return false;
  }
  const { owner, repo } = parsed;
  const repoPath = `theses/${record.agentId}/${record.signalId}.json`;
  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${repoPath}`;
  const content = Buffer.from(jsonBody, 'utf8').toString('base64');
  const headers: Record<string, string> = {
    Authorization: `Bearer ${pat}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'sequa-agent',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  // If the file already exists (re-publish/backfill), the Contents API needs its sha to update.
  let sha: string | undefined;
  try {
    const head = await fetch(`${url}?ref=main`, { headers });
    if (head.ok) sha = ((await head.json()) as { sha?: string }).sha;
  } catch {
    // treat as a fresh create
  }

  const body = JSON.stringify({
    message: `chore(theses): publish ${repoPath}`,
    content,
    branch: 'main',
    ...(sha ? { sha } : {}),
  });

  try {
    const res = await fetch(url, { method: 'PUT', headers, body });
    if (res.ok) {
      console.log({ event: 'thesis_published', signalId: record.signalId, path: repoPath });
      return true;
    }
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    console.warn({ reason: 'thesis_publish_failed', status: res.status, signalId: record.signalId, detail });
    return false;
  } catch (err) {
    console.warn({ reason: 'thesis_publish_error', signalId: record.signalId, err: String(err) });
    return false;
  }
}

/**
 * writeThesis — persist the thesis JSON locally (gitignored cache) and publish it to the dedicated repo
 * via the Contents API. NEVER throws: a filesystem or publish error is logged (structured stdout) and
 * swallowed, because this runs after the trade has already settled (off the hot path, Pitfall 5).
 */
export async function writeThesis(agentId: string, signalId: string, thesis: string): Promise<void> {
  const record: ThesisRecord = {
    agentId: String(agentId),
    signalId: String(signalId),
    thesis,
    ts: new Date().toISOString(),
  };
  const jsonBody = JSON.stringify(record, null, 2) + '\n';
  const path = thesisPath(record.agentId, record.signalId);

  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, jsonBody, 'utf8');
  } catch (err) {
    console.warn({ signalId: record.signalId, reason: 'thesis_write_failed', err: String(err) });
    return; // nothing to publish if the local write failed
  }

  if (publishEnabled()) {
    // never throws — publishThesis swallows its own errors, but guard anyway (belt + suspenders).
    await publishThesis(record, jsonBody).catch((err) =>
      console.warn({ signalId: record.signalId, reason: 'thesis_publish_unexpected', err: String(err) }),
    );
  }
}
