#!/usr/bin/env bash
# Cache APT archives, not installed system files or stale package indexes.
# Only restore archives from the same runner image and Playwright version.
set -Eeuo pipefail
mode=${1:?expected prepare or install}
cache_dir=${2:?expected archive directory}
case "$mode" in prepare|install) ;; *) exit 2 ;; esac
mkdir -p "$cache_dir"

verify() { pnpm exec playwright install-deps --dry-run chromium; }

if verify; then
  echo 'All Playwright system dependencies are already present.'
  if [[ "$mode" == prepare ]]; then touch "$cache_dir/ready"; fi
  exit 0
fi

shopt -s nullglob
archives=("$cache_dir"/*.deb)
if (( ${#archives[@]} )); then
  echo 'Attempting dependency installation from cached APT archives (no downloads).'
  sudo mkdir -p "$cache_dir/partial"
  if sudo env DEBIAN_FRONTEND=noninteractive apt-get \
    -o "Dir::Cache::archives=$cache_dir/" \
    -y --no-install-recommends --no-download --no-remove install "${archives[@]}" && verify; then
    if [[ "$mode" == prepare ]]; then touch "$cache_dir/ready"; fi
    exit 0
  fi
  echo '::warning::Cached packages were insufficient; falling back to signed Ubuntu repositories.'
fi

# A fresh, private archive directory bypasses the normal APT archive cleanup.
# Never cache dpkg state, /usr/lib, /etc, or package indexes.
archive_dir=$(mktemp -d "${RUNNER_TEMP:-/tmp}/met-apt.XXXXXXXX")
chmod 755 "$archive_dir"
capture_dir="$archive_dir/captured"
mkdir -p "$capture_dir"
cat > "$archive_dir/capture.sh" <<'HOOK'
#!/bin/sh
set -eu
while IFS= read -r path; do
  case "$path" in /*.deb) cp -- "$path" "$1/" ;; esac
done
HOOK
chmod 755 "$archive_dir/capture.sh"
config=/etc/apt/apt.conf.d/99-met-playwright-ci
cleanup() {
  sudo rm -f "$config"
  sudo rm -rf "$archive_dir"
}
trap cleanup EXIT
sudo mkdir -p "$archive_dir/partial"
sudo tee "$config" >/dev/null <<APT
Dir::Cache::archives "$archive_dir/";
APT::Keep-Downloaded-Packages "true";
Binary::apt-get::APT::Keep-Downloaded-Packages "true";
DPkg::Pre-Install-Pkgs { "$archive_dir/capture.sh $capture_dir"; };
Acquire::Retries "5";
Acquire::http::Timeout "45";
Acquire::https::Timeout "45";
APT

pnpm exec playwright install-deps chromium
verify

if [[ "$mode" == prepare ]]; then
  # A producer cache miss must yield an archive bundle; an empty bundle would
  # silently force every shard to download the same packages again.
  downloaded=("$capture_dir"/*.deb)
  if (( ${#downloaded[@]} == 0 )); then downloaded=("$archive_dir"/*.deb); fi
  if (( ${#downloaded[@]} == 0 )); then
    echo '::error::APT installed missing dependencies but retained no package archives.'
    exit 1
  fi
  rm -f "$cache_dir"/*.deb
  sudo cp -- "${downloaded[@]}" "$cache_dir/"
  sudo chown "$(id -u):$(id -g)" "$cache_dir"/*.deb
  touch "$cache_dir/ready"
fi
