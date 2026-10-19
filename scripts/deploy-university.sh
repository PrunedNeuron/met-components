#!/usr/bin/env bash
# Local-only, interactive production deployment for the metcomponents DokuWiki
# plugin. Connect the Cisco VPN manually before running this script.

if [[ "${BASH_SOURCE[0]}" != "$0" ]]; then
  printf '%s\n' \
    'ERROR: do not source this script.' \
    'Run: ./scripts/deploy-university.sh --plan' >&2
  return 1
fi

set -Eeuo pipefail
umask 077

readonly REPOSITORY='PrunedNeuron/met-components'
readonly RELEASE_BRANCH='main'
readonly LEGACY_UNSIGNED_TAG='v0.2.0'

readonly SSH_HOST='www2.meteo.uni-bonn.de'
readonly SSH_USER='amishra'
readonly ENDPOINT="${SSH_USER}@${SSH_HOST}"

readonly SITE='/httpd/htdocs/spp2115'
readonly PLUGIN='metcomponents'
readonly DEST="${SITE}/lib/plugins/${PLUGIN}"
readonly REMOTE_STATE_NAME='metcomponents-deploy-spp2115'
# How long component chunks of earlier releases stay deployed for pages that
# were opened before an update (see "Carrying the live release chunks").
readonly CHUNK_RETENTION_DAYS=30

readonly KEEP_REMOTE_BACKUPS=3
readonly KEEP_LOCAL_RUNS=30

mode='plan'
case ${1:-} in
  '') ;;
  --plan|--dry-run) mode='plan' ;;
  --apply) mode='apply' ;;
  --help)
    cat <<'HELP'
Usage: ./scripts/deploy-university.sh [--plan|--dry-run|--apply]

  --plan      Default. Validate/build the exact origin/main release and show a
              checksum-based read-only production plan. No remote mutation.
  --dry-run   Alias for --plan.
  --apply     Repeat validation, require exact confirmation, create and verify
              staging and rollback backup, activate, verify, and retain the
              newest three persistent backups.

Cisco VPN handling is deliberately not automated.
HELP
    exit 0
    ;;
  *) printf 'ERROR: expected --plan, --dry-run, --apply, or --help\n' >&2; exit 2 ;;
esac
(( $# <= 1 )) || { printf 'ERROR: too many arguments\n' >&2; exit 2; }

for tool in awk bash chmod cmp cp date du find flock gh git grep head mkdir \
  mktemp node pnpm realpath rm rmdir rsync sha256sum sort ssh stat tee; do
  command -v "$tool" >/dev/null || {
    printf 'ERROR: required local tool missing: %s\n' "$tool" >&2
    exit 1
  }
done

[[ -t 0 && -t 1 && -t 2 ]] || {
  printf 'ERROR: an interactive terminal is required\n' >&2
  exit 1
}
[[ -z ${CI:-} && ${GITHUB_ACTIONS:-} != true ]] || {
  printf 'ERROR: production deployment is local-only; CI is refused\n' >&2
  exit 1
}

script_path=$(realpath -- "${BASH_SOURCE[0]}")
readonly SCRIPT_PATH="$script_path"
repo_root=$(git -C "${SCRIPT_PATH%/*}/.." rev-parse --show-toplevel)
readonly REPO_ROOT="$repo_root"

# One local deployment/plan at a time.
local_lock_dir="/tmp/metcomponents-production-deploy-lock-$UID"
if ! mkdir -m 700 -- "$local_lock_dir" 2>/dev/null; then
  [[ -d "$local_lock_dir" && ! -L "$local_lock_dir" && -O "$local_lock_dir" \
     && $(stat -c %a "$local_lock_dir") == 700 ]] || {
    printf 'ERROR: unsafe local lock directory\n' >&2
    exit 1
  }
fi
[[ ! -L "$local_lock_dir/lock" ]] || { printf 'ERROR: unsafe local lock file\n' >&2; exit 1; }
exec 9>"$local_lock_dir/lock"
flock -n 9 || { printf 'ERROR: another deployment/plan is running\n' >&2; exit 1; }

# Private local audit log.
state_base=${XDG_STATE_HOME:-${HOME:?HOME must be set}/.local/state}/met-components-production-deploy
[[ "$state_base" == /* ]] || { printf 'ERROR: state path must be absolute\n' >&2; exit 1; }
mkdir -p -- "$state_base/runs"
chmod 700 -- "$state_base" "$state_base/runs"
[[ -O "$state_base" && ! -L "$state_base" ]] || { printf 'ERROR: unsafe state directory\n' >&2; exit 1; }
case "$(realpath -- "$state_base")/" in "$REPO_ROOT/"*) printf 'ERROR: audit state is inside repo\n' >&2; exit 1;; esac

run_dir=$(mktemp -d "$state_base/runs/$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
readonly RUN_DIR="$run_dir"
readonly RUN_ID="${RUN_DIR##*/}"
readonly LOG_FILE="$RUN_DIR/operations.log"
touch "$LOG_FILE"
chmod 600 "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

start_seconds=$SECONDS
runtime_dir=''
worktree=''
payload=''
socket=''
master_started=false

remote_home=''
remote_state=''
backup_root=''
lock_path=''
remote_locked=false
temp_root=''
stage=''
rollback_path=''
backup=''
backup_created=false
activation_attempted=false
verified=false
preserve_remote_state=false

release_tag=''
release_commit=''

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*"; exit 1; }
timestamp_output() {
  local line
  while IFS= read -r line || [[ -n "$line" ]]; do log "$line"; done
}
ssh_remote() { ssh "${SSH_REUSE[@]}" "$ENDPOINT" "$@"; }

normalize_plan() {
  awk '$1 == "*deleting" || length($1) == 11 { print }' "$1" | LC_ALL=C sort -u > "$2"
}

run_plan() {
  local remote_path=$1 raw=$2 description=$3
  log "$description"
  rsync "${PLAN_OPTS[@]}" -- "$payload/" "$ENDPOINT:$remote_path/" 2>&1 |
    tee "$raw" | timestamp_output
}

remove_unused_backup() {
  [[ "$backup_created" == true && "$activation_attempted" == false && -n "$backup" ]] || return 0
  log "Removing unused backup $backup"
  ssh_remote sh -s -- "$backup_root" "$backup" <<'REMOTE'
set -eu
root=$1; backup=$2; uid=$(id -u)
case "$backup" in "$root"/metcomponents-*) ;; *) exit 1;; esac
test -d "$backup"; test ! -L "$backup"; test "$(stat -c %u "$backup")" = "$uid"
rm -rf -- "$backup"
REMOTE
  backup_created=false
}

remove_temp_root() {
  [[ -n "$temp_root" ]] || return 0
  ssh_remote sh -s -- "$SITE" "$temp_root" <<'REMOTE'
set -eu
site=$1; tmp=$2; uid=$(id -u); plugins="$site/lib/plugins"
case "$tmp" in "$site"/.metcomponents-deploy-*) ;; *) exit 1;; esac
test -d "$tmp"; test ! -L "$tmp"
test "$(stat -c %u "$tmp")" = "$uid"
test "$(stat -c %d "$tmp")" = "$(stat -c %d "$plugins")"
rm -rf -- "$tmp"
REMOTE
  temp_root=''; stage=''; rollback_path=''
}

