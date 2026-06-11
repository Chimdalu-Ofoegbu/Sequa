# Sequa source agent — always-on poll loop (D-35).
#
# IMPORTANT — build context + addresses.json:
#   The runtime reads addresses.json from the REPO ROOT (one level above agent/),
#   so build from the repo root with this Dockerfile explicitly and make sure both
#   the agent/ dir and addresses.json are in the build context:
#
#     docker build -f agent/Dockerfile -t sequa-agent .
#
#   (Running `docker build agent/` would NOT see addresses.json and the agent would
#   fail its fail-closed boot guard, assertConfig(), on the missing registry/agentId.)
#
# IMPORTANT — secrets are provided at RUNTIME, never baked into the image:
#   OPERATOR_PRIVATE_KEY, ANTHROPIC_API_KEY, GITHUB_PAT, AGENT_URI, THESIS_GIT_REMOTE
#   (+ optional HEALTH_PORT, RECONCILE_FROM_BLOCK). agentId (147) is read from
#   addresses.json. See agent/.env.example and RUN.md. Pass them with
#   `--env-file agent/.env` or your host's secret store — do NOT COPY .env in.
#   .env is gitignored and must never be committed or layered into the image (D-26/D-41).
#
# The noise bot (D-24) runs as a SEPARATE command/container on its own EOA:
#     docker run --env-file agent/.env sequa-agent node --import tsx scripts/noiseBot.ts

FROM node:20-slim

WORKDIR /app

# 1) Install agent deps first (cache-friendly layer).
COPY agent/package.json agent/package-lock.json* ./agent/
RUN cd agent && (npm ci || npm install)

# 2) Copy the agent source and the repo-root addresses.json (the single source of truth
#    the runtime validates fail-closed). addresses.json lives at /app/addresses.json so the
#    agent (cwd /app/agent) resolves it at ../addresses.json as it does in the repo.
COPY agent/ ./agent/
COPY addresses.json ./addresses.json

WORKDIR /app/agent

# /healthz liveness endpoint (D-38). Defaults to 8080 (override with HEALTH_PORT at runtime).
EXPOSE 8080

# Single-process, orphan-resilient entry (node --import tsx, not a bare npx wrapper).
CMD ["node", "--import", "tsx", "src/index.ts"]
