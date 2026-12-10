#!/usr/bin/env bash
# The real-PHP regression suite, run by CI's verify job inside the pinned
# production PHP image (docker run ... php:<version>-cli, the workspace
# mounted at the working directory). The same PHP and DokuWiki release as
# production; see docs/COMPATIBILITY.md.
#
# Needs: dokuwiki-plugin/metcomponents/dist/component-manifest.json (built by
# the job before this runs), DOKUWIKI_ARCHIVE (the verified upstream
# tarball), DOKUWIKI_DIR (an empty directory, kept for the job's Node-side
# typography check), GD_CACHE (a directory for the cached GD extension) and
# DOCS_FIXTURES_RELEASE.
set -Eeuo pipefail

group() { echo "::group::$*"; }
endgroup() { echo "::endgroup::"; }

group "PHP $(php -r 'echo PHP_VERSION;') syntax check"
find dokuwiki-plugin/metcomponents -type f -name '*.php' -print0 |
  xargs -0 -r -n1 -P "$(nproc)" php -l -d display_errors=stderr -d log_errors=0 > /dev/null
endgroup

group "Image dimensions (PHP/TypeScript parity fixture)"
php tests/php/image-dimensions.php tests/fixtures/image-dimensions.json
endgroup

group "Install the plugin into DokuWiki"
tar -xzf "$DOKUWIKI_ARCHIVE" --strip-components=1 -C "$DOKUWIKI_DIR"
plugin="$DOKUWIKI_DIR/lib/plugins/metcomponents"
cp -a dokuwiki-plugin/metcomponents "$plugin"
test ! -e "$plugin/syntax.php"
for component in leaf inline container rich flow cell mathdelim; do
  test -f "$plugin/syntax/$component.php"
done
cmp -s dokuwiki-plugin/metcomponents/dist/component-manifest.json \
  "$plugin/dist/component-manifest.json"
endgroup

group "Parsing and rendering regression suite"
MET_GOLDEN_DIR="$PWD/tests/browser/fixtures" php "$plugin/test-syntax.php" "$DOKUWIKI_DIR"
endgroup

group "Search and sharing data (JSON-LD, Open Graph, Twitter, Scholar)"
php "$plugin/test-seo.php" "$DOKUWIKI_DIR"
endgroup

group "GD (JPEG, PNG, WebP) for the image suite"
bash scripts/ci/php-gd.sh "$GD_CACHE"
endgroup

group "Responsive image regression suite"
php "$plugin/test-images.php" "$DOKUWIKI_DIR"
endgroup

group "Docs fixtures against the real renderer"
php "$plugin/test-docs-fixtures.php" "$DOKUWIKI_DIR" "$PWD/tests/fixtures/docs" "$DOCS_FIXTURES_RELEASE"
endgroup