release_remote_lock() {
  [[ "$remote_locked" == true ]] || return 0
  ssh_remote sh -s -- "$lock_path" "$RUN_ID" <<'REMOTE'
set -eu
lock=$1; token=$2
test -d "$lock"; test ! -L "$lock"
test -f "$lock/metadata"; test ! -L "$lock/metadata"
grep -Fx "token=$token" "$lock/metadata" >/dev/null
rm -f -- "$lock/metadata"
rmdir -- "$lock"
REMOTE
  remote_locked=false
}

rollback_remote() {
  [[ "$activation_attempted" == true && "$verified" == false \
     && -n "$temp_root" && -n "$backup" ]] || return 0

  log "ROLLBACK: restoring previous production from $backup"
  if ssh_remote sh -s -- \
      "$SITE" "$DEST" "$temp_root" "$rollback_path" \
      "$backup_root" "$backup" "$lock_path" "$RUN_ID" <<'REMOTE'
set -eu
site=$1; dest=$2; tmp=$3; rollback=$4
backup_root=$5; backup=$6; lock=$7; token=$8
uid=$(id -u); plugins="$site/lib/plugins"; dev=$(stat -c %d "$plugins")

case "$tmp" in "$site"/.metcomponents-deploy-*) ;; *) exit 1;; esac
case "$rollback" in "$tmp"/rollback) ;; *) exit 1;; esac
case "$backup" in "$backup_root"/metcomponents-*) ;; *) exit 1;; esac

test -d "$tmp"; test ! -L "$tmp"; test "$(stat -c %u "$tmp")" = "$uid"
test "$(stat -c %d "$tmp")" = "$dev"
test -d "$backup"; test ! -L "$backup"
test -d "$lock"; test -f "$lock/metadata"
grep -Fx "token=$token" "$lock/metadata" >/dev/null

# If the activation-side trap already restored production, do nothing.
if [ -d "$dest" ] && [ ! -L "$dest" ]; then
  diff=$(rsync -rcn --delete --itemize-changes --out-format='%i %n%L' -- "$backup/" "$dest/")
  if [ -z "$diff" ]; then
    printf 'state=rolled-back\n' >> "$lock/metadata"
    exit 0
  fi
fi

failed="$tmp/failed"
test ! -e "$failed"

if [ -d "$rollback" ] && [ ! -L "$rollback" ]; then
  restore="$rollback"
else
  # Fallback: reconstruct a same-filesystem restore tree from the persistent
  # HOME backup before touching the current live pathname.
  restore="$tmp/restore"
  test ! -e "$restore"
  mkdir -- "$restore"; chmod 700 -- "$restore"
  rsync -rltp --no-owner --no-group --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r -- "$backup/" "$restore/"
  diff=$(rsync -rcn --delete --itemize-changes --out-format='%i %n%L' -- "$backup/" "$restore/")
  [ -z "$diff" ] || { printf '%s\n' "$diff" >&2; exit 1; }
  chmod 755 -- "$restore"
