#!/usr/bin/env bash
# Clone one commit with a read-only deploy key, then drop the key before any project code runs.
set -euo pipefail
mkdir -p "$LOGS"
key="$RUNNER_TEMP/deploy_key"; trap 'rm -f "$key"' EXIT
(umask 077; printf '%s\n' "$DEPLOY_KEY" > "$key"); unset DEPLOY_KEY
# GitHub's published host keys, from its API over TLS.
curl -fsS https://api.github.com/meta | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>JSON.parse(s).ssh_keys.forEach(k=>console.log("github.com "+k)))' > "$RUNNER_TEMP/known_hosts"
export GIT_SSH_COMMAND="ssh -i $key -o IdentitiesOnly=yes -o UserKnownHostsFile=$RUNNER_TEMP/known_hosts -o StrictHostKeyChecking=yes"
{
  git init -q "$SRC"; cd "$SRC"
  git fetch -q --depth 1 git@github.com:MinhOmega/drivesync-albums.git "$SHA"
  git checkout -q FETCH_HEAD
} >> "$LOGS/fetch.log" 2>&1 || { echo "could not fetch the commit"; exit 1; }
rm -f "$key"
cd "$SRC"
# No Cloudflare account here: every binding stays local, and secrets are throwaway values.
sed -i -E 's/"remote"[[:space:]]*:[[:space:]]*true/"remote": false/' wrangler.jsonc worker/wrangler.jsonc
printf 'BETTER_AUTH_SECRET=%s\nEMAIL_PROVIDER=stub\nPUBLIC_APP_URL=http://localhost:4321\n' "$(openssl rand -hex 32)" > .dev.vars
npm install -g corepack@latest >> "$LOGS/install.log" 2>&1 && corepack enable >> "$LOGS/install.log" 2>&1
pnpm install --frozen-lockfile >> "$LOGS/install.log" 2>&1 || { echo "dependency install failed"; exit 1; }
echo "source ready"
