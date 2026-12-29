#!/usr/bin/env bash
# Puts one commit of main live. GitHub runs it over SSH. By hand: bash ~/brief-ready/.github/deploy.sh FULL_COMMIT_ID
# It builds in a second folder, so the site stays up. If the new version does not start, the old one comes back.
set -euo pipefail

LIVE=~/brief-ready NEW=~/brief-ready-new OLD=~/brief-ready-old

die() { echo "DEPLOY FAILED: $*" >&2; exit 1; }
# Closes the lock (9), so PM2 cannot keep holding it.
pm() { pm2 "$@" 9>&- >/dev/null; }
healthy() { curl -fsS -o /dev/null --max-time 5 --retry 15 --retry-delay 1 --retry-all-errors http://127.0.0.1:3100; }

# A function, because bash must read the whole file before the folder it lies in is moved.
main() {
  local commit=${1:-${SSH_ORIGINAL_COMMAND:-}}
  [[ $commit =~ ^[0-9a-f]{40}$ ]] || die "give one full commit ID"
  exec 9>~/.brief-ready-deploy.lock
  flock -n 9 || die "another deploy is running"

  git -C "$LIVE" fetch -q origin main
  git -C "$LIVE" merge-base --is-ancestor "$commit" origin/main || die "$commit is not on main"

  rm -rf "$NEW"
  mkdir "$NEW"
  cp -a "$LIVE/.git" "$LIVE/.env" "$NEW/"
  git -C "$NEW" checkout -qf -B main "$commit"
  [ -f "$NEW/.github/deploy.sh" ] || die "$commit is older than this script. Use the steps in doc/deploy.md"
  cd "$NEW"
  npm ci --include=dev --no-audit --no-fund --loglevel=error
  nice -n 10 npm run build
  cd ~

  # The site is down from here until the restart. Reviews that are running may finish first.
  rm -rf "$OLD"
  pm stop brief-ready
  mv "$LIVE" "$OLD"
  mv "$NEW" "$LIVE"
  if pm restart brief-ready && healthy; then
    echo "LIVE: $commit"
    return
  fi

  pm stop brief-ready || true # It may have crashed already.
  mv "$LIVE" "$NEW"
  mv "$OLD" "$LIVE"
  pm restart brief-ready
  healthy || die "$commit did not start, and the old version did not come back. THE SITE IS DOWN. See: pm2 logs brief-ready"
  die "$commit did not start. The old version is live again. See: pm2 logs brief-ready"
}

main "$@"; exit
