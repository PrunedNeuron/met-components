<?php
/**
 * Standalone regression test for syntax.php's <wc ...> tag-matching
 * regex - NOT a DokuWiki-framework PHPUnit test (this project has no
 * other PHP test infrastructure, so this avoids introducing one just for
 * a single regex). Run directly against a local DokuWiki checkout:
 *
 *   cp syntax.php action.php plugin.info.txt \
 *     /path/to/dokuwiki/lib/plugins/wikicomponents/
 *   php -d DOKUWIKI_INC=/path/to/dokuwiki test-syntax.php /path/to/dokuwiki
 *
 * Background: the ORIGINAL regex, `<wc [^>]*>`, matched up to the FIRST
 * literal '>' anywhere in the text - with no concept of quoting, a '>'
 * character INSIDE a quoted attribute value (e.g. caption="...<br>...",
 * or any other embedded HTML tag) was indistinguishable from the tag's
 * own closing '>'. This silently truncated the whole tag right after
 * that embedded '>', dropping every attribute after it - including the
 * real closing '>' - and left the remainder as garbage DokuWiki tried to
 * render as ordinary wiki text (often landing in its own preformatted/
 * code-block syntax due to leftover leading whitespace). This broke
 * EVERY caption containing embedded HTML (<br>, <strong>, <a href>,
 * etc.), not just <br> specifically - confirmed by running the real
 * DokuWiki parsing pipeline, not assumed from reading the regex.
 *
 * The fix (`<wc\s+(?:[^'">]|"[^"]*"|'[^']*')*>`) is quote-aware: it
 * matches ordinary tag content OR a complete '...'/"..."-quoted span as
 * one unit, so a '>' inside a quoted value never terminates the match
 * early.
 */

$dokuwikiPath = $argv[1] ?? null;
if (!$dokuwikiPath || !is_dir($dokuwikiPath)) {
    fwrite(STDERR, "Usage: php test-syntax.php /path/to/dokuwiki\n");
    fwrite(STDERR, "(the wikicomponents plugin must already be installed there)\n");
    exit(1);
}

define('DOKU_INC', rtrim($dokuwikiPath, '/') . '/');
chdir(DOKU_INC);
require_once(DOKU_INC . 'inc/init.php');

$failures = 0;

function assertRenders(string $label, string $wikitext, string $mustContain, array $mustNotContain = []): void
{
    global $failures;
    $instructions = p_get_instructions($wikitext);
    $info = [];
    $html = p_render('xhtml', $instructions, $info);

    $ok = str_contains($html, $mustContain);
    foreach ($mustNotContain as $forbidden) {
        if (str_contains($html, $forbidden)) {
            $ok = false;
        }
    }

    if ($ok) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n";
        echo "        expected to contain: $mustContain\n";
        echo "        got: $html\n";
    }
}

echo "syntax.php <wc ...> tag matching\n";

assertRenders(
    'a <br> inside a caption does not truncate the tag',
    '<wc figure src="a.png" caption="Line one.<br>Line two.">',
    '<wiki-figure src="a.png" caption="Line one.<br>Line two."></wiki-figure>',
    ['<pre'],
);

assertRenders(
    'multiple embedded tags (strong, a href) do not truncate the tag',
    '<wc figure src="a.png" caption="Bold: <strong>x</strong>, break:<br>next.">',
    'caption="Bold: <strong>x</strong>, break:<br>next."',
    ['<pre'],
);

assertRenders(
    "single-quoted attribute value survives, including a nested double-quoted href",
    "<wc figure src='a.png' caption='See <a href=\"https://example.com\">link</a> here.'>",
    "caption='See <a href=\"https://example.com\">link</a> here.'",
    ['<pre'],
);

assertRenders(
    'a multi-line caption with blank lines between paragraphs is captured whole',
    "<wc figure src=\"a.png\" caption=\"\n    Para one.<br>\n\n\n    Para two.\n\" caption-align=\"left\">",
    'caption-align="left"',
    ['<pre'],
);

assertRenders(
    'a tag with no attributes at all still matches',
    '<wc figure>',
    '<wiki-figure ></wiki-figure>',
);

echo $failures === 0 ? "\nALL CHECKS PASSED\n" : "\n$failures CHECK(S) FAILED\n";
exit($failures === 0 ? 0 : 1);
