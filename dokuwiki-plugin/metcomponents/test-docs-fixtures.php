<?php
/**
 * Differential fixtures for the Storybook documentation's browser-side
 * DokuWiki compiler (src/components/docs/model/compile.ts).
 *
 * Renders every snippet in tests/fixtures/docs/inputs.json through the
 * REAL DokuWiki parser and renderer with this plugin installed, then
 * compares the result with the committed expected output for this
 * DokuWiki release (tests/fixtures/docs/expected/<release>.json). The
 * Vitest suite compares the browser compiler against the same committed
 * files, so the documentation's HTML tab is verified against PHP rather
 * than against itself.
 *
 *   php test-docs-fixtures.php /path/to/dokuwiki /path/to/tests/fixtures/docs <release-name>
 *
 * Check mode (default) never writes: it fails on any mismatch, any input
 * without an expected entry, and any stale expected entry. Set
 * MET_UPDATE_GOLDEN=1 to (re)write the expected file instead - a
 * deliberate, local-only action; CI never sets it.
 *
 * The HTML recorded is what a reader's browser receives: DokuWiki's
 * section-edit markers are removed with html_secedit($html, false),
 * exactly as the page template does for readers without edit rights.
 */

[$script, $dokuwikiPath, $fixturesDir, $release] = array_pad($argv, 4, null);
if (!$dokuwikiPath || !$fixturesDir || !$release) {
    fwrite(STDERR, "Usage: php test-docs-fixtures.php /path/to/dokuwiki /path/to/tests/fixtures/docs <release-name>\n");
    exit(2);
}
if (!preg_match('/^[a-z0-9-]+$/', $release)) {
    fwrite(STDERR, "release name must be lowercase letters, digits and dashes\n");
    exit(2);
}

// Deterministic URLs for anything DokuWiki renders relative to its base.
if (!defined('DOKU_BASE')) define('DOKU_BASE', '/');
define('DOKU_INC', rtrim($dokuwikiPath, '/') . '/');
chdir(DOKU_INC);
require_once(DOKU_INC . 'inc/init.php');
require_once(DOKU_PLUGIN . 'metcomponents/inc/component.php');

$manifest = metcomponents_component_manifest::load();
if (($manifest['components']['figure-grid']['attributes']['images']['security'] ?? null) !== 'structured') {
    fwrite(STDERR, "FAIL  the generated component manifest is not installed (built-in fallback loaded)\n");
    exit(1);
}

$inputsFile = rtrim($fixturesDir, '/') . '/inputs.json';
$expectedFile = rtrim($fixturesDir, '/') . '/expected/' . $release . '.json';
$inputs = json_decode((string) file_get_contents($inputsFile), true);
if (!is_array($inputs)) {
    fwrite(STDERR, "FAIL  cannot read $inputsFile\n");
    exit(1);
}

$actual = [];
foreach ($inputs as $input) {
    $info = [];
    $html = p_render('xhtml', p_get_instructions($input['markup']), $info);
    $html = html_secedit($html, false);
    $actual[$input['id']] = trim($html);
}
ksort($actual);

$encoded = json_encode($actual, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";

if (getenv('MET_UPDATE_GOLDEN') === '1') {
    if (!is_dir(dirname($expectedFile))) mkdir(dirname($expectedFile), 0777, true);
    file_put_contents($expectedFile, $encoded);
    echo "wrote " . count($actual) . " expected outputs to $expectedFile\n";
    exit(0);
}

$expected = is_file($expectedFile) ? json_decode((string) file_get_contents($expectedFile), true) : null;
if (!is_array($expected)) {
    echo "FAIL  no committed expected outputs at $expectedFile (generate locally with MET_UPDATE_GOLDEN=1)\n";
    exit(1);
}

$failures = 0;
foreach ($actual as $id => $html) {
    if (!array_key_exists($id, $expected)) {
        $failures++;
        echo "FAIL  $id: no committed expected output\n";
    } elseif ($expected[$id] !== $html) {
        $failures++;
        echo "FAIL  $id: rendered HTML differs from the committed fixture\n";
        echo "      expected: " . $expected[$id] . "\n";
        echo "      actual:   " . $html . "\n";
    }
}
foreach (array_keys($expected) as $id) {
    if (!array_key_exists($id, $actual)) {
        $failures++;
        echo "FAIL  $id: stale expected output (no such input)\n";
    }
}

if ($failures > 0) {
    echo "\n$failures docs fixture failure(s) for $release\n";
    exit(1);
}
echo "ALL " . count($actual) . " DOCS FIXTURES MATCH ($release)\n";