fi

if [ -e "$dest" ]; then
  test -d "$dest"; test ! -L "$dest"
  mv -- "$dest" "$failed"
fi

if ! mv -- "$restore" "$dest"; then
  [ -e "$dest" ] || { [ ! -d "$failed" ] || mv -- "$failed" "$dest" || true; }
  exit 1
fi

diff=$(rsync -rcn --delete --itemize-changes --out-format='%i %n%L' -- "$backup/" "$dest/")
[ -z "$diff" ] || { printf '%s\n' "$diff" >&2; exit 1; }

if [ -d "$failed" ] && [ ! -L "$failed" ]; then rm -rf -- "$failed"; fi
printf 'state=rolled-back\n' >> "$lock/metadata"
REMOTE
  then
    log 'ROLLBACK: previous production restored and checksum-verified'
    return 0
  fi

  preserve_remote_state=true
  log 'CRITICAL: rollback could not be completed and verified'
  log "CRITICAL: leaving lock/temp state for inspection: $lock_path ; $temp_root"
  return 1
}

prune_local_runs() {
  find "$state_base/runs" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' |
    grep -E '^[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]+$' |
    LC_ALL=C sort -r |
    awk -v keep="$KEEP_LOCAL_RUNS" 'NR > keep' |
    while IFS= read -r name; do
      [[ -n "$name" ]] || continue
      p="$state_base/runs/$name"
      [[ -d "$p" && ! -L "$p" ]] && rm -rf -- "$p"
    done
}

cleanup() {
  local result=$?
  trap - EXIT INT TERM HUP ERR
  set +e

  if (( result != 0 )) && [[ "$activation_attempted" == true && "$verified" == false ]]; then
    rollback_remote || true
  fi
  if (( result != 0 )) && [[ "$activation_attempted" == false ]]; then
    remove_unused_backup || log 'WARNING: could not remove unused backup'
  fi

  if [[ "$preserve_remote_state" == false && "$master_started" == true ]]; then
    [[ -z "$temp_root" ]] || remove_temp_root || log "WARNING: temp cleanup failed: $temp_root"
    [[ "$remote_locked" == false ]] || release_remote_lock || log "WARNING: lock cleanup failed: $lock_path"
  fi

  if [[ "$master_started" == true && -n "$socket" && -S "$socket" ]]; then
    ssh -F /dev/null -S "$socket" -O exit "$ENDPOINT" >/dev/null 2>&1 || true
  fi
  [[ -z "$worktree" ]] || git -C "$REPO_ROOT" worktree remove --force "$worktree" >/dev/null 2>&1 || true

  if [[ -n "$runtime_dir" && -d "$runtime_dir" ]]; then
    case "$runtime_dir" in
      /tmp/metcomponents-deploy-*|"${XDG_RUNTIME_DIR:-/nonexistent}"/metcomponents-deploy-*) rm -rf -- "$runtime_dir" ;;
      *) log "WARNING: refusing unexpected runtime cleanup path $runtime_dir" ;;
    esac
  fi

  log "END run=$RUN_ID exit=$result elapsed_seconds=$((SECONDS - start_seconds)) audit=$RUN_DIR"
  prune_local_runs || true
  exit "$result"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
trap 'log "Failure at script line $LINENO"' ERR

log "START run=$RUN_ID mode=$mode target=$ENDPOINT:$DEST"
log 'Cisco VPN management is intentionally external'
cp -- "$SCRIPT_PATH" "$RUN_DIR/deploy-university.sh"
chmod 600 -- "$RUN_DIR/deploy-university.sh"
log "script_sha256=$(sha256sum "$RUN_DIR/deploy-university.sh" | awk '{print $1}')"
{ git --version; pnpm --version; rsync --version; ssh -V; gh --version; } 2>&1 | timestamp_output

# -----------------------------------------------------------------------------
# Exact release selection, signature checks, build and payload construction.
# -----------------------------------------------------------------------------

origin=$(git -C "$REPO_ROOT" remote get-url origin) || die 'origin remote missing'
case "$origin" in
  "git@github.com:$REPOSITORY.git"|"ssh://git@github.com/$REPOSITORY.git"|\
  "https://github.com/$REPOSITORY"|"https://github.com/$REPOSITORY.git"|\
  "gh:$REPOSITORY"|"gh:$REPOSITORY.git") ;;
  *) die "unexpected origin: $origin" ;;
esac

log 'Fetching origin/main and tags'
git -C "$REPO_ROOT" fetch --prune --tags origin
release_commit=$(git -C "$REPO_ROOT" rev-parse --verify "refs/remotes/origin/$RELEASE_BRANCH")
readonly RELEASE_COMMIT="$release_commit"

worktree=$(mktemp -d "${TMPDIR:-/tmp}/metcomponents-release-XXXXXXXX")
rmdir -- "$worktree"
git -C "$REPO_ROOT" worktree add --detach "$worktree" "$RELEASE_COMMIT"

