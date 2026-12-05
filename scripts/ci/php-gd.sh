#!/usr/bin/env bash
# Provides GD with JPEG, PNG and WebP inside the official PHP image (as root).
#
# Building it (apt-get + docker-php-ext-install) costs ~20s per run, so the
# result is kept as a small overlay in $1: the extension, its ini file and
# the shared libraries its new packages installed. The CI step caches that
# directory keyed on the image digest and this script's hash, so a restored
# overlay always matches the image it was built in. A restored overlay that
# does not yield a WebP-capable GD is discarded and rebuilt - the image suite
# would otherwise silently SKIP its encoder checks.
set -Eeuo pipefail
cache=${1:?expected a cache directory}
mkdir -p "$cache"
overlay="$cache/gd-overlay.tar"

has_gd() {
  php -r 'exit(function_exists("imagewebp") && (imagetypes() & IMG_WEBP) && (imagetypes() & IMG_JPG) && (imagetypes() & IMG_PNG) ? 0 : 1);'
}

if [[ -s "$overlay" ]]; then
  tar -xpf "$overlay" -C /
  ldconfig
  if has_gd; then
    echo "GD restored from the cached overlay."
    exit 0
  fi
  echo "::warning::The cached GD overlay did not load; rebuilding it."
  rm -f "$overlay"
fi

before=$(mktemp)
dpkg-query -W -f '${Package}\n' | sort > "$before"
apt-get update -qq
apt-get install -y -qq --no-install-recommends libjpeg-dev libpng-dev libwebp-dev > /dev/null
docker-php-ext-configure gd --with-jpeg --with-webp > /dev/null
docker-php-ext-install -j"$(nproc)" gd > /dev/null
has_gd

# The new packages' shared libraries (headers and docs are build-time only),
# plus the extension and its ini file.
list=$(mktemp)
comm -13 "$before" <(dpkg-query -W -f '${Package}\n' | sort) |
  xargs -r dpkg -L 2>/dev/null |
  grep -E '\.so(\.[0-9]+)*$' |
  while IFS= read -r f; do [[ -e "$f" ]] && echo "${f#/}"; done > "$list"
ext_dir=$(php -r 'echo ini_get("extension_dir");')
echo "${ext_dir#/}/gd.so" >> "$list"
find /usr/local/etc/php/conf.d -name '*gd*.ini' | sed 's|^/||' >> "$list"
tar -cpf "$overlay" -C / --files-from="$list"
echo "Built GD and saved an overlay of $(wc -l < "$list") files."
