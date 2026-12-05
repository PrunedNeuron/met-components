#!/usr/bin/env bash
# Provides the system libraries and fonts Playwright's Chromium needs on a
# GitHub-hosted runner, in a couple of seconds instead of ~20.
#
# `playwright install-deps chromium` installs ~20 packages (fonts, mesa,
# ALSA) through APT on every job. Instead, the files those packages add are
# kept as one zstd overlay in $1, which the calling action caches keyed on
# the exact runner image version and Playwright version - an overlay is only
# ever unpacked onto the image it was captured from. A restored overlay must
# leave Chromium with every shared library it links; otherwise it is
# discarded and the official APT path runs (and captures a fresh overlay).
#
# Prints built=true to $GITHUB_OUTPUT when it captured a new overlay.
set -Eeuo pipefail
dir=${1:?expected an overlay directory}
overlay="$dir/overlay.tar.zst"
mkdir -p "$dir"

shell=$(find "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}" -type f -name chrome-headless-shell -perm -u+x | head -n1)
test -n "$shell"
linked() { ! ldd "$shell" | grep -q 'not found'; }

if [[ -s "$overlay" ]]; then
  if sudo tar --zstd -xpf "$overlay" -C / && sudo ldconfig && linked; then
    echo "Chromium's system dependencies restored from the cached overlay."
    exit 0
  fi
  echo "::warning::The cached browser overlay was unusable; installing through APT."
  rm -f "$overlay"
fi

before=$(mktemp)
dpkg-query -W -f '${Package}\n' | sort > "$before"
pnpm exec playwright install-deps chromium
linked

# Every file the new packages own (minus documentation), plus the caches
# their install triggers rebuilt.
list=$(mktemp)
comm -13 "$before" <(dpkg-query -W -f '${Package}\n' | sort) |
  xargs -r dpkg -L 2>/dev/null |
  grep -vE '^/usr/share/(doc|man|lintian|bug)/' |
  while IFS= read -r f; do
    if [[ -f "$f" || -L "$f" ]]; then echo "${f#/}"; fi
  done > "$list"
for cache in var/cache/fontconfig etc/ld.so.cache; do
  if [[ -e "/$cache" ]]; then echo "$cache" >> "$list"; fi
done
sudo tar --zstd -cpf "$overlay" -C / --files-from="$list"
sudo chown "$(id -u):$(id -g)" "$overlay"
echo "Captured $(wc -l < "$list") files ($(du -h "$overlay" | cut -f1)) for later jobs."
echo "built=true" >> "${GITHUB_OUTPUT:-/dev/null}"
