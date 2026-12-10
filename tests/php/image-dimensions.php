<?php
/**
 * Parity test for inc/image/dimensions.php against the language-neutral
 * cases src/shared/imageDimensions.test.ts runs too. Pure PHP, no DokuWiki:
 *
 *   php tests/php/image-dimensions.php tests/fixtures/image-dimensions.json
 */

require_once __DIR__ . '/../../dokuwiki-plugin/metcomponents/inc/image/dimensions.php';

$path = $argv[1] ?? null;
$fixture = $path !== null && is_file($path) ? json_decode((string) file_get_contents($path), true) : null;
if (!is_array($fixture)) {
    fwrite(STDERR, "Usage: php tests/php/image-dimensions.php /path/to/image-dimensions.json\n");
    exit(1);
}

$failures = 0;
$expect = static function (string $label, $actual, $expected) use (&$failures): void {
    if ($actual === $expected) {
        echo "  PASS  $label\n";
        return;
    }
    $failures++;
    echo "  FAIL  $label\n        expected " . json_encode($expected) . ', got ' . json_encode($actual) . "\n";
};

echo "image dimensions (shared fixture)\n";
foreach ($fixture['parseLength'] as $case) {
    $expect('parseLength(' . json_encode($case['input']) . ')', metcomponents_image_dimensions::parseLength($case['input']), $case['expected']);
}
foreach ($fixture['intrinsic'] as $case) {
    $expect('intrinsic: ' . $case['name'], metcomponents_image_dimensions::intrinsic($case['attrs'], $case['measured']), $case['expected']);
}
foreach ($fixture['display'] as $case) {
    $expect('display: ' . $case['name'], metcomponents_image_dimensions::display($case['intrinsic'], $case['displayWidth']), $case['expected']);
}

echo $failures === 0 ? "\nAll passed\n" : "\n$failures failed\n";
exit($failures === 0 ? 0 : 1);