version=$(node -e '
  const fs = require("fs");
  const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  process.stdout.write(p.version ?? "");
' "$worktree/package.json")
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "invalid version: $version"
release_tag="v$version"

[[ $(git -C "$REPO_ROOT" cat-file -t "refs/tags/$release_tag" 2>/dev/null || true) == tag ]] || die "$release_tag is not an annotated tag"
[[ $(git -C "$REPO_ROOT" rev-parse "$release_tag^{commit}") == "$RELEASE_COMMIT" ]] || die "origin/main is not exactly $release_tag"

log "Selected release=$release_tag commit=$RELEASE_COMMIT"
git -C "$REPO_ROOT" verify-commit "$RELEASE_COMMIT"
if git -C "$REPO_ROOT" verify-tag "$release_tag"; then
  log "Verified signed tag $release_tag"
elif [[ "$release_tag" == "$LEGACY_UNSIGNED_TAG" ]]; then
  log "WARNING: $release_tag predates signed release tags"
else
  die "tag signature verification failed for $release_tag"
fi

release_draft=$(gh release view "$release_tag" --repo "$REPOSITORY" --json isDraft --jq '.isDraft') || die "published GitHub Release $release_tag not found"
[[ "$release_draft" == false ]] || die "GitHub Release $release_tag is still draft"

log 'Running complete release validation in isolated worktree'
(
  cd "$worktree"
  # Do not let the validation worktree rewrite the real repository's Git hooks.
  SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 pnpm install --frozen-lockfile
  pnpm run check
)
git -C "$worktree" diff --exit-code
git -C "$worktree" diff --cached --exit-code

source_dir="$worktree/dokuwiki-plugin/$PLUGIN"
[[ -d "$source_dir" && ! -L "$source_dir" ]] || die 'plugin source missing/symlinked'
for f in plugin.info.txt action.php; do
  [[ -f "$source_dir/$f" && ! -L "$source_dir/$f" ]] || die "missing plugin file: $f"
done
for d in syntax inc; do
  [[ -d "$source_dir/$d" && ! -L "$source_dir/$d" ]] || die "missing plugin directory: $d"
done
[[ -d "$source_dir/dist" && -n $(find "$source_dir/dist" -type f -print -quit) ]] || die 'dist/ missing or empty'
grep -Eq '^base[[:space:]]+metcomponents[[:space:]]*$' "$source_dir/plugin.info.txt" || die 'plugin.info.txt base mismatch'
[[ -z $(find "$source_dir" ! -type d ! -type f -print -quit) ]] || die 'plugin source contains symlink/device/socket/FIFO'

# Fail closed if future releases add an unreviewed top-level plugin entry.
unexpected=$(
  find "$source_dir" -mindepth 1 -maxdepth 1 -printf '%f\n' |
    grep -Ev '^(action\.php|plugin\.info\.txt|syntax|inc|test-syntax\.php|test-docs-fixtures\.php|dist|\.htaccess)$' || true
)
[[ -z "$unexpected" ]] || { printf '%s\n' "$unexpected" >&2; die 'unexpected top-level plugin entry; review deployment policy'; }

runtime_base=${XDG_RUNTIME_DIR:-/tmp}
[[ "$runtime_base" == /* && -d "$runtime_base" ]] || runtime_base=/tmp
runtime_dir=$(mktemp -d "$runtime_base/metcomponents-deploy-XXXXXXXX")
chmod 700 -- "$runtime_dir"
payload="$runtime_dir/payload"
mkdir -- "$payload"

rsync -rltp --exclude='/test-syntax.php' --exclude='/test-docs-fixtures.php' -- "$source_dir/" "$payload/"
[[ ! -e "$payload/test-syntax.php" && ! -e "$payload/test-docs-fixtures.php" ]] || die 'a test script entered payload'
find "$payload" -type d -exec chmod 755 {} +
find "$payload" -type f -exec chmod 644 {} +
[[ -z $(find "$payload" ! -type d ! -type f -print -quit) ]] || die 'payload contains unsupported filesystem entry'

(
  cd "$payload"
  find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum
) > "$RUN_DIR/payload.sha256"
chmod 600 -- "$RUN_DIR/payload.sha256"
log "Payload files=$(find "$payload" -type f | awk 'END{print NR+0}') size_kib=$(du -sk "$payload" | awk '{print $1}')"

# -----------------------------------------------------------------------------
# Hardened SSH transport.
# -----------------------------------------------------------------------------

known_hosts_file=${HOME:?}/.ssh/known_hosts
[[ -f "$known_hosts_file" && ! -L "$known_hosts_file" ]] || die "trusted known_hosts missing: $known_hosts_file"
socket="$runtime_dir/socket"
(( ${#socket} < 100 )) || die 'SSH control socket path too long'

SSH_BASE=(
  -F /dev/null
  -o "UserKnownHostsFile=$known_hosts_file"
  -o GlobalKnownHostsFile=/dev/null
  -o StrictHostKeyChecking=yes
  -o UpdateHostKeys=no
  -o ConnectTimeout=15
  -o ConnectionAttempts=1
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=3
  -o ForwardAgent=no
  -o ForwardX11=no
  -o ClearAllForwardings=yes
  -o RequestTTY=no
  -o ControlPersist=no
  -o NumberOfPasswordPrompts=1
)

log "Opening one SSH connection to $SSH_HOST"
ssh "${SSH_BASE[@]}" -M -S "$socket" -fNT \
  -o PreferredAuthentications=password \
  -o PubkeyAuthentication=no \
  -o KbdInteractiveAuthentication=no \
  -o PasswordAuthentication=yes \
  "$ENDPOINT"
master_started=true

SSH_REUSE=(
  "${SSH_BASE[@]}" -S "$socket" -o ControlMaster=no -o BatchMode=yes
  -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no -o PubkeyAuthentication=no
)

transport="$runtime_dir/transport.sh"
{
  printf '#!/usr/bin/env bash\nexec '
  printf '%q ' "$(command -v ssh)" "${SSH_REUSE[@]}"
  printf '"$@"\n'
} > "$transport"
chmod 700 -- "$transport"

# -----------------------------------------------------------------------------
# Remote read-only identity checks and plan. --plan exits before any mutation.
# -----------------------------------------------------------------------------

log 'Checking remote site/plugin identity and required tools (read-only)'
remote_home=$(ssh_remote sh -s -- "$SITE" "$DEST" <<'REMOTE'
set -eu
site=$1; dest=$2
for tool in chmod date find grep id mkdir mktemp mv rm rmdir rsync sha256sum stat; do
  command -v "$tool" >/dev/null || { echo "missing remote tool: $tool" >&2; exit 1; }
done

test -n "${HOME:-}"; test -d "$HOME"; test ! -L "$HOME"; test -w "$HOME"
test -d "$site"; test ! -L "$site"
test -f "$site/doku.php"; test -f "$site/inc/init.php"; test -f "$site/conf/dokuwiki.php"
test -d "$site/lib/plugins"; test ! -L "$site/lib/plugins"; test -w "$site"; test -w "$site/lib/plugins"
test -d "$dest"; test ! -L "$dest"
test -f "$dest/plugin.info.txt"; test -f "$dest/action.php"; test -f "$dest/syntax.php" || test -d "$dest/syntax"
grep -Eq '^base[[:space:]]+metcomponents[[:space:]]*$' "$dest/plugin.info.txt"
test -z "$(find "$dest" ! -type d ! -type f -print -quit)"
stale=$(find "$site" -mindepth 1 -maxdepth 1 -type d -name '.metcomponents-deploy-*' -print -quit)
if [ -n "$stale" ]; then
  echo "WARNING: stale temporary deployment directory exists: $stale" >&2
fi
printf '%s\n' "$HOME"
REMOTE
) || die 'remote identity checks failed'

[[ "$remote_home" == /* ]] || die "remote HOME is not absolute: $remote_home"
case "$remote_home" in "$SITE"|"$SITE"/*|/httpd/htdocs|/httpd/htdocs/*) die 'remote HOME is inside web tree';; esac

remote_state="$remote_home/.local/state/$REMOTE_STATE_NAME"
backup_root="$remote_state/backups"
lock_path="$remote_state/lock"
log "Remote HOME=$remote_home (device=$(ssh_remote stat -c %d "$remote_home"))"
log "Production filesystem device=$(ssh_remote stat -c %d "$SITE/lib/plugins")"
log "Persistent backups/lock will live outside docroot at $remote_state"

# Pages opened before the switch keep lazy-loading component chunks by
# their old content-hashed names (the loader they run lists them), so the
# live release's chunks are carried into this payload rather than deleted
# with it: hashed names never name different content, so --ignore-existing
# only ever adds files, and the checksum plan/verification below covers
# them like every other payload file. Carried chunks are dropped once their
# build is older than CHUNK_RETENTION_DAYS (rsync -t keeps that time; this
# release's own chunks are newly built).
if ssh_remote test -d "$DEST/dist/chunks"; then
  log 'Carrying the live release chunks into the payload'
  rsync -rt --ignore-existing --timeout=120 "--rsh=$transport" -- \
    "$ENDPOINT:$DEST/dist/chunks/" "$payload/dist/chunks/" 2>&1 | timestamp_output
  find "$payload/dist/chunks" -type f -mtime +"$CHUNK_RETENTION_DAYS" -delete
  find "$payload/dist/chunks" -type f -exec chmod 644 {} +
  [[ -z $(find "$payload" ! -type d ! -type f -print -quit) ]] || die 'carried chunks contain unsupported filesystem entry'
  (
    cd "$payload"
    find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum
  ) > "$RUN_DIR/payload.sha256"
  log "Payload with carried chunks: files=$(find "$payload" -type f | awk 'END{print NR+0}')"
fi

PLAN_OPTS=(
  -rcpn --delete --timeout=120 --itemize-changes '--out-format=%i %n%L'
  --human-readable "--rsh=$transport"
)

plan_raw="$RUN_DIR/plan.raw"
plan_norm="$RUN_DIR/plan.normalized"
run_plan "$DEST" "$plan_raw" "Planning READ-ONLY $release_tag -> production"
normalize_plan "$plan_raw" "$plan_norm"
changes=$(awk 'END{print NR+0}' "$plan_norm")
remote_only=$(awk '$1=="*deleting"{n++} END{print n+0}' "$plan_norm")
log "PLAN changes=$changes remote_only_paths=$remote_only"

if (( changes == 0 )); then
  log "Production already matches $release_tag payload"
  exit 0
fi
if [[ "$mode" == plan ]]; then
  log 'PLAN complete; no remote files or deployment state were modified'
  exit 0
fi

printf '\nProduction deployment\n'
printf '  release:           %s\n' "$release_tag"
printf '  commit:            %s\n' "$RELEASE_COMMIT"
printf '  target:            %s:%s\n' "$ENDPOINT" "$DEST"
printf '  persistent state:  %s\n' "$remote_state"
printf '  changes:           %s\n' "$changes"
printf '  remote-only paths: %s\n' "$remote_only"
printf '  audit:             %s\n\n' "$RUN_DIR"
expected="DEPLOY $release_tag TO SPP2115"
printf 'Type exactly "%s" to continue: ' "$expected" >/dev/tty
IFS= read -r confirmation </dev/tty || die 'confirmation not received'
[[ "$confirmation" == "$expected" ]] || die 'confirmation mismatch; production unchanged'

# -----------------------------------------------------------------------------
# First mutation: private persistent HOME state and deployment lock.
# -----------------------------------------------------------------------------

log 'Creating/validating remote private state and acquiring lock'
ssh_remote sh -s -- "$remote_home" "$remote_state" "$backup_root" "$lock_path" \
  "$RUN_ID" "$release_tag" "$RELEASE_COMMIT" <<'REMOTE'
set -eu
umask 077
home=$1; state=$2; backups=$3; lock=$4; token=$5; tag=$6; commit=$7; uid=$(id -u)
case "$state" in "$home"/.local/state/metcomponents-deploy-spp2115) ;; *) exit 1;; esac
case "$backups" in "$state"/backups) ;; *) exit 1;; esac
case "$lock" in "$state"/lock) ;; *) exit 1;; esac

ensure_parent() {
  p=$1
  if [ -e "$p" ]; then
    test -d "$p"; test ! -L "$p"; test "$(stat -c %u "$p")" = "$uid"; test -w "$p"
  else
    mkdir -- "$p"; chmod 700 -- "$p"
  fi
}
ensure_private() {
  p=$1
  if [ -e "$p" ]; then test -d "$p"; test ! -L "$p"; test "$(stat -c %u "$p")" = "$uid"; else mkdir -- "$p"; fi
  chmod 700 -- "$p"; test -w "$p"
}
ensure_parent "$home/.local"
ensure_parent "$home/.local/state"
ensure_private "$state"
ensure_private "$backups"

if ! mkdir -- "$lock" 2>/dev/null; then
  echo "deployment lock exists: $lock" >&2
  [ ! -f "$lock/metadata" ] || cat "$lock/metadata" >&2
  echo 'refusing to guess whether it is stale' >&2
  exit 1
fi
chmod 700 -- "$lock"
{
  printf 'token=%s\n' "$token"
  printf 'tag=%s\n' "$tag"
  printf 'commit=%s\n' "$commit"
  printf 'started=%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  printf 'state=locked\n'
} > "$lock/metadata"
chmod 600 -- "$lock/metadata"
REMOTE
remote_locked=true

# Random, private, same-filesystem staging/rollback area. It is temporary only.
log 'Creating temporary same-filesystem staging/rollback area'
temp_root=$(ssh_remote sh -s -- "$SITE" "$lock_path" "$RUN_ID" <<'REMOTE'
set -eu
umask 077
site=$1; lock=$2; token=$3; uid=$(id -u); plugins="$site/lib/plugins"; dev=$(stat -c %d "$plugins")
test -d "$lock"; test -f "$lock/metadata"; grep -Fx "token=$token" "$lock/metadata" >/dev/null
stale=$(find "$site" -mindepth 1 -maxdepth 1 -type d -name '.metcomponents-deploy-*' -print -quit)
[ -z "$stale" ] || { echo "stale temporary deployment directory exists: $stale" >&2; exit 1; }
tmp=$(mktemp -d "$site/.metcomponents-deploy-XXXXXXXX")
chmod 700 -- "$tmp"
test ! -L "$tmp"; test "$(stat -c %u "$tmp")" = "$uid"; test "$(stat -c %d "$tmp")" = "$dev"
printf 'temporary=%s\nstate=staging\n' "$tmp" >> "$lock/metadata"
printf '%s\n' "$tmp"
REMOTE
) || die 'could not create temporary deployment area'
case "$temp_root" in "$SITE"/.metcomponents-deploy-*) ;; *) die "unsafe temporary path: $temp_root";; esac
stage="$temp_root/stage"
rollback_path="$temp_root/rollback"
log "Temporary area=$temp_root"

ssh_remote sh -s -- "$temp_root" "$stage" <<'REMOTE'
set -eu
tmp=$1; stage=$2
case "$stage" in "$tmp"/stage) ;; *) exit 1;; esac
test ! -e "$stage"; mkdir -- "$stage"; chmod 700 -- "$stage"
REMOTE

UPLOAD_OPTS=(
  -rltp --no-owner --no-group '--chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r'
  --timeout=120 --itemize-changes '--out-format=%i %n%L' --human-readable
  "--rsh=$transport"
)
log 'Uploading payload into staging'
rsync "${UPLOAD_OPTS[@]}" -- "$payload/" "$ENDPOINT:$stage/" 2>&1 | timestamp_output

stage_raw="$RUN_DIR/stage-verify.raw"
stage_norm="$RUN_DIR/stage-verify.normalized"
run_plan "$stage" "$stage_raw" 'Checksum-verifying staged payload'
normalize_plan "$stage_raw" "$stage_norm"
[[ $(awk 'END{print NR+0}' "$stage_norm") -eq 0 ]] || die 'staging verification failed'

log 'Checking staged structure and PHP syntax'
ssh_remote sh -s -- "$stage" <<'REMOTE' 2>&1 | timestamp_output
set -eu
stage=$1
test -d "$stage"; test ! -L "$stage"
test -f "$stage/plugin.info.txt"; test -f "$stage/action.php"; test -d "$stage/syntax"; test -d "$stage/inc"
test ! -e "$stage/test-syntax.php"; test ! -e "$stage/test-docs-fixtures.php"; test -d "$stage/dist"; test -n "$(find "$stage/dist" -type f -print -quit)"
grep -Eq '^base[[:space:]]+metcomponents[[:space:]]*$' "$stage/plugin.info.txt"
test -z "$(find "$stage" ! -type d ! -type f -print -quit)"
# The staging root itself stays private (0700) until now. Everything below it
# must already have the permissions that production will expose.
test -z "$(find "$stage" -mindepth 1 -type d ! -perm 0755 -print -quit)"
test -z "$(find "$stage" -type f ! -perm 0644 -print -quit)"
if command -v php >/dev/null 2>&1; then find "$stage" -type f -name '*.php' -exec php -l {} \;; else echo 'WARNING: remote php CLI unavailable' >&2; fi
chmod 755 -- "$stage"
REMOTE

# The live plugin must still match the exact plan the human reviewed.
prebackup_raw="$RUN_DIR/prebackup.raw"
prebackup_norm="$RUN_DIR/prebackup.normalized"
run_plan "$DEST" "$prebackup_raw" 'Revalidating reviewed production plan before backup'
normalize_plan "$prebackup_raw" "$prebackup_norm"
cmp -s "$plan_norm" "$prebackup_norm" || die 'production changed after plan review; refusing deployment'

# Persistent verified backup in HOME. Cross-filesystem copy is intentional.
log 'Creating and checksum-verifying persistent backup outside docroot'
backup=$(ssh_remote sh -s -- "$DEST" "$backup_root" "$lock_path" "$RUN_ID" "$release_tag" <<'REMOTE'
set -eu
umask 077
dest=$1; root=$2; lock=$3; token=$4; tag=$5; uid=$(id -u)
test -d "$lock"; test -f "$lock/metadata"; grep -Fx "token=$token" "$lock/metadata" >/dev/null
test -d "$root"; test ! -L "$root"; test "$(stat -c %u "$root")" = "$uid"
test -d "$dest"; test ! -L "$dest"; test -z "$(find "$dest" ! -type d ! -type f -print -quit)"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
backup=$(mktemp -d "$root/metcomponents-${stamp}-${tag}-XXXXXXXX")
chmod 700 -- "$backup"
ok=false
cleanup_partial() {
  s=$?; trap - EXIT HUP INT TERM
  if [ "$ok" != true ]; then case "$backup" in "$root"/metcomponents-*) rm -rf -- "$backup";; esac; fi
  exit "$s"
}
trap cleanup_partial EXIT HUP INT TERM
rsync -rltp --no-owner --no-group -- "$dest/" "$backup/"
diff=$(rsync -rcn --delete --itemize-changes --out-format='%i %n%L' -- "$dest/" "$backup/")
[ -z "$diff" ] || { printf '%s\n' "$diff" >&2; exit 1; }
printf 'backup=%s\nstate=backed-up\n' "$backup" >> "$lock/metadata"
ok=true; trap - EXIT HUP INT TERM
printf '%s\n' "$backup"
REMOTE
) || die 'persistent backup creation/verification failed'
case "$backup" in "$backup_root"/metcomponents-*) ;; *) die "unsafe backup path: $backup";; esac
backup_created=true
log "Verified persistent backup=$backup"

# Save backup checksums in the local audit record.
ssh_remote sh -s -- "$backup" <<'REMOTE' > "$RUN_DIR/backup.sha256"
set -eu
cd "$1"
find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum
REMOTE
chmod 600 -- "$RUN_DIR/backup.sha256"

# Backup creation took time; revalidate once more immediately before activation.
preactivate_raw="$RUN_DIR/preactivate.raw"
preactivate_norm="$RUN_DIR/preactivate.normalized"
run_plan "$DEST" "$preactivate_raw" 'Final production-plan revalidation immediately before activation'
normalize_plan "$preactivate_raw" "$preactivate_norm"
cmp -s "$plan_norm" "$preactivate_norm" || die 'production changed during staging/backup; refusing activation'

# Same-filesystem activation with an immediate remote restore trap.
log "Activating $release_tag"
activation_attempted=true
ssh_remote sh -s -- "$SITE" "$DEST" "$temp_root" "$stage" "$rollback_path" "$lock_path" "$RUN_ID" <<'REMOTE'
set -eu
site=$1; dest=$2; tmp=$3; stage=$4; rollback=$5; lock=$6; token=$7
plugins="$site/lib/plugins"; dev=$(stat -c %d "$plugins"); uid=$(id -u)
case "$tmp" in "$site"/.metcomponents-deploy-*) ;; *) exit 1;; esac
case "$stage" in "$tmp"/stage) ;; *) exit 1;; esac
case "$rollback" in "$tmp"/rollback) ;; *) exit 1;; esac
test -d "$lock"; test -f "$lock/metadata"; grep -Fx "token=$token" "$lock/metadata" >/dev/null
test -d "$tmp"; test ! -L "$tmp"; test "$(stat -c %u "$tmp")" = "$uid"; test "$(stat -c %d "$tmp")" = "$dev"
test -d "$dest"; test ! -L "$dest"; test -d "$stage"; test ! -L "$stage"; test ! -e "$rollback"
test "$(stat -c %d "$dest")" = "$dev"; test "$(stat -c %d "$stage")" = "$dev"
printf 'state=activating\n' >> "$lock/metadata"
old=false; new=false
restore_on_failure() {
  s=$?; trap - EXIT HUP INT TERM
  if [ "$s" -ne 0 ] && [ "$old" = true ]; then
    failed="$tmp/failed-activation"
    if [ "$new" = true ] && [ -d "$dest" ] && [ ! -e "$failed" ]; then mv -- "$dest" "$failed" || true; fi
    if [ ! -e "$dest" ] && [ -d "$rollback" ]; then mv -- "$rollback" "$dest" || { echo 'CRITICAL: immediate restore failed' >&2; exit 1; }; fi
  fi
  exit "$s"
}
trap restore_on_failure EXIT HUP INT TERM
mv -- "$dest" "$rollback"; old=true
mv -- "$stage" "$dest"; new=true
printf 'state=activated\n' >> "$lock/metadata"
trap - EXIT HUP INT TERM
REMOTE

post_raw="$RUN_DIR/postactivate.raw"
post_norm="$RUN_DIR/postactivate.normalized"
run_plan "$DEST" "$post_raw" 'Checksum-verifying actual live production plugin'
normalize_plan "$post_raw" "$post_norm"
remaining=$(awk 'END{print NR+0}' "$post_norm")
if (( remaining != 0 )); then
  log "Live verification found $remaining mismatch(es)"
  rollback_remote || die 'verification failed and rollback could not be verified'
  die 'verification failed; previous production was restored and verified'
fi
verified=true
log "VERIFIED production exactly matches $release_tag ($RELEASE_COMMIT)"

# Deployment is now committed. Cleanup/retention failures do not roll back a
# verified live plugin; they are logged loudly and fail closed for future runs.
remove_temp_root || log "WARNING: verified deployment is live but temp cleanup failed: $temp_root"
release_remote_lock || log "WARNING: verified deployment is live but lock cleanup failed: $lock_path"

log "Pruning persistent backups; keeping newest $KEEP_REMOTE_BACKUPS"
if ! ssh_remote sh -s -- "$backup_root" "$KEEP_REMOTE_BACKUPS" <<'REMOTE'; then
set -eu
root=$1; keep=$2; uid=$(id -u)
test -d "$root"; test ! -L "$root"; test "$(stat -c %u "$root")" = "$uid"
find "$root" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' |
  grep -E '^metcomponents-[0-9]{8}T[0-9]{6}Z-v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-[A-Za-z0-9]+$' |
  LC_ALL=C sort -r |
  awk -v keep="$keep" 'NR > keep' |
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    case "$name" in metcomponents-[0-9]*-v*) ;; *) exit 1;; esac
    p="$root/$name"; test -d "$p"; test ! -L "$p"; test "$(stat -c %u "$p")" = "$uid"
    rm -rf -- "$p"
  done
REMOTE
  log 'WARNING: backup pruning failed; verified production remains active'
fi

log 'DEPLOYMENT SUCCESSFUL'
log "release=$release_tag commit=$RELEASE_COMMIT"
log "live=$ENDPOINT:$DEST"
log "persistent_backup=$ENDPOINT:$backup"
log "audit=$RUN_DIR"
