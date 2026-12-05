<?php
/**
 * Standalone regression test for the met-components DokuWiki syntax
 * plugin - its <met ...>/<wc ...> tag-matching regex, attribute-handling/
 * escaping logic (syntax/leaf.php, inc/component.php), and
 * nested-container parsing (syntax/container.php, syntax/inline.php) -
 * NOT a DokuWiki-framework PHPUnit test (this project has no other PHP
 * test infrastructure, so this avoids introducing one just for a few
 * files). Run directly against a local DokuWiki checkout (both a real,
 * current "Mort"-generation install AND the older "Jack Jackrum"
 * release still in the wild - see syntax/leaf.php's own header comment
 * on why there is no root syntax.php. The plugin's actual behavior
 * depends on real ModeRegistry/Lexer semantics this file exercises for
 * real, not mocks of them):
 *
 *   cp -a . /path/to/dokuwiki/lib/plugins/metcomponents
 *   php -d DOKUWIKI_INC=/path/to/dokuwiki test-syntax.php /path/to/dokuwiki
 *
 * (`dist/component-manifest.json` must exist first - run `pnpm run build`
 * or `pnpm run manifest:generate` in the repo root before copying. Getting
 * this manifest copy wrong - e.g. a flat `cp dist/component-manifest.json
 * .../metcomponents/` that drops it at `.../metcomponents/component-
 * manifest.json` instead of `.../metcomponents/dist/component-
 * manifest.json` - does NOT fail loudly: inc/component.php's own load()
 * silently falls back to its sparse builtInFallback() manifest instead
 * (by design - a real DokuWiki install with a broken/missing manifest
 * should degrade, not fatal-error), which is missing entries like
 * `figure-grid`'s `images` attribute entirely. Tests that don't touch
 * those missing entries still pass either way, silently exercising the
 * fallback instead of the real manifest - confirmed to have masked this
 * exact gap for the structured images[] URL-allowlist tests below until
 * caught by directly reflecting into securityCategoriesByAttribute()
 * during this fix's own development. Double-check with:
 *   php -r 'require "inc/component.php"; var_dump((new ReflectionMethod(
 *     "metcomponents_component_manifest","securityCategoriesByAttribute"
 *   ))->invoke(null, "figure-grid"));'
 * run from .../metcomponents/ - a non-empty array confirms the real
 * manifest loaded.)
 *
 * Covers three historically real bugs in the original single-class
 * syntax.php, not hypothetical ones:
 *
 * 1. Tag matching (quote-awareness). The ORIGINAL regex, `<wc [^>]*>`,
 * matched up to the FIRST literal '>' anywhere in the text - with no
 * concept of quoting, a '>' character INSIDE a quoted attribute value
 * (e.g. caption="...<br>...", or any other embedded HTML tag) was
 * indistinguishable from the tag's own closing '>'. This silently
 * truncated the whole tag right after that embedded '>', dropping every
 * attribute after it - including the real closing '>' - and left the
 * remainder as garbage DokuWiki tried to render as ordinary wiki text.
 * This broke EVERY caption containing embedded HTML, not just <br>
 * specifically - confirmed by running the real DokuWiki parsing
 * pipeline, not assumed from reading the regex. Fixed with a
 * quote-aware pattern that matches a complete '...'/"..."-quoted span as
 * a single unit.
 *
 * 2. Attribute security. The render() step used to splice the raw
 * attribute string from wiki markup directly into the output HTML with
 * NO escaping and no restriction at all - confirmed via direct code
 * reading. That meant a wiki editor could write onclick="..." (or any
 * other DOM event-handler attribute) and have it execute as real
 * JavaScript for every reader of the page, and a crafted attribute VALUE
 * containing a quote character could break out of its own attribute
 * boundary and inject a new one. Fixed by parsing into individual
 * attributes, dropping anything whose name starts with "on", and
 * escaping the value's quote character on reconstruction - while
 * deliberately NOT escaping < and > in values, since that would break
 * the legitimate embedded-HTML-in-captions feature bug #1 above exists
 * to support.
 *
 * 3. Multi-line caption values silently dropped - see the DOTALL-modifier
 * comment on parseAttrs() in syntax.php for the full root-cause writeup.
 *
 * BACKWARD COMPATIBILITY (the `met-` naming migration, docs/ARCHITECTURE.md
 * §8): the original authoring shorthand was `<wc ...>`; the canonical
 * one is now `<met ...>`. Both are accepted indefinitely and both now emit
 * the same `<met-figure>`-style output tag - covered explicitly below.
 */

$dokuwikiPath = $argv[1] ?? null;
if (!$dokuwikiPath || !is_dir($dokuwikiPath)) {
    fwrite(STDERR, "Usage: php test-syntax.php /path/to/dokuwiki\n");
    fwrite(STDERR, "(the metcomponents plugin must already be installed there)\n");
    exit(1);
}

define('DOKU_INC', rtrim($dokuwikiPath, '/') . '/');
chdir(DOKU_INC);
require_once(DOKU_INC . 'inc/init.php');
require_once(DOKU_PLUGIN . 'metcomponents/inc/component.php');

// str_contains() is PHP 8.0+; only this test file uses it (the plugin
// itself does not), so it is polyfilled here rather than in
// inc/component.php, which polyfills the str_starts_with()/str_ends_with()
// the plugin needs.
if (!function_exists('str_contains')) {
    function str_contains($haystack, $needle)
    {
        return $needle === '' || strpos((string) $haystack, (string) $needle) !== false;
    }
}

$failures = 0;

echo "generated component manifest\n";
$manifest = metcomponents_component_manifest::load();
$imagesMetadata = $manifest['components']['figure-grid']['attributes']['images'] ?? null;
if (is_array($imagesMetadata) && ($imagesMetadata['security'] ?? null) === 'structured') {
    echo "  PASS  the installed generated manifest is loaded instead of the built-in fallback\n";
} else {
    $failures++;
    echo "  FAIL  the installed generated manifest is loaded instead of the built-in fallback\n";
}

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

echo "syntax.php <met ...> / <wc ...> tag matching\n";

assertRenders(
    '<met text heading-level> renders one real heading with a section id',
    "<met text variant=\"display\" heading-level=\"2\">\nRiming in complex terrain\n</met>",
    '<met-text variant="display" heading-level="2">' . "\n" . '<h2 id="riming_in_complex_terrain">Riming in complex terrain</h2>' . "\n" . '</met-text>',
    ['<p>'],
);

assertRenders(
    '<met text variant="quote"> is a real blockquote; cite adds figcaption/cite',
    "<met text variant=\"pullquote\" cite=\"Report\">\nQuoted.\n</met>",
    '<figure class="met-text__quote"><blockquote>' . "\n<p>\nQuoted.\n</p>\n" . '</blockquote><figcaption><cite>Report</cite></figcaption></figure>',
);

assertRenders(
    '<met text variant="highlight"> wraps each paragraph in <mark>',
    "<met text variant=\"highlight\">\nNew data.\n</met>",
    "<p>\n<mark>New data.</mark>\n</p>",
);

assertRenders(
    '<met text heading-level> over a list keeps the authored content',
    "<met text heading-level=\"2\">\n  * a\n  * b\n</met>",
    '<ul>',
    ['<h2'],
);

assertRenders(
    'an unmapped variant keeps its paragraphs exactly as authored',
    "<met text variant=\"lead\">\nLead.\n</met>",
    '<met-text variant="lead">' . "\n<p>\nLead.\n</p>\n" . '</met-text>',
);

assertRenders(
    'the new <met ...> shorthand renders to <met-figure>',
    '<met figure src="a.png" caption="x">',
    '<met-figure src="a.png" caption="x"><img slot="met-fallback" src="a.png" alt="x" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['<pre'],
);

assertRenders(
    'the legacy <wc ...> shorthand still works, unmodified, and ALSO renders to the new <met-figure> tag - not the old <wiki-figure> one',
    '<wc figure src="a.png" caption="x">',
    '<met-figure src="a.png" caption="x"><img slot="met-fallback" src="a.png" alt="x" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['<pre', 'wiki-figure'],
);

// Every mustContain below expects <, >, and ' all escaped to their HTML
// entity forms (&lt;/&gt;/&#039;), alongside the quote-escaping already
// covered elsewhere - see render()'s own comment for why this is the
// CORRECT behavior, not a bug: htmlspecialchars() escapes all of these
// unconditionally (ENT_QUOTES only adds single-quote escaping on top of
// that; it never disables the </> escaping htmlspecialchars() always
// does), and a browser decodes entity references in an ATTRIBUTE VALUE
// during HTML parsing before any JavaScript ever reads it - so
// caption="&lt;br&gt;" and caption="<br>" produce the IDENTICAL string
// once element.caption/getAttribute('caption') reads it back. These
// tests assert on the actual rendered HTML *source text* (proving the
// tag-matching regex didn't truncate early on an embedded '>' and the
// caption content survived whole), not on what a browser hands back to
// JavaScript after parsing - a genuinely different, already-verified
// property (see render()'s own header comment).

assertRenders(
    'a <br> inside a caption does not truncate the tag',
    '<met figure src="a.png" caption="Line one.<br>Line two.">',
    '<met-figure src="a.png" caption="Line one.&lt;br&gt;Line two."><img slot="met-fallback" src="a.png" alt="Line one. Line two." fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>Line one. Line two.</p></met-figure>',
    ['<pre'],
);

assertRenders(
    'multiple embedded tags (strong, a href) do not truncate the tag',
    '<wc figure src="a.png" caption="Bold: <strong>x</strong>, break:<br>next.">',
    'caption="Bold: &lt;strong&gt;x&lt;/strong&gt;, break:&lt;br&gt;next."',
    ['<pre'],
);

assertRenders(
    "single-quoted attribute value survives, including a nested double-quoted href",
    "<wc figure src='a.png' caption='See <a href=\"https://example.com\">link</a> here.'>",
    // Output is always double-quoted regardless of the source's own quote
    // style (part of the security fix below - attributes are now
    // reconstructed one at a time rather than preserving the raw source
    // string verbatim, which is what makes the escaping guarantee below
    // hold for EVERY attribute, not just ones that happened to already
    // use double quotes). The nested double quotes from the embedded
    // href are therefore escaped to &quot; so they can't be mistaken for
    // the outer attribute's own closing quote.
    'caption="See &lt;a href=&quot;https://example.com&quot;&gt;link&lt;/a&gt; here."',
    ['<pre'],
);

assertRenders(
    // Deliberately asserts on the CAPTION CONTENT itself, not just a
    // later sibling attribute like caption-align surviving. An earlier
    // version of this test only checked for 'caption-align="left"',
    // which still passed even during a real regression where the
    // caption attribute's regex lacked the 's' (DOTALL) modifier and so
    // silently dropped the entire multi-line caption value - the
    // sibling attribute survived untouched because it was parsed by a
    // separate regex match, masking the caption's disappearance
    // completely. Confirmed this weaker assertion would NOT have caught
    // that bug; checking the actual caption text is what makes this a
    // real regression test for it.
    'a multi-line caption with blank lines between paragraphs is captured whole, not silently dropped',
    "<wc figure src=\"a.png\" caption=\"\n    Para one.<br>\n\n\n    Para two.\n\" caption-align=\"left\">",
    "caption=\"\n    Para one.&lt;br&gt;\n\n\n    Para two.\n\" caption-align=\"left\"",
    ['<pre'],
);

assertRenders(
    // The exact real-world shape that surfaced the DOTALL bug: a long,
    // multi-line, multi-paragraph caption containing embedded
    // SINGLE-quoted HTML attributes (<span style='...'>) inside the
    // OUTER double-quoted caption value. Without the 's' modifier, the
    // caption vanished entirely and the embedded style='...' leaked out
    // as if it were its own stray top-level attribute instead.
    'a multi-line caption with an embedded single-quoted style attribute is captured whole, and no stray "style" attribute leaks out',
    "<wc figure src=\"a.png\" title=\"Figure 1\" caption=\"\n    <br><span style='text-decoration:underline'>Panel (a)</span>: some text.\n    <br><br>\n    <span style='text-decoration:underline'>Panel (b)</span>: more text.\n\" caption-align=\"left\">",
    "&lt;span style=&#039;text-decoration:underline&#039;&gt;Panel (a)&lt;/span&gt;: some text.",
    ['<pre', 'style="text-decoration'],
);

assertRenders(
    'a tag with no attributes at all still matches',
    '<wc figure>',
    // No trailing space before the closing '>' when there are zero
    // attributes - attributes are now reconstructed one at a time (see
    // the security fix below), not spliced in as a raw string, so an
    // empty attribute list naturally produces no leading space either.
    '<met-figure></met-figure>',
);

assertRenders(
    'a bare (valueless) boolean attribute is treated as ="true" - real HTML boolean-attribute semantics for wiki authors',
    '<met figure src="a.png" zoom-pan>',
    '<met-figure src="a.png" zoom-pan="true"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['<pre'],
);

assertRenders(
    'a bare attribute coexists correctly with normal name="value" pairs in any position',
    '<met figure zoom-pan src="a.png" lightbox caption="x">',
    '<met-figure zoom-pan="true" src="a.png" lightbox="true" caption="x"><img slot="met-fallback" src="a.png" alt="x" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['<pre'],
);

assertRenders(
    'explicit ="true"/"false" still works exactly as before - the bare form is additive, not a replacement',
    '<met figure src="a.png" zoom-pan="false">',
    '<met-figure src="a.png" zoom-pan="false"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['<pre'],
);

echo "\nsyntax.php attribute security (raw passthrough fixed)\n";

assertRenders(
    'an onclick attribute is dropped entirely, not passed through',
    '<wc figure src="a.png" onclick="alert(1)">',
    '<met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['onclick', 'alert'],
);

assertRenders(
    'on* attributes are dropped case-insensitively (ONCLICK, onError, etc.)',
    '<wc figure src="a.png" ONCLICK="evil()" onError="evil()" onmouseover="evil()">',
    '<met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['evil', 'onclick', 'onerror', 'onmouseover'],
);

assertRenders(
    'a value containing a literal quote cannot smuggle in a new attribute',
    // Deliberately adversarial input: an attacker-controlled caption
    // value trying to close the attribute early and inject a fresh
    // onclick. The quote-aware parsing means this simply can't parse
    // into anything containing onclick as a recognized attribute name.
    '<wc figure src="a.png" caption="foo" onclick="evil()" x="y">',
    '',
    ['onclick', 'evil()'],
);

assertRenders(
    'a legitimate literal quote inside a value (via single-quoted source) is escaped, not stripped',
    "<wc figure caption='She said \"hello\" to me'>",
    'caption="She said &quot;hello&quot; to me"',
    ['<pre'],
);

echo "\nsyntax.php entity corruption fix (&copy no longer becomes ©)\n";

assertRenders(
    'a bare & followed by a legacy semicolon-optional entity name (copy, amp, reg, etc.) is no longer silently corrupted by the browser\'s own parser',
    '<wc figure src="a.png" caption="see &copy above, price is 5 &amp up">',
    'caption="see &amp;copy above, price is 5 &amp;amp up"',
    ['©', '&up'],
);

echo "\nsyntax.php URL protocol allowlist (src/full-src/href)\n";

assertRenders(
    'a javascript: scheme in src is dropped entirely, not merely escaped',
    '<wc figure src="javascript:alert(1)" caption="x">',
    '<met-figure caption="x"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['javascript', 'src='],
);

assertRenders(
    'a javascript: scheme in href is dropped entirely',
    '<wc figure src="a.png" href="javascript:alert(1)">',
    '<met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['javascript', 'href='],
);

assertRenders(
    'a data: URL is allowed for src (small inline images are legitimate) but not for href (a clickable data: link is a meaningfully different, higher-risk case)',
    '<wc figure src="data:image/png;base64,AAAA" href="data:text/html,evil">',
    'src="data:image/png;base64,AAAA"',
    ['href=', 'text/html'],
);

assertRenders(
    'ordinary https/relative/mailto URLs are completely unaffected',
    '<wc figure src="https://example.com/a.png" href="mailto:x@example.com">',
    'src="https://example.com/a.png" href="mailto:x@example.com"',
    ['<pre'],
);

echo "\nsyntax.php structured images[] URL allowlist (nested src/fullSrc/href/srcset)\n";

assertRenders(
    'a javascript: scheme nested inside a legacy images[] entry\'s src is dropped from that entry, not passed through raw',
    '<met figure-grid images=\'[{"src":"javascript:alert(1)","alt":"a"}]\'>',
    '<met-figure-grid',
    ['javascript:alert'],
);

assertRenders(
    'a javascript: scheme nested inside images[] href is dropped, but a sibling safe src field in the same entry survives',
    '<met figure-grid images=\'[{"src":"a.png","href":"javascript:alert(1)"}]\'>',
    'a.png',
    ['javascript:alert'],
);

assertRenders(
    'a javascript: scheme nested inside images[] srcset is dropped',
    '<met figure-grid images=\'[{"src":"a.png","srcset":"javascript:alert(1) 1x"}]\'>',
    'a.png',
    ['javascript:alert'],
);

assertRenders(
    'a data: URL nested inside images[] src is allowed (image-url policy), matching a top-level src attribute\'s own policy',
    '<met figure-grid images=\'[{"src":"data:image/png;base64,AAAA"}]\'>',
    'data:image/png;base64,AAAA',
    ['<pre'],
);

assertRenders(
    'ordinary https/relative URLs nested inside images[] entries are completely unaffected, across multiple entries',
    '<met figure-grid images=\'[{"src":"https://example.com/a.png"},{"src":"b.png","fullSrc":"https://example.com/b-full.png"}]\'>',
    'b-full.png',
    ['<pre'],
);

echo "\nsyntax.php Unicode content\n";

assertRenders(
    // Real meteorological notation (degree sign, micro sign, Greek theta/
    // sigma - the same symbols this project's own Storybook reference
    // formulas use, see src/components/Math.mdx), a multi-byte CJK
    // string, and an emoji together in one value - a real stress test for
    // the parseAttrs()/htmlspecialchars() pipeline, which does not use
    // PCRE's /u (UTF-8) modifier. Safe in practice because attribute
    // VALUES are captured as opaque byte spans up to a literal ASCII
    // quote character (UTF-8 continuation bytes never collide with an
    // ASCII quote byte), and htmlspecialchars() is called with the
    // 'UTF-8' encoding explicitly - but "safe in practice, by
    // construction" still gets a real regression test rather than staying
    // an unverified assumption.
    'multi-byte Unicode (meteorological symbols, CJK, emoji) survives the parse/escape pipeline unmangled',
    '<met figure src="a.png" caption="θ = 285.4 K, −12°C, 3 µm droplets, 台風 (typhoon) ☁">',
    'caption="θ = 285.4 K, −12°C, 3 µm droplets, 台風 (typhoon) ☁"',
    ['<pre'],
);

assertRenders(
    'Unicode content inside a value containing a literal quote is still correctly escaped, not corrupted',
    "<wc figure caption='Ö. Hässleholm said \"−5°C, 50% relative humidity\"'>",
    'caption="Ö. Hässleholm said &quot;−5°C, 50% relative humidity&quot;"',
    ['<pre'],
);

echo "\nsyntax.php srcset URL protocol allowlist\n";

assertRenders(
    'a legitimate multi-candidate srcset (width descriptors) passes through unmodified',
    '<met figure src="a-480.png" srcset="a-480.png 480w, a-900.png 900w" caption="x">',
    'srcset="a-480.png 480w, a-900.png 900w"',
    ['<pre'],
);

assertRenders(
    'a legitimate srcset using pixel-density (x) descriptors passes through unmodified',
    '<met figure src="a.png" srcset="a.png 1x, a-2x.png 2x" caption="x">',
    'srcset="a.png 1x, a-2x.png 2x"',
    ['<pre'],
);

assertRenders(
    'a javascript: scheme in ANY srcset candidate drops the WHOLE srcset attribute',
    '<met figure src="a.png" srcset="a.png 1x, javascript:alert(1) 2x" caption="x">',
    '<met-figure src="a.png" caption="x"><img slot="met-fallback" src="a.png" alt="x" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['javascript', 'srcset='],
);

assertRenders(
    // data: is deliberately NOT allowed in srcset (unlike a plain src) -
    // a naive comma-split (srcset candidates are comma-separated) cannot
    // distinguish a data: URL's own structurally-required internal comma
    // from a real candidate separator, so isSafeSrcset() disallows data:
    // outright rather than risk misjudging a split fragment - see
    // component.php's own isSafeSrcset() comment. data: remains fully
    // supported for a plain src, unaffected by this.
    'a data: URL in srcset drops the WHOLE srcset attribute (comma-splitting a data: URL is unsafe to attempt) but is still allowed for the plain src on the same tag',
    '<met figure src="data:image/png;base64,AAAA" srcset="data:image/png;base64,AAAA 1x" caption="x">',
    'src="data:image/png;base64,AAAA" caption="x"',
    ['srcset='],
);

assertRenders(
    // The exact scenario the comma-splitting fix targets: a data: URL as
    // one candidate among several. A naive explode(",") would tear the
    // data: candidate into unrelated fragments at its own internal comma
    // - this proves the whole attribute is safely dropped instead of
    // whatever a misparse might have otherwise done with the fragments.
    'a data: URL mixed with an ordinary URL as srcset candidates still drops the WHOLE attribute safely',
    '<met figure src="a.png" srcset="a.png 1x, data:image/png;base64,AAAA 2x" caption="x">',
    '<met-figure src="a.png" caption="x"><img slot="met-fallback" src="a.png" alt="x" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>x</p></met-figure>',
    ['srcset=', 'base64'],
);

echo "\nsyntax/container.php nested FigureGrid composition\n";

assertRenders(
    'a FigureGrid container opens a scope and nested Figures render inside it, in order',
    "<met figure-grid columns=\"3\">\n<met figure src=\"a.png\" title=\"A\">\n<met figure src=\"b.png\" title=\"B\">\n</met>",
    '<met-figure-grid columns="3"><met-figure src="a.png" title="A"><img slot="met-fallback" src="a.png" alt="A" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>A</strong></p></met-figure><met-figure src="b.png" title="B"><img slot="met-fallback" src="b.png" alt="B" loading="lazy" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>B</strong></p></met-figure></met-figure-grid>',
);

assertRenders(
    // The actual real-world discriminator case design.md §32 calls out
    // explicitly: `images` inside a QUOTED caption value must not be
    // mistaken for the top-level discriminator attribute that switches
    // FigureGrid into its legacy leaf/data form - this must still parse
    // as a real nested container, not a self-contained (and, given the
    // caption text alone, malformed) leaf.
    'the word "images" inside a quoted caption does not falsely trigger the legacy-leaf discriminator',
    "<met figure-grid caption=\"the word images appears here\" columns=\"2\">\n<met figure src=\"a.png\">\n</met>",
    '<met-figure-grid caption="the word images appears here" columns="2"><met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure></met-figure-grid>',
);

assertRenders(
    'a FigureGrid WITH a top-level images attribute is the legacy leaf/data form - complete at its own ">", never opens a container scope',
    '<met figure-grid images=\'[{"src":"a.png"}]\' columns="2">',
    '<met-figure-grid images="[{&quot;src&quot;:&quot;a.png&quot;}]" columns="2"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure-grid>',
    // If this had been mistaken for a container opener, the next
    // paragraph below would have been swallowed into it instead of
    // rendering as its own separate <p> - see the next assertion.
);

assertRenders(
    'text after a legacy-leaf FigureGrid renders as an ordinary, separate paragraph - confirms the line above did not open an unclosed container',
    "<met figure-grid images='[{\"src\":\"a.png\"}]'>\n\nOrdinary paragraph after.",
    '<p>',
);

assertRenders(
    // design.md §31's explicit self-nesting requirement, verified for
    // real rather than only by code inspection - a second, independent
    // FigureGrid container nested inside the first, itself containing a
    // Figure, with the innermost Figure and innermost FigureGrid both
    // correctly closed by their own respective </met> before the outer
    // FigureGrid's own closing </met> is reached.
    'a FigureGrid may nest inside another FigureGrid (self-nesting) - now legalized honestly through figure-grid.contract.ts\'s own allowedChildren (["figure", "figure-grid"]), not a universal PHP-side same-name bypass',
    "<met figure-grid columns=\"2\">\n<met figure-grid columns=\"1\">\n<met figure src=\"inner.png\">\n</met>\n<met figure src=\"outer.png\">\n</met>",
    '<met-figure-grid columns="2"><met-figure-grid columns="1"><met-figure src="inner.png"><img slot="met-fallback" src="inner.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure></met-figure-grid><met-figure src="outer.png"><img slot="met-fallback" src="outer.png" alt="" loading="lazy" decoding="async"></met-figure></met-figure-grid>',
);

echo "\nisChildAllowed() no longer universally legalizes same-name self-nesting for every components-kind component - only a component that genuinely declares itself in its own allowedChildren (FigureGrid, above) may self-nest\n";

assertRenders(
    'a Card directly inside another Card is REJECTED - Card\'s own allowedChildren is only ["card-section"], and self-nesting is no longer a free universal pass',
    "<met card title=\"outer\">\n<met card title=\"inner\">\n</met>\n</met>",
    '<met-card title="outer">',
    ['<met-card title="inner"'],
);

assertRenders(
    'a CardGrid directly inside another CardGrid is REJECTED - CardGrid\'s own allowedChildren is only ["card"]',
    "<met card-grid>\n<met card-grid>\n</met>\n</met>",
    '<met-card-grid>',
    ['<met-card-grid><met-card-grid>'],
);

assertRenders(
    'ordinary CardGrid -> Card nesting (single level, unaffected by the bypass removal) still renders correctly',
    "<met card-grid>\n<met card title=\"x\">\n</met>\n</met>",
    '<met-card-grid><met-card title="x">',
);

assertRenders(
    'ordinary Card -> CardSection nesting (single level, unaffected by the bypass removal) still renders correctly',
    "<met card title=\"x\">\n<met card-section>\nProse.\n</met>\n</met>",
    '<met-card title="x"><div slot="met-fallback" data-met-fallback-text><h3>x</h3></div><met-card-section>',
);

assertRenders(
    'an unclosed FigureGrid container does not crash the parser - it simply runs to the end of its content',
    "<met figure-grid columns=\"2\">\n<met figure src=\"a.png\">",
    '<met-figure-grid columns="2"><met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
);

assertRenders(
    // Math is deliberately NOT in figure-grid's own allowedChildren
    // (figure-grid.contract.ts) - proves the manifest-derived
    // nestableModes() (syntax/container.php, replacing a formerly
    // hardcoded mode list) genuinely excludes it, not merely that the
    // old hardcoded list happened to. A Figure sibling in the same
    // container still renders normally - only the unsupported nested
    // type is affected, not the whole container.
    'Math is not accepted as a FigureGrid child (not in allowedChildren) - it does not render as a nested component inside one',
    "<met figure-grid columns=\"2\">\n<met math tex=\"x^2\">\n<met figure src=\"a.png\">\n</met>",
    '<met-figure src="a.png">',
    ['<met-math'],
);

assertRenders(
    // Superseded by syntax/figure-caption.php's own new body-caption
    // mechanism (see the dedicated section below): a `<met figure ...>`
    // followed by `</met>` with nothing meaningful in between is no
    // longer a stray/meaningless closing tag that leaks into the page as
    // literal text - it is now the (trivial, empty-body) body-caption
    // form, and compiles to a plain, correctly self-closed
    // `<met-figure>` with no stray text at all. A genuinely UNRELATED
    // stray `</met>` (one with no `<met figure ...>`/`<met ...>` opener
    // immediately before it at all) still renders as literal text -
    // covered by "an unrelated stray closing </met> ..." below.
    'a `<met figure ...>` immediately followed by `</met>` compiles to a plain self-closed figure, not literal stray text',
    "<met figure src=\"a.png\">\n</met>",
    '<met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ['&lt;/met&gt;'],
);

assertRenders(
    'an unrelated stray closing </met>, with no <met .../<wc ...> opener immediately before it, still renders as literal text, not a crash',
    "Some text.\n</met>",
    '&lt;/met&gt;',
);

assertRenders(
    "protected/code content keeps a FigureGrid container's own <met ...>/</met> completely literal, never expanded",
    "<code>\n<met figure-grid columns=\"2\">\n<met figure src=\"a.png\">\n</met>\n</code>",
    '&lt;met figure-grid columns=&quot;2&quot;&gt;',
    ['<met-figure-grid', '<met-figure '],
);

echo "\nsyntax/figure-caption.php real DokuWiki/component content in figure captions\n";

assertRenders(
    'a figure with a real body-caption compiles the body into a real light-DOM child targeting the caption slot',
    "<met figure src=\"a.png\" title=\"Figure 1\">\nA caption with a citation.\n</met>",
    '<met-figure src="a.png" title="Figure 1"><img slot="met-fallback" src="a.png" alt="Figure 1" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>Figure 1</strong></p><span slot="caption">A caption with a citation.</span></met-figure>',
);

assertRenders(
    'a <met cite> inside a figure body-caption compiles to a real, live <met-cite> element - not text, not an attribute',
    "<met figure src=\"a.png\">\nSee <met cite ref=\"ref-1\" text=\"(Doe, 2020)\"> for details.\n</met>",
    '<span slot="caption">See <met-cite ref="ref-1" text="(Doe, 2020)"></met-cite> for details.</span>',
);

assertRenders(
    'a <met xref> inside a figure body-caption also compiles to a real, live <met-xref> element',
    "<met figure src=\"a.png\">\nCompare <met xref target=\"fig-2\" text=\"Fig. 2\">.\n</met>",
    '<met-xref target="fig-2" text="Fig. 2"></met-xref>',
);

assertRenders(
    'delimited math in a figure body-caption becomes <met-math>, as it does in other component content',
    '<met figure src="a.png">' . "\n" . 'Flux $\Phi$, display $$E=mc^2$$ and \(x\) in <strong>$a^2$</strong>.' . "\n</met>",
    '<span slot="caption">Flux <met-math tex="\\Phi"><span slot="met-fallback" data-met-fallback-text>\\Phi</span></met-math>, display <met-math tex="E=mc^2" display=""><span slot="met-fallback" data-met-fallback-text>E=mc^2</span></met-math> and <met-math tex="x"><span slot="met-fallback" data-met-fallback-text>x</span></met-math> in <strong><met-math tex="a^2"><span slot="met-fallback" data-met-fallback-text>a^2</span></met-math></strong>.</span>',
);

assertRenders(
    'prices, escaped dollars and <code> in a figure body-caption stay text',
    '<met figure src="a.png">' . "\n" . 'Costs $5 and $10, \$x\$ and <code>$y$</code>.' . "\n</met>",
    '<span slot="caption">Costs $5 and $10, \\$x\\$ and <code>$y$</code>.</span>',
);

assertRenders(
    'a figure body-caption allows a small fixed allowlist of inline formatting - bold, italic, links, line breaks',
    "<met figure src=\"a.png\">\nA <strong>bold</strong> word, a <a href=\"https://example.com\">link</a>,<br>and a line break.\n</met>",
    '<span slot="caption">A <strong>bold</strong> word, a <a href="https://example.com" rel="noopener noreferrer">link</a>,<br>and a line break.</span>',
);

assertRenders(
    // The rest of RichCaption.tsx's own ALLOWED_TAGS plain-text-formatting
    // subset (underline, small print), aligned rather than a narrower,
    // drifting copy - see compileInlineCaptionBody()'s own header comment.
    'a figure body-caption also allows underline and small print, matching RichCaption.tsx\'s own allowlist',
    "<met figure src=\"a.png\">\nAn <u>underlined</u> word and <small>small print</small>.\n</met>",
    '<span slot="caption">An <u>underlined</u> word and <small>small print</small>.</span>',
);

assertRenders(
    "a figure body-caption never emits an unsafe href - the link's own text still renders",
    "<met figure src=\"a.png\">\nA <a href=\"javascript:alert(1)\">bad link</a>.\n</met>",
    'A bad link.',
    ['href="javascript', '<a href'],
);

assertRenders(
    'a figure body-caption entity-escapes any tag outside the small fixed allowlist - never live, unsanitized markup',
    "<met figure src=\"a.png\">\nSafe <script>alert(1)</script> text.\n</met>",
    '&lt;script&gt;alert(1)&lt;/script&gt;',
    ['<script>'],
);

assertRenders(
    // The exact backward-compatibility guarantee this whole mechanism
    // depends on: syntax/figure-caption.php's own getSort() (157) is
    // LOWER than syntax/leaf.php's (158), but its pattern only succeeds
    // when a real closing </met> actually follows - every already-
    // published self-closing figure (no </met> anywhere) is completely
    // unaffected, matched by syntax/leaf.php exactly as before.
    'a plain self-closing figure with no </met> anywhere renders exactly as before - zero behavior change',
    '<met figure src="a.png" caption="A plain caption">',
    '<met-figure src="a.png" caption="A plain caption"><img slot="met-fallback" src="a.png" alt="A plain caption" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>A plain caption</p></met-figure>',
    ['slot="caption"'],
);

assertRenders(
    // The regression this mechanism must never reintroduce (see
    // syntax/figure-caption.php's own header/getSort() comments): two
    // plain, self-closed sibling Figures nested inside one
    // <met-figure-grid>...</met> must keep rendering exactly as the
    // existing "a FigureGrid container opens a scope..." test above
    // already covers - the first Figure's own body-caption pattern must
    // never greedily swallow the second Figure and the FigureGrid's own
    // closing </met>.
    'a figure-grid with two plain nested figures is unaffected by the new body-caption mechanism (no regression)',
    "<met figure-grid columns=\"2\">\n<met figure src=\"a.png\" title=\"A\">\n<met figure src=\"b.png\" title=\"B\">\n</met>",
    '<met-figure-grid columns="2"><met-figure src="a.png" title="A"><img slot="met-fallback" src="a.png" alt="A" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>A</strong></p></met-figure><met-figure src="b.png" title="B"><img slot="met-fallback" src="b.png" alt="B" loading="lazy" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>B</strong></p></met-figure></met-figure-grid>',
);

assertRenders(
    'a figure-grid nested before a standalone body-caption figure is unaffected either - the body-caption mechanism never spans a </met> that belongs to something else, and the standalone figure after it still gets its own real body-caption',
    "<met figure-grid columns=\"1\">\n<met figure src=\"a.png\">\n</met>\n\nA figure with a body:\n\n<met figure src=\"b.png\">\nA real body-caption here.\n</met>",
    '<met-figure-grid columns="1"><met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure></met-figure-grid>',
);
assertRenders(
    'the standalone figure after that figure-grid still gets its own real body-caption, independently',
    "<met figure-grid columns=\"1\">\n<met figure src=\"a.png\">\n</met>\n\nA figure with a body:\n\n<met figure src=\"b.png\">\nA real body-caption here.\n</met>",
    '<met-figure src="b.png"><img slot="met-fallback" src="b.png" alt="" loading="lazy" decoding="async"><span slot="caption">A real body-caption here.</span></met-figure>',
);

echo "\nsyntax/container.php nested Carousel composition\n";

assertRenders(
    'a Carousel container opens a scope and nested carousel-slides render inside it, in order',
    "<met carousel label=\"Highlights\">\n<met carousel-slide src=\"a.png\" title=\"A\">\n</met>\n<met carousel-slide src=\"b.png\" title=\"B\">\n</met>\n</met>",
    '<met-carousel label="Highlights"><met-carousel-slide src="a.png" title="A">',
    ['<met-math'],
);

assertRenders(
    'a Carousel with no children still renders a valid, empty container - not a crash',
    "<met carousel>\n</met>",
    '<met-carousel></met-carousel>',
);

assertRenders(
    'a carousel-slide carries its full authoring API through untouched, using the compact caption attribute (no body content)',
    '<met carousel-slide src="a.png" alt="A" title="T" caption="C" href="https://example.com" action-label="Read more" target="_self"></met>',
    '<met-carousel-slide src="a.png" alt="A" title="T" caption="C" href="https://example.com" action-label="Read more" target="_self">',
);

assertRenders(
    "a carousel-slide's unsafe href is dropped, same as any other navigation-url attribute",
    '<met carousel-slide src="a.png" href="javascript:alert(1)"></met>',
    '<met-carousel-slide src="a.png">',
    ['href='],
);

assertRenders(
    // Math is not in carousel's own allowedChildren
    // (carousel.contract.ts) - proves the manifest-derived
    // nestableModes() genuinely excludes it here too, the same
    // guarantee the FigureGrid case above already covers. The single
    // </met> here now closes the carousel-slide (a "rich" content match
    // of its own since syntax/rich.php), not the carousel - the carousel
    // itself is left open, same "runs to EOF, no crash" behavior the
    // dedicated unclosed-container test below covers on purpose.
    'Math is not accepted as a Carousel child (not in allowedChildren) - it does not render as a nested component inside one',
    "<met carousel>\n<met math tex=\"x^2\">\n<met carousel-slide src=\"a.png\">\n</met>",
    '<met-carousel-slide src="a.png">',
    ['<met-math'],
);

assertRenders(
    // Unlike container.php's own genuine entry/exit container (which
    // renders its ENTRY tag immediately, then simply stays open to EOF
    // if never closed - see the FigureGrid equivalent above),
    // syntax/rich.php's own match is a single atomic
    // tag+body+</met> token (see that file's own header comment) - with
    // no </met> anywhere in the rest of the document, the pattern never
    // matches AT ALL, so no carousel-slide tag renders, opening or
    // closing. The carousel container itself still degrades exactly
    // like the FigureGrid case: it stays open, and this now-unmatched
    // text inside it is silently discarded by container.php's own
    // handle() (the same "insignificant/stray text has nowhere
    // meaningful to render" behavior it already applies to any other
    // unrecognized content in its scope) - no crash, no error, no
    // partial/broken tag ever reaches the page.
    'an unclosed Carousel with an unclosed slide does not crash - the incomplete slide match simply never renders, and the carousel itself stays open to the end of the document',
    "<met carousel>\n<met carousel-slide src=\"a.png\">",
    '<met-carousel>',
    ['<met-carousel-slide', '</met-carousel-slide>', '</met-carousel>'],
);

echo "\nsyntax/rich.php per-open-container allowedChildren enforcement - a rich component (CarouselSlide) is atomic (no ENTER/EXIT of its own), but still must not bypass isChildAllowed() the way leaf/container/flow already don't\n";

assertRenders(
    'a carousel-slide directly inside a Carousel (its own legal parent) still renders normally',
    "<met carousel label=\"x\">\n<met carousel-slide src=\"a.png\" title=\"A\">\nCaption\n</met>\n</met>",
    '<met-carousel-slide src="a.png" title="A"',
    ['<pre'],
);

assertRenders(
    'a carousel-slide directly inside a Card (Card only allows card-section) is rejected - the carousel-slide never renders at all',
    "<met card title=\"x\">\n<met carousel-slide src=\"a.png\">\nCaption\n</met>\n</met>",
    '<met-card title="x">',
    ['<met-carousel-slide'],
);

assertRenders(
    'a carousel-slide nested through an invalid intermediate wrapper (a <met tab> opened directly under Card) is validated against the nearest VALID ancestor (Card), not the doomed <met tab> - and is rejected there too',
    "<met card title=\"x\">\n<met tab id=\"bad\" label=\"Bad\">\n<met carousel-slide src=\"a.png\">\nCaption\n</met>\n</met>\n</met>",
    '<met-card title="x">',
    ['<met-tab', '<met-carousel-slide'],
);

echo "\nsyntax/rich.php rich caption body content\n";

assertRenders(
    // Empirically confirms the load-bearing assumption this whole
    // feature depends on: a captured DOKU_LEXER_SPECIAL match hands
    // handle() the raw, un-html-escaped wiki-source substring, AND -
    // the actual reason this file uses addSpecialPattern() at all,
    // rather than a genuine container - Block::process() only skips
    // DokuWiki's automatic paragraph-wrapping for a plugin call whose
    // OWN state is ENTER/EXIT/SPECIAL, never UNMATCHED (confirmed
    // directly: an earlier, container-based version of this file, using
    // separate entry/exit patterns and returning DOKU_LEXER_UNMATCHED
    // for the body text in between, produced a stray <p>...</p> around
    // it despite getPType() === 'stack' - see syntax/rich.php's own
    // header comment for the full trace through Block.php). This was the
    // first thing verified, against a real DokuWiki checkout, before any
    // browser/React code was written against these assumptions.
    //
    // render() then compiles that raw body into the SAME caption
    // attribute a compact caption="..." form already uses - escaped
    // through buildSafeAttrString(), same as any other attribute value -
    // rather than ever emitting it as live page HTML (see syntax/rich.php's
    // own header comment on why: a raw <script>/<img onerror=...> in the
    // body would otherwise be real, parseable markup the browser's own
    // HTML parser could act on before this element upgrades or
    // sanitizeRichText()/DOMPurify ever runs).
    'a carousel-slide body compiles into the escaped caption attribute - no wiki-escaping lost, no stray paragraph wrap, and no live <strong> tag reaching the page (proves the atomic addSpecialPattern() match avoids DokuWiki auto-paragraph-wrapping AND that the captured body is compiled into an attribute, never emitted as live HTML)',
    "<met carousel-slide src=\"a.png\" title=\"T\">\nrich <strong>text</strong> body\n</met>",
    '<met-carousel-slide src="a.png" title="T" caption="rich &lt;strong&gt;text&lt;/strong&gt; body"><img slot="met-fallback" src="a.png" alt="rich text body" fetchpriority="high" loading="eager" decoding="async"><div slot="met-fallback" data-met-fallback-text><h3>T</h3><p>rich text body</p></div></met-carousel-slide>',
    // DokuWiki's own paragraph wrap is always "<p>" + newline; the
    // fallback text's plain-text <p> is expected.
    ["<p>\n", '<strong>'],
);

assertRenders(
    // The actual security regression this whole mechanism exists for:
    // a body containing markup that would be genuinely dangerous if it
    // ever reached the page as live HTML (a real <img onerror=...> tag)
    // must compile into the escaped caption attribute value instead -
    // never as a real, browser-parseable <img> element.
    "a carousel-slide body containing a real <img onerror=...> tag compiles into the escaped caption attribute - never live markup the browser's own HTML parser could execute before this element upgrades or sanitizeRichText()/DOMPurify ever runs",
    "<met carousel-slide src=\"a.png\">\n<img src=\"x\" onerror=\"alert(1)\">\n</met>",
    'caption="&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;"',
    // The only real <img> is the slide's own fallback image (src="a.png").
    ['<img src="x"', 'onerror="alert', '<script'],
);

assertRenders(
    'a carousel-slide with no body content at all (attribute-only) still needs its own explicit </met> under the "rich" content grammar - the </met> is required even when it has nothing to capture',
    '<met carousel-slide src="a.png" title="T"></met>',
    '<met-carousel-slide src="a.png" title="T"><img slot="met-fallback" src="a.png" alt="T" fetchpriority="high" loading="eager" decoding="async"><div slot="met-fallback" data-met-fallback-text><h3>T</h3></div></met-carousel-slide>',
);

assertRenders(
    // Body content wins over an authored caption="..." attribute when
    // both are present - resolved server-side here, so only ONE ever
    // reaches the page, never both/concatenated.
    'a carousel-slide with both body content and a caption="..." attribute compiles to the body - the caption attribute is silently overridden, never concatenated',
    '<met carousel-slide src="a.png" caption="Attribute caption">Body caption</met>',
    'caption="Body caption"',
    ['Attribute caption'],
);

assertRenders(
    // Reproduces the task's own two-slide example end to end: two
    // carousel-slides, each with its own rich body caption, each closed
    // by its own </met>, with a final </met> closing the carousel -
    // proves a "components" container (carousel, syntax/container.php's
    // own genuine entry/exit stack) correctly nests multiple "rich"
    // matches (carousel-slide, syntax/rich.php's own single-shot,
    // non-greedy `.*?</met>` match) in sequence, each one only ever
    // consuming up through ITS OWN first </met> and leaving the rest of
    // the document - including the carousel's own final </met> -
    // completely untouched, with every slide's own body correctly
    // compiled into its own escaped caption attribute (no live <strong>
    // anywhere in the final page HTML).
    'a full carousel with two body-caption slides, each closed by its own </met>, and a final </met> closing the carousel',
    "<met carousel label=\"PROM highlights\">\n<met carousel-slide src=\"a.png\" title=\"PrePEP Conference\" href=\"https://indico.kit.edu/e/prepep\" target=\"_blank\">\nFrom 17 to 21 March, the PrePEP conference offered\n<strong>84 oral presentations</strong>, including 9 invited keynotes.\n</met>\n<met carousel-slide src=\"b.png\" title=\"PROM All-Hands Meeting 2024\">\nThe PROM All-Hands Meeting 2024 took place in Leipzig.\n</met>\n</met>",
    '</met-carousel-slide><met-carousel-slide src="b.png" title="PROM All-Hands Meeting 2024"',
    ['<met-math', '<strong>'],
);

echo "\nsyntax/inline.php Math as phrasing content\n";

assertRenders(
    'Math renders inline within an ordinary paragraph, without forcing a paragraph break around itself',
    'The ideal gas law, <met math tex="pV=nRT">, relates pressure and volume.',
    '<p>
The ideal gas law, <met-math tex="pV=nRT"><span slot="met-fallback" data-met-fallback-text>pV=nRT</span></met-math>, relates pressure and volume.
</p>',
);

assertRenders(
    // design.md §5: display is a visual mode, not a DokuWiki
    // parser-structure switch - display="true" must not make Math
    // switch to block/paragraph-breaking parsing.
    'Math with display="true" still parses as inline phrasing content, not a block',
    'Before. <met math tex="E=mc^2" display> After.',
    '<p>
Before. <met-math tex="E=mc^2" display="true"><span slot="met-fallback" data-met-fallback-text>E=mc^2</span></met-math> After.
</p>',
);

echo "\nsyntax/flow.php genuine nested DokuWiki flow content (<met-tabs>/<met-tab>)\n";

assertRenders(
    'a Tabs container opens a scope and nested tabs render inside it, in order',
    "<met tabs label=\"CORSIPP project reports\">\n<met tab id=\"abstract\" label=\"Abstract\">\ntext one\n</met>\n<met tab id=\"2025\" label=\"2025\">\ntext two\n</met>\n</met>",
    '<met-tabs label="CORSIPP project reports" data-met-preview><nav data-met-tabs-preview aria-label="CORSIPP project reports"><a href="#abstract" data-active>Abstract</a><a href="#2025">2025</a></nav><met-tab id="abstract" label="Abstract" data-met-initial>',
);

echo "\nserver-rendered fallback images (fallbackImage)\n";

assertHtml(
    'a figure carries its image as an unassigned fallback with the same src, srcset and sizes, its width cap and its intrinsic size',
    renderWiki('<met figure src="a.png" srcset="a-480.png 480w, a-960.png 960w" sizes="(max-width: 600px) 100vw, 600px" alt="Radar" intrinsic-width="960" intrinsic-height="540" width="640">'),
    ['<img slot="met-fallback" src="a.png" srcset="a-480.png 480w, a-960.png 960w" sizes="(max-width: 600px) 100vw, 600px" alt="Radar" width="960" height="540" fetchpriority="high" loading="eager" decoding="async" style="max-inline-size:640px">'],
    [],
    false,
);
assertHtml(
    'fetch-priority="high" loads the fallback eagerly; a caption becomes plain-text alt and fallback text - the alt is kept because the text is hidden while scripts run (a loader that never executes leaves the alt as the only description); decorative wins over both',
    renderWiki('<met figure src="a.png" fetch-priority="high" caption="A <b>bold</b> &amp; brave<br>caption &#x2014; &#8212;"> <met figure src="b.png" decorative caption="Ignored">'),
    [
        '<img slot="met-fallback" src="a.png" alt="A bold &amp; brave caption — —" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text>A bold &amp; brave caption — —</p>',
        '<img slot="met-fallback" src="b.png" alt="" loading="lazy" decoding="async">',
    ],
    [],
    false,
);
assertHtml(
    'unsafe URLs never reach a fallback: a javascript: src gives no image, an unsafe srcset is dropped from it',
    renderWiki('<met figure src="javascript:alert(1)"> <met figure src="c.png" srcset="javascript:x 1x">'),
    ['<img slot="met-fallback" src="c.png" alt="" fetchpriority="high" loading="eager" decoding="async">'],
    ['javascript:', 'srcset'],
    false,
);
assertHtml(
    'a legacy images grid gets one fallback per safe entry, a carousel slide and a card get their image',
    renderWiki("<met figure-grid images='[{\"src\":\"a.png\",\"alt\":\"A\"},{\"src\":\"javascript:x\"},{\"src\":\"b.png\",\"caption\":\"B\"}]'>\n\n<met carousel>\n<met carousel-slide src=\"s.png\" alt=\"S\"></met>\n</met>\n\n<met card-grid>\n<met card title=\"T\" image=\"i.png\" srcset=\"x.png 1x\">\n<met card-section label=\"L\">\nbody\n</met>\n</met>\n</met>"),
    [
        '<img slot="met-fallback" src="a.png" alt="A" fetchpriority="high" loading="eager" decoding="async"><img slot="met-fallback" src="b.png" alt="B" loading="lazy" decoding="async"></met-figure-grid>',
        '<met-carousel-slide src="s.png" alt="S"><img slot="met-fallback" src="s.png" alt="S" loading="lazy" decoding="async"></met-carousel-slide>',
        '<img slot="met-fallback" src="i.png" alt="T" loading="lazy" decoding="async"><div slot="met-fallback" data-met-fallback-text><h3>T</h3></div>',
    ],
    ['src="javascript:'],
    false,
);

// Server-rendered text and links (inc/component.php fallbackText()): what
// a card, carousel slide or figure says and links to is genuine page HTML
// - real headings, text and <a href> - before and without any JavaScript,
// not only attributes and Shadow DOM.
assertHtml(
    'a card links its heading to its href, at its heading level, with its subtitle as text',
    renderWiki("<met card-grid>\n<met card title=\"Project <A> & B\" subtitle=\"2021 – 2024\" href=\"https://example.org/p?a=1&b=2\" heading-level=\"2\" image=\"i.png\" alt=\"Radar\">\n</met>\n</met>"),
    [
        '<img slot="met-fallback" src="i.png" alt="Radar" fetchpriority="high" loading="eager" decoding="async"><div slot="met-fallback" data-met-fallback-text><h2><a href="https://example.org/p?a=1&amp;b=2">Project &lt;A&gt; &amp; B</a></h2><p>2021 – 2024</p></div>',
    ],
    ['<A>'],
    false,
);
assertHtml(
    'a card without a title links its subtitle, one with neither links its image alt, a decorative one gets no empty link, and an unsafe href never becomes a link',
    renderWiki("<met card-grid>\n<met card subtitle=\"Sub\" href=\"/p\">\n</met>\n<met card image=\"i.png\" alt=\"Alt\" href=\"/q\">\n</met>\n<met card image=\"i.png\" decorative href=\"/r\">\n</met>\n<met card title=\"X\" href=\"javascript:alert(1)\" heading-level=\"9\">\n</met>\n</met>"),
    [
        '<div slot="met-fallback" data-met-fallback-text><p><a href="/p">Sub</a></p></div>',
        '<div slot="met-fallback" data-met-fallback-text><p><a href="/q">Alt</a></p></div>',
        '<met-card image="i.png" decorative="true" href="/r"><img slot="met-fallback" src="i.png" alt="" loading="lazy" decoding="async"></met-card>',
        '<div slot="met-fallback" data-met-fallback-text><h3>X</h3></div>',
    ],
    ['javascript:', '<a href="/r"'],
    false,
);
assertHtml(
    'every carousel slide carries its title, plain-text caption and call-to-action link; target="_blank" keeps rel="noopener noreferrer"; an unsafe href gives no link',
    renderWiki("<met carousel>\n<met carousel-slide src=\"a.png\" title=\"<em>One</em>\" href=\"/one\" action-label=\"Read\" target=\"_blank\">\nA <strong>rich</strong> caption <img src=x onerror=alert(1)>\n</met>\n<met carousel-slide src=\"b.png\" title=\"Two\" href=\"/two\"></met>\n<met carousel-slide src=\"c.png\" title=\"Three\" href=\"javascript:alert(1)\"></met>\n</met>"),
    [
        '<div slot="met-fallback" data-met-fallback-text><h3>One</h3><p>A rich caption</p><a href="/one" target="_blank" rel="noopener noreferrer">Read</a></div>',
        '<div slot="met-fallback" data-met-fallback-text><h3>Two</h3><a href="/two">More Information</a></div>',
        '<div slot="met-fallback" data-met-fallback-text><h3>Three</h3></div>',
    ],
    // `onerror=` legitimately appears escaped inside the caption ATTRIBUTE
    // (syntax/rich.php); never as a live tag.
    ['<em>', '<strong>', '<img src=x', 'javascript:'],
    false,
);
assertHtml(
    'a figure shows its title and caption as text (Figure.tsx\'s "Title: caption"), linked when it has an href; a body caption is not repeated; a badge caption uses a space',
    renderWiki("<met figure src=\"a.png\" title=\"Figure 1\" caption=\"Radar <b>loop</b>\" href=\"/radar\"> <met figure src=\"b.png\" alt=\"Only alt\" href=\"/b\"> <met figure src=\"c.png\" title=\"T\" caption-style=\"badge\" caption=\"C\"> <met figure src=\"d.png\" title=\"Fig\" href=\"/d\">Body caption.</met> <met figure src=\"e.png\" title=\"E\" href=\"/e\" lightbox> <met figure src=\"f.png\" title=\"F\" href=\"/f\" click-action=\"lightbox\"> <met figure src=\"g.png\" title=\"G\" href=\"/g\" lightbox=\"false\">"),
    [
        '<img slot="met-fallback" src="a.png" alt="Radar loop" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong><a href="/radar">Figure 1</a></strong>: Radar loop</p>',
        '<img slot="met-fallback" src="b.png" alt="Only alt" loading="lazy" decoding="async"><p slot="met-fallback" data-met-fallback-text><a href="/b">Only alt</a></p>',
        // normHtml() drops the whitespace after a tag: "<strong>T</strong> C" (not ": C").
        '<p slot="met-fallback" data-met-fallback-text><strong>T</strong>C</p>',
        '<p slot="met-fallback" data-met-fallback-text><strong><a href="/d">Fig</a></strong></p><span slot="caption">Body caption.</span>',
        // An explicit lightbox replaces the link, as in Figure.tsx.
        '<p slot="met-fallback" data-met-fallback-text><strong>E</strong></p>',
        '<p slot="met-fallback" data-met-fallback-text><strong>F</strong></p>',
        '<p slot="met-fallback" data-met-fallback-text><strong><a href="/g">G</a></strong></p>',
    ],
    ['<b>', '<a href="/e"', '<a href="/f"'],
    false,
);
$nestedAnchorHtml = renderWiki("<met card-grid>\n<met card title=\"T\" subtitle=\"S\" href=\"/t\">\n<met card-section>\n[[https://example.com|A section link]]\n</met>\n</met>\n</met>\n<met carousel>\n<met carousel-slide src=\"a.png\" title=\"T\" caption=\"C\" href=\"/s\"></met>\n</met>\n<met figure src=\"a.png\" title=\"T\" caption=\"C\" href=\"/f\">");
$nestedAnchorErrors = [];
$anchorDepth = 0;
foreach (preg_split('#(</?a\b[^>]*>)#i', $nestedAnchorHtml, -1, PREG_SPLIT_DELIM_CAPTURE) as $piece) {
    if (preg_match('#^<a\b#i', $piece)) {
        if (++$anchorDepth > 1) $nestedAnchorErrors[] = $piece;
    } elseif (preg_match('#^</a#i', $piece)) {
        $anchorDepth--;
    }
}
$nestedAnchorLabel = 'no fallback link is ever nested inside another link (card heading link vs. a section\'s own link, slide CTA, figure link)';
if ($nestedAnchorErrors === [] && $anchorDepth === 0 && substr_count($nestedAnchorHtml, '<a href="/t">') === 1) {
    echo "  PASS  $nestedAnchorLabel\n";
} else {
    $failures++;
    echo "  FAIL  $nestedAnchorLabel\n        nested: " . implode(', ', $nestedAnchorErrors) . "\n        got: " . normHtml($nestedAnchorHtml) . "\n";
}

assertHtml(
    "a figure showing this wiki's own media gets its intrinsic size (fetch.php and relative forms), an external or authored one does not",
    renderWiki('<met figure src="/lib/exe/fetch.php?media=wiki:dokuwiki-128.png"> <met figure src="https://example.org/lib/exe/fetch.php?media=wiki:dokuwiki-128.png"> <met figure src="/lib/exe/fetch.php?media=wiki:dokuwiki-128.png" intrinsic-width="10">'),
    [
        '<met-figure src="/lib/exe/fetch.php?media=wiki:dokuwiki-128.png" intrinsic-width="128" intrinsic-height="128"><img slot="met-fallback" src="/lib/exe/fetch.php?media=wiki:dokuwiki-128.png" alt="" width="128" height="128" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
        '<met-figure src="https://example.org/lib/exe/fetch.php?media=wiki:dokuwiki-128.png"><img',
        '<met-figure src="/lib/exe/fetch.php?media=wiki:dokuwiki-128.png" intrinsic-width="10"><img',
    ],
    [],
    false,
);

// Regression: v2.2.0 called str_ends_with() (PHP 8.0+) unguarded while
// detecting a local image's size, so on PHP 7.4 every page with a figure
// (e.g. project pages) died with "Call to undefined function
// str_ends_with()". inc/component.php now polyfills it; this covers each
// media URL form the detection accepts, inside a project page.
$ownFetch = DOKU_URL . 'lib/exe/fetch.php?media=wiki:dokuwiki-128.png';
assertHtml(
    "a project page's figures get their intrinsic size from every local media URL form: /_media/, relative and subdirectory fetch.php, and this wiki's own absolute URL",
    renderWiki("<met project>\n<met figure src=\"/_media/wiki:dokuwiki-128.png\"> <met figure src=\"lib/exe/fetch.php?media=wiki:dokuwiki-128.png\"> <met figure src=\"/wiki/lib/exe/fetch.php?media=wiki:dokuwiki-128.png\"> <met figure src=\"$ownFetch\">\n</met>"),
    [
        '<met-project>',
        '<met-figure src="/_media/wiki:dokuwiki-128.png" intrinsic-width="128" intrinsic-height="128"><img slot="met-fallback" src="/_media/wiki:dokuwiki-128.png" alt="" width="128" height="128"',
        '<met-figure src="lib/exe/fetch.php?media=wiki:dokuwiki-128.png" intrinsic-width="128" intrinsic-height="128">',
        '<met-figure src="/wiki/lib/exe/fetch.php?media=wiki:dokuwiki-128.png" intrinsic-width="128" intrinsic-height="128">',
        '<met-figure src="' . hsc($ownFetch) . '" intrinsic-width="128" intrinsic-height="128">',
    ],
    [],
    false,
);
assertHtml(
    'a path merely resembling fetch.php, a missing media file, or an SVG gets no intrinsic size',
    renderWiki('<met figure src="/lib/exe/fetch.phpx?media=wiki:dokuwiki-128.png"> <met figure src="/lib/exe/notfetch.php?media=wiki:dokuwiki-128.png"> <met figure src="/lib/exe/fetch.php?media=wiki:metcomponents-missing.png"> <met figure src="/_media/wiki:dokuwiki.svg">'),
    [
        '<met-figure src="/lib/exe/fetch.phpx?media=wiki:dokuwiki-128.png"><img',
        '<met-figure src="/lib/exe/notfetch.php?media=wiki:dokuwiki-128.png"><img',
        '<met-figure src="/lib/exe/fetch.php?media=wiki:metcomponents-missing.png"><img',
        '<met-figure src="/_media/wiki:dokuwiki.svg"><img',
    ],
    ['intrinsic-width'],
    false,
);

echo "\nPHP 7.4 compatibility (polyfilled PHP 8.0 string functions)\n";

// On PHP 8 these are the native functions; on PHP 7.4 they are the
// polyfills from inc/component.php (and str_contains() from above) - both
// must give exactly the native results.
$stringFunctionCases = [
    ['str_starts_with', 'onclick', 'on', true],
    ['str_starts_with', 'Onclick', 'on', false],
    ['str_starts_with', 'o', 'on', false],
    ['str_starts_with', 'on', 'on', true],
    ['str_starts_with', 'anything', '', true],
    ['str_starts_with', '', '', true],
    ['str_starts_with', '', 'a', false],
    ['str_starts_with', "\u{00e9}t\u{00e9}", "\u{00e9}", true],
    ['str_ends_with', '/wiki/lib/exe/fetch.php', '/lib/exe/fetch.php', true],
    ['str_ends_with', '/lib/exe/fetch.php', '/lib/exe/fetch.php', true],
    ['str_ends_with', 'lib/exe/fetch.php', '/lib/exe/fetch.php', false],
    ['str_ends_with', '/lib/exe/fetch.phpx', '/lib/exe/fetch.php', false],
    ['str_ends_with', 'anything', '', true],
    ['str_ends_with', '', '', true],
    ['str_ends_with', '', 'a', false],
    ['str_ends_with', "caf\u{00e9}", "\u{00e9}", true],
    ['str_contains', 'max-age=31536000, immutable', 'immutable', true],
    ['str_contains', 'no-cache', 'immutable', false],
    ['str_contains', 'anything', '', true],
    ['str_contains', '', '', true],
    ['str_contains', '', 'a', false],
];
$stringFunctionProblems = [];
foreach ($stringFunctionCases as [$function, $haystack, $needle, $expected]) {
    if ($function($haystack, $needle) !== $expected) {
        $stringFunctionProblems[] = "$function(" . json_encode($haystack) . ', ' . json_encode($needle) . ') !== ' . json_encode($expected);
    }
}
if ($stringFunctionProblems === []) {
    echo '  PASS  str_starts_with()/str_ends_with()/str_contains() match PHP 8.0 semantics on PHP ' . PHP_VERSION . "\n";
} else {
    $failures++;
    echo '  FAIL  str_starts_with()/str_ends_with()/str_contains() match PHP 8.0 semantics on PHP ' . PHP_VERSION . ': ' . implode('; ', $stringFunctionProblems) . "\n";
}

echo "\n<met-tabs> pre-upgrade tab strip (annotateTabsPreviews)\n";

$tabsWiki = static function (string $tabsAttrs, array $tabs): string {
    $wiki = "<met tabs$tabsAttrs>\n";
    foreach ($tabs as $attrs) {
        $wiki .= "<met tab$attrs>\nbody\n</met>\n";
    }
    return renderWiki($wiki . '</met>');
};
assertHtml(
    'the authored active tab is the initial one and is marked in the strip',
    $tabsWiki(' active="b"', [' id="a" label="A"', ' id="b" label="B &amp; C"']),
    ['<nav data-met-tabs-preview><a href="#a">A</a><a href="#b" data-active>B &amp;amp; C</a></nav>', '<met-tab id="b" label="B &amp;amp; C" data-met-initial>'],
    ['<met-tab id="a" label="A" data-met-initial>'],
    false,
);
assertHtml(
    'a short-label goes beside its label for a narrow strip; a label with a colon but no short-label stays whole',
    $tabsWiki('', [' id="a" label="P1: QPE" short-label=" P1 "', ' id="b" label="Note: draft"']),
    ['<a href="#a" data-active><span data-met-tabs-full>P1: QPE</span><span data-met-tabs-short>P1</span></a><a href="#b">Note: draft</a>', '<h3 data-met-tab-fallback-heading><a href="#a">P1: QPE</a></h3>'],
    ['data-met-tabs-short>Note', 'data-met-tabs-tail'],
    false,
);
assertHtml(
    'a disabled or unknown active falls back to the first enabled tab; disabled tabs are marked',
    $tabsWiki(' active="a"', [' id="a" label="A" disabled', ' id="b" label="B"', ' id="c" label="C" disabled="false"']),
    ['<span data-disabled>A</span><a href="#b" data-active>B</a><a href="#c">C</a>', '<met-tab id="b" label="B" data-met-initial>'],
    [],
    false,
);
foreach ([
    'a single tab' => ['', [' id="a" label="A"']],
    'a duplicate id' => ['', [' id="a" label="A"', ' id="a" label="B"']],
    'a missing id' => ['', [' id="a" label="A"', ' label="B"']],
    'a blank label' => ['', [' id="a" label="A"', ' id="b" label="  "']],
    'every tab disabled' => ['', [' id="a" label="A" disabled', ' id="b" label="B" disabled']],
    'a vertical strip' => [' orientation="vertical"', [' id="a" label="A"', ' id="b" label="B"']],
    'the underline variant' => [' variant="underline"', [' id="a" label="A"', ' id="b" label="B"']],
    'the legacy variant' => [' variant="Legacy"', [' id="a" label="A"', ' id="b" label="B"']],
    'compact density' => [' density="compact"', [' id="a" label="A"', ' id="b" label="B"']],
    'tabs that fill the row' => [' fit="fill"', [' id="a" label="A"', ' id="b" label="B"']],
    'a wrapping strip' => [' overflow="wrap"', [' id="a" label="A"', ' id="b" label="B"']],
    'the segmented variant' => [' variant="segmented"', [' id="a" label="A"', ' id="b" label="B"']],
    'the glass variant' => [' variant="glass"', [' id="a" label="A"', ' id="b" label="B"']],
    'a centered strip' => [' align="center"', [' id="a" label="A"', ' id="b" label="B"']],
    'large tabs' => [' size="lg"', [' id="a" label="A"', ' id="b" label="B"']],
    'no divider line' => [' divider="false"', [' id="a" label="A"', ' id="b" label="B"']],
] as $case => [$tabsAttrs, $tabs]) {
    assertHtml(
        "no pre-upgrade strip (stacked fallback) for $case, which the component would also reject or lay out differently",
        $tabsWiki($tabsAttrs, $tabs),
        ['<h3 data-met-tab-fallback-heading><a href="#a">A</a></h3>'],
        ['data-met-tabs-preview', 'data-met-preview', 'data-met-initial'],
        false,
    );
}
assertHtml(
    'the default look spelled out, or a value the component would ignore, keeps the strip',
    $tabsWiki(' variant="soft" density="auto" fit="content" overflow="scroll" orientation="horizontal" align="start" size="md" divider', [' id="a" label="A"', ' id="b" label="B"']) . $tabsWiki(' variant="sparkly"', [' id="c" label="C"', ' id="d" label="D"']),
    ['<a href="#a" data-active>A</a><a href="#b">B</a></nav>', '<a href="#c" data-active>C</a><a href="#d">D</a></nav>'],
    [],
    false,
);
assertHtml(
    "a tab's badge follows its label in the strip (escaped), and blank badges add nothing",
    $tabsWiki('', [' id="a" label="A" badge="3"', ' id="b" label="B" badge="&lt;New&gt;"', ' id="c" label="C" badge="  "']),
    // (the badge's leading space is real output; this suite's own HTML
    // normalizer drops whitespace after a tag before comparing)
    ['<a href="#a" data-active>A<span data-met-tabs-badge>3</span></a><a href="#b">B<span data-met-tabs-badge>&amp;lt;New&amp;gt;</span></a><a href="#c">C</a></nav>'],
    [],
    false,
);
assertHtml(
    'an ignored tab renders nothing at all (no tag, heading, content or nested component) and is not in the strip; a disabled one still is',
    renderWiki("<met tabs>\n<met tab id=\"a\" label=\"A\">\nalpha\n</met>\n<met tab id=\"draft\" label=\"Draft\" ignored>\n===== Draft heading =====\nSECRET-DRAFT-TEXT\n\n<met text justify>\nnested\n</met>\n</met>\n<met tab id=\"old\" label=\"Old\" disabled>\nretired\n</met>\n</met>"),
    ['<a href="#a" data-active>A</a><span data-disabled>Old</span></nav>', '<met-tab id="old" label="Old" disabled="true">'],
    // A heading inside the ignored tab still leaves DokuWiki's invisible
    // `<!-- EDIT{...} -->` section-edit comment - the same documented
    // residual gap as the invalid-wrapper suppression further below -
    // so only visible output is asserted absent here.
    ['SECRET-DRAFT-TEXT', '>Draft<', 'id="draft"', 'nested', '<h2', 'class="level'],
    false,
);
assertHtml(
    'an ignored tab left unclosed at the end of the page still renders everything before it, and nothing of its own',
    renderWiki("Intro paragraph KEEP-BEFORE.\n\n<met tabs>\n<met tab id=\"a\" label=\"A\">\nalpha KEEP-ALPHA\n</met>\n<met tab id=\"b\" label=\"B\" ignored>\nUNCLOSED-DRAFT"),
    ['KEEP-BEFORE', 'KEEP-ALPHA'],
    ['UNCLOSED-DRAFT', 'id="b"'],
    false,
);
assertHtml(
    'ignored="false" is not ignored, and ignoring all but one tab leaves the plain stacked fallback',
    renderWiki("<met tabs>\n<met tab id=\"a\" label=\"A\" ignored=\"false\">\nalpha\n</met>\n<met tab id=\"b\" label=\"B\" ignored>\nbeta\n</met>\n</met>"),
    ['<met-tab id="a" label="A" ignored="false"><h3 data-met-tab-fallback-heading><a href="#a">A</a></h3>'],
    ['data-met-tabs-preview', 'beta', 'id="b"'],
    false,
);
assertHtml(
    'nested tab sets each get their own strip from their own direct tabs',
    renderWiki("<met tabs>\n<met tab id=\"o1\" label=\"Outer 1\">\n<met tabs>\n<met tab id=\"i1\" label=\"Inner 1\">\nx\n</met>\n<met tab id=\"i2\" label=\"Inner 2\">\ny\n</met>\n</met>\n</met>\n<met tab id=\"o2\" label=\"Outer 2\">\nz\n</met>\n</met>"),
    [
        '<a href="#o1" data-active>Outer 1</a><a href="#o2">Outer 2</a></nav>',
        '<a href="#i1" data-active>Inner 1</a><a href="#i2">Inner 2</a></nav>',
        '<met-tab id="o1" label="Outer 1" data-met-initial>',
        '<met-tab id="i1" label="Inner 1" data-met-initial>',
    ],
    ['<met-tab id="o2" label="Outer 2" data-met-initial>'],
    false,
);

assertRenders(
    // The core proof flow.php genuinely SUB-PARSES its body rather than
    // atomically capturing it like syntax/rich.php - a real, separate
    // <p> element per blank-line-separated block of prose, not one big
    // blob wrapping the whole panel.
    'a flow panel with multiple blank-line-separated paragraphs renders as multiple real <p> elements, not one blob',
    "<met tab id=\"a\" label=\"A\">\nFirst paragraph.\n\nSecond paragraph.\n\nThird paragraph.\n</met>",
    '<p>
First paragraph.
</p>

<p>
Second paragraph.
</p>

<p>
Third paragraph.
</p>',
);

assertRenders(
    'a heading inside a flow panel renders as a real heading, and its own section div closes before the panel itself closes - not left open past </met-tab>',
    "<met tab id=\"a\" label=\"A\">\n==== A Heading ====\n\nSome text.\n</met>",
    '<h3 class="sectionedit1" id="a_heading">A Heading</h3>
<div class="level3">

<p>
Some text.
</p>

</div>
</met-tab>',
);

assertRenders(
    // Reproduces the exact structural bug this container's ENTER/EXIT
    // section-flag save/reset/restore exists to fix (see
    // syntax/flow.php's own header comment and handle() comment): before
    // that fix, an earlier version of this file left the heading's own
    // `<div class="level3">` open past this panel's `</met-tab>`,
    // closing only whenever some LATER heading (or end of document)
    // happened to appear anywhere else on the page - confirmed directly
    // against a real DokuWiki checkout, not assumed from reading the
    // parser source alone.
    'a heading inside a flow panel does not leave its own section div open past the panel\'s own closing tag, even with no later heading anywhere else on the page',
    "<met tab id=\"a\" label=\"A\">\n==== Only Heading ====\ntext\n</met>\n\nOrdinary paragraph after the whole tab, outside any section.",
    '</div>
</met-tab>',
);

assertRenders(
    // A tab panel is ordinary nested content from the surrounding page's
    // own point of view - a heading OUTSIDE the tabs container, still
    // open when the container starts, must stay open (unaffected) by
    // whatever headings appear INSIDE the panel, and correctly wraps the
    // panel content too, exactly as it would wrap any other content.
    'a flow panel nested inside an already-open outer page section does not disturb that outer section\'s own boundary',
    "==== Outer Section ====\nouter text before\n\n<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\ninner text, no heading\n</met>\n</met>\n\n==== Next Outer Section ====\nnext outer text",
    '<met-tabs label="T"><met-tab id="a" label="A">',
);

assertRenders(
    'ordered and unordered lists inside a flow panel render as real lists',
    "<met tab id=\"a\" label=\"A\">\n  * bullet one\n  * bullet two\n  - number one\n  - number two\n</met>",
    '<ul>
<li class="level1"><div class="li"> bullet one</div>
</li>
<li class="level1"><div class="li"> bullet two</div>
</li>
</ul>
<ol>
<li class="level1"><div class="li"> number one</div>
</li>
<li class="level1"><div class="li"> number two</div>
</li>
</ol>',
);

assertRenders(
    'an ordinary DokuWiki link inside a flow panel renders as a real link',
    "<met tab id=\"a\" label=\"A\">\nSee [[https://example.com|the link]] here.\n</met>",
    '<a href="https://example.com" class="urlextern" title="https://example.com" rel="ugc nofollow">the link</a>',
);

assertRenders(
    'a table inside a flow panel renders as a real table',
    "<met tab id=\"a\" label=\"A\">\n^ H1 ^ H2 ^\n| c1 | c2 |\n</met>",
    '<table class="inline">',
);

$tableWikitext = "<met table variant=\"academic\" title=\"Table 1.\" caption=\"Peak discharge.\">\n^ Scenario ^ Group ^^^\n^ :::      ^ a ^ b ^ c ^\n| Run 1 | 1 | 2 | 3 |\n</met>";
foreach ([
    '<met-table variant="academic" title="Table 1." caption="Peak discharge.">',
    '<table class="inline">',
    'rowspan="2"',
    'colspan="3"',
    '</table>',
    '</met-table>',
] as $expected) {
    assertRenders("a <met table> wraps a real table with header, colspan and rowspan cells ($expected)", $tableWikitext, $expected);
}

$cellsWikitext = "<met table>\n^ Name ^ Value ^\n| [[https://example.com|link]] | **bold** and \$Q_\\mathrm{peak}\$ |\n| <met math tex=\"x^2\"> | //it// |\n</met>";
foreach ([
    '<a href="https://example.com"',
    '<strong>bold</strong>',
    '<met-math tex="Q_\mathrm{peak}"><span slot="met-fallback" data-met-fallback-text>Q_\mathrm{peak}</span></met-math>',
    '<met-math tex="x^2"',
    '<em>it</em>',
] as $expected) {
    assertRenders("a <met table> admits rich content inside cells ($expected)", $cellsWikitext, $expected);
}

assertRenders(
    'a <met table> drops event-handler attributes',
    "<met table onclick=\"alert(1)\" variant=\"grid\">\n^ H ^\n| c |\n</met>",
    '<met-table variant="grid">',
    ['onclick'],
);

assertRenders(
    'a nested Figure inside a flow panel renders correctly, alongside real prose',
    "<met tab id=\"a\" label=\"A\">\nBefore the figure.\n\n<met figure src=\"a.png\" title=\"Figure 1\">\n\nAfter the figure.\n</met>",
    '<p>
Before the figure.
</p>
<met-figure src="a.png" title="Figure 1"><img slot="met-fallback" src="a.png" alt="Figure 1" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>Figure 1</strong></p></met-figure>
<p>
After the figure.
</p>',
);

assertRenders(
    'a nested FigureGrid (a "components" container) composes correctly inside a flow panel (a "flow" container)',
    "<met tab id=\"a\" label=\"A\">\ntext before\n\n<met figure-grid columns=\"2\">\n<met figure src=\"a.png\">\n<met figure src=\"b.png\">\n</met>\n\ntext after\n</met>",
    '<met-figure-grid columns="2"><met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure><met-figure src="b.png"><img slot="met-fallback" src="b.png" alt="" loading="lazy" decoding="async"></met-figure></met-figure-grid>',
);

assertRenders(
    'inline Math inside a flow panel renders correctly as phrasing content, without forcing its own paragraph break',
    'The ideal gas law, <met math tex="pV=nRT">, relates pressure and volume.',
    '<p>
The ideal gas law, <met-math tex="pV=nRT"><span slot="met-fallback" data-met-fallback-text>pV=nRT</span></met-math>, relates pressure and volume.
</p>',
);

echo "scholarly reference authoring\n";

assertRenders(
    'an inline citation renders as the canonical met-cite custom element without breaking its prose paragraph',
    'Published in ACP <met cite ref="ref-kotsche" mode="parenthetical" text="(Kötsche et al., 2026)">.',
    '<p>
Published in ACP <met-cite ref="ref-kotsche" mode="parenthetical" text="(Kötsche et al., 2026)"><a slot="met-fallback" href="#ref-kotsche">(Kötsche et al., 2026)</a></met-cite>.
</p>',
);

assertRenders(
    'an inline figure cross-reference renders as the canonical met-xref custom element',
    'See <met xref target="fig-turbulence" text="Fig. 2"> for the conceptual diagram.',
    '<met-xref target="fig-turbulence" text="Fig. 2"><a slot="met-fallback" href="#fig-turbulence">Fig. 2</a></met-xref>',
);

assertRenders(
    'a Figure stable id is preserved as a real native host id for cross-reference fragments',
    '<met figure id="fig-turbulence" src="a.png" title="Figure 2">',
    '<met-figure id="fig-turbulence" src="a.png" title="Figure 2"><img slot="met-fallback" src="a.png" alt="Figure 2" fetchpriority="high" loading="eager" decoding="async"><p slot="met-fallback" data-met-fallback-text><strong>Figure 2</strong></p></met-figure>',
);

assertRenders(
    'a bibliography composes direct references while preserving manually-authored DokuWiki flow content and links inside each stable target',
    "<met bibliography id=\"refs-2026\" label=\"References\" variant=\"plain\">\n<met reference id=\"ref-kotsche\" author-short=\"Kötsche et al.\" year=\"2026\" title=\"Snow processes\" doi=\"10.5194/example\">\nKötsche et al., 2026: Snow processes, [[https://doi.org/10.5194/example|https://doi.org/10.5194/example]].\n</met>\n</met>",
    '<met-bibliography id="refs-2026" label="References" variant="plain"><met-reference id="ref-kotsche" author-short="Kötsche et al." year="2026" title="Snow processes" doi="10.5194/example">',
);

assertRenders(
    'the authoritative manually-authored reference body is rendered by DokuWiki rather than reconstructed from metadata',
    "<met bibliography label=\"References\">\n<met reference id=\"ref-manual\" title=\"Metadata title\">\nManual **bibliography text** with [[https://example.com|a link]].\n</met>\n</met>",
    '<strong>bibliography text</strong> with <a href="https://example.com" class="urlextern" title="https://example.com" rel="ugc nofollow">a link</a>',
);

assertRenders(
    'protected/code content keeps a flow panel\'s own <met .../></met> completely literal, never expanded',
    "<met tab id=\"a\" label=\"A\">\n<code>\nliteral <met figure src=\"x.png\"> not expanded\n</code>\nAfter code.\n</met>",
    '<pre class="code">literal &lt;met figure src=&quot;x.png&quot;&gt; not expanded</pre>',
    ['<met-figure'],
);

assertRenders(
    'a Tabs container may nest inside another Tabs container (basic self-nesting works naturally, same guarantee container.php already gives FigureGrid)',
    "<met tabs label=\"Outer\">\n<met tab id=\"outer-a\" label=\"Outer A\">\nouter text\n<met tabs label=\"Inner\">\n<met tab id=\"inner-a\" label=\"Inner A\">\ninner text\n</met>\n</met>\n</met>\n</met>",
    '<met-tabs label="Outer"><met-tab id="outer-a" label="Outer A">',
);

assertRenders(
    // TABS.md §4's server-rendered no-JS/progressive-enhancement fallback
    // heading - present in the raw HTML before any script runs, derived
    // from the tab's own `label`, fixed at <h3> (see syntax/flow.php's
    // own render() comment on why).
    "each <met-tab> gets a server-rendered fallback heading (<h3 data-met-tab-fallback-heading>) derived from its label, marked for later JS-side hiding",
    "<met tabs label=\"T\">\n<met tab id=\"abstract\" label=\"Abstract\">\ntext\n</met>\n</met>",
    '<met-tab id="abstract" label="Abstract"><h3 data-met-tab-fallback-heading><a href="#abstract">Abstract</a></h3>',
);

assertRenders(
    // A missing/whitespace-only label must not emit a visually-empty,
    // meaningless <h3> into the server-rendered fallback stack - see
    // syntax/flow.php's own render() comment.
    'a <met-tab> with no label emits no fallback heading at all',
    "<met tabs label=\"T\">\n<met tab id=\"a\">\ntext\n</met>\n</met>",
    '<met-tab id="a">',
    ['<h3 data-met-tab-fallback-heading>'],
);

assertRenders(
    'a <met-tab> with a whitespace-only label emits no fallback heading either',
    "<met tabs label=\"T\">\n<met tab id=\"a\" label=\"   \">\ntext\n</met>\n</met>",
    '<met-tab id="a" label="   ">',
    ['<h3 data-met-tab-fallback-heading>'],
);

assertRenders(
    'a tab label containing HTML-significant characters is correctly escaped in both the label attribute and the fallback heading, never live markup',
    "<met tabs label=\"T\">\n<met tab id=\"a\" label='<script>alert(1)</script>'>\ntext\n</met>\n</met>",
    '<met-tab id="a" label="&lt;script&gt;alert(1)&lt;/script&gt;"><h3 data-met-tab-fallback-heading><a href="#a">&lt;script&gt;alert(1)&lt;/script&gt;</a></h3>',
    ['<script>'],
);

assertRenders(
    'a disabled tab carries its disabled attribute through untouched, using real HTML boolean-attribute semantics',
    "<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\" disabled>\ntext\n</met>\n</met>",
    '<met-tab id="a" label="A" disabled="true">',
);

assertRenders(
    // The parser itself does not deduplicate/validate tab ids - both
    // render verbatim; rejecting a duplicate id and keeping the fallback
    // stacked content visible instead is <met-tabs>'s own JS-side
    // enhancement responsibility (TABS.md §15's failure table), not
    // something PHP-side parsing needs to (or safely can) resolve.
    'duplicate tab ids are not deduplicated at parse time - both tabs render, verbatim, leaving id-uniqueness validation to <met-tabs> itself',
    "<met tabs label=\"T\">\n<met tab id=\"dup\" label=\"One\">\ntext1\n</met>\n<met tab id=\"dup\" label=\"Two\">\ntext2\n</met>\n</met>",
    '<met-tab id="dup" label="One">',
);

assertRenders(
    'an unclosed flow panel does not crash the parser - it simply runs to the end of its content',
    "<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\ntext, never closed",
    '<met-tab id="a" label="A">',
);

echo "\nsyntax/flow.php <met text> - reuses the same (flow, stack) mode as <met-tab>, no new PHP dispatch code\n";

assertRenders(
    'a plain <met text> with no attributes wraps a paragraph as a genuine no-op container',
    "<met text>\nAn ordinary paragraph.\n</met>",
    '<met-text>
<p>
An ordinary paragraph.
</p>
</met-text>',
);

assertRenders(
    'attribute passthrough: justify/align/wrap/case all survive onto the rendered <met-text> tag',
    '<met text justify align="center" wrap="pretty" case="upper">Some text.</met>',
    '<met-text justify="true" align="center" wrap="pretty" case="upper">',
);

assertRenders(
    '<met text> nests correctly inside a <met tab> flow panel, proving it works within met tab components too',
    "<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\n<met text justify>\nJustified paragraph inside a tab panel.\n</met>\n</met>\n</met>",
    '<met-tab id="a" label="A"><h3 data-met-tab-fallback-heading><a href="#a">A</a></h3><met-text justify="true">
<p>
Justified paragraph inside a tab panel.
</p>
</met-text>',
);

assertRenders(
    'a <met tab> panel may also nest inside a <met text> wrapper (the "flow" mode set is symmetric, not one-directional)',
    "<met text>\n<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\ninner text\n</met>\n</met>\n</met>",
    '<met-text><met-tabs label="T"><met-tab id="a" label="A">',
);

assertRenders(
    'an unclosed <met text> does not crash the parser - it simply runs to the end of its content',
    "<met text justify>\ntext, never closed",
    '<met-text justify="true">',
);

echo "\nsyntax/flow.php <met project> - reuses the same (flow, stack) mode as <met-tab>/<met-text>, no new PHP dispatch code\n";

assertRenders(
    'a plain <met project> with no attributes wraps a paragraph as a genuine container',
    "<met project>\nAn ordinary paragraph.\n</met>",
    '<met-project>
<p>
An ordinary paragraph.
</p>
</met-project>',
);

assertRenders(
    'attribute passthrough: layout/variant/width/max-width all survive onto the rendered <met-project> tag',
    '<met project layout="box" variant="plain" width="wide" max-width="1360">Some text.</met>',
    '<met-project layout="box" variant="plain" width="wide" max-width="1360">',
);

// This is THE regression test project.css's own "layout=article" section
// depends on (see that file's header comment): confirms, against a real
// DokuWiki parse/render pass - not a hand-written browser fixture that
// could silently drift from real output - that a heading before a
// <met tabs> block does NOT leave <met-tabs> as <met-project>'s own
// direct child. DokuWiki's real header()/section handling wraps
// everything from just after the heading up to the next same-or-higher
// heading (or the end of the container) in <div class="level{N}">,
// {N} matching the heading's own level - so a real, recommended-structure
// project page (Project.mdx's own example: a heading, then metadata,
// then <met tabs>) nests <met-tabs> one <div class="levelN"> deep, not
// as a sibling of the heading. project.css's own selectors must (and do,
// per that file's own comment) account for BOTH shapes - this proves the
// wrapped shape is real, not a hypothetical, so a future regression in
// EITHER this plugin's own heading/section handling OR project.css's own
// selectors would be caught by an actual failure here, not silently
// missed the way it was during PR #40's own development (confirmed by
// directly rendering through this same p_get_instructions/p_render
// pipeline while writing this test).
assertRenders(
    'a heading before <met tabs> wraps the metadata paragraph AND <met-tabs> together in <div class="level2">, not as direct children of <met-project> - the real DokuWiki section-wrapper shape project.css must handle',
    "<met project>\n\n===== Title =====\n\nmetadata paragraph\n\n<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\ntext\n</met>\n</met>\n\n</met>",
    '<met-project>
<h2 class="sectionedit1" id="title">Title</h2>
<div class="level2">

<p>
metadata paragraph
</p>
<met-tabs label="T"><met-tab id="a" label="A">',
);

assertRenders(
    'with NO heading at all, <met-tabs> IS a genuine direct child of <met-project> (no section wrapper - the flat shape project.css also handles)',
    "<met project>\n<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\ntext\n</met>\n</met>\n</met>",
    '<met-project><met-tabs label="T"><met-tab id="a" label="A">',
);

assertRenders(
    '<met project> nests correctly around a <met tabs>/<met tab>/<met text> tree (the "flow" mode set is symmetric, not one-directional)',
    "<met project>\n<met tabs label=\"T\">\n<met tab id=\"a\" label=\"A\">\n<met text justify>\ninner text\n</met>\n</met>\n</met>\n</met>",
    '<met-project><met-tabs label="T"><met-tab id="a" label="A"><h3 data-met-tab-fallback-heading><a href="#a">A</a></h3><met-text justify="true">',
);

assertRenders(
    'an unclosed <met project> does not crash the parser - it simply runs to the end of its content',
    "<met project layout=\"box\">\ntext, never closed",
    '<met-project layout="box">',
);

echo "\nsyntax/container.php <met card-grid>/<met card> - a curated (components) container nesting another curated (components) container, matching FigureGrid's own precedent\n";

assertRenders(
    'a card-grid container opens a scope and a nested card renders inside it',
    "<met card-grid columns=\"3\">\n<met card title=\"A\">\n</met>",
    '<met-card-grid columns="3"><met-card title="A"><div slot="met-fallback" data-met-fallback-text><h3>A</h3></div></met-card>',
    ['<pre'],
);

assertRenders(
    'Math is not accepted as a card-grid child (not in allowedChildren) - it does not render as a nested component inside one',
    "<met card-grid>\n<met math>x^2</met math>\n</met>",
    '<met-card-grid>',
    ['<met-math'],
);

echo "\nsyntax/container.php <met card>/<met card-section> - a curated (components) container nesting a flow child, exactly like <met carousel-slide> never nests further components but here card-section itself admits genuine flow content\n";

assertRenders(
    'a card composes a nested card-section, and the card-section itself renders as a real flow child',
    "<met card title=\"Dr. Leonie von Terzi\">\n<met card-section>\nProse.\n</met>\n</met>",
    '<met-card title="Dr. Leonie von Terzi"><div slot="met-fallback" data-met-fallback-text><h3>Dr. Leonie von Terzi</h3></div><met-card-section>',
    ['<pre'],
);

assertRenders(
    'Math is not accepted as a direct card child (not in allowedChildren) - it does not render as a nested component inside one',
    "<met card title=\"x\">\n<met math>x^2</met math>\n</met>",
    '<met-card title="x">',
    ['<met-math'],
);

echo "\nsyntax/container.php per-open-container allowedChildren enforcement - a child valid for SOME manifest container (the global union nestableModes()/accepts() alone would accept) must still be rejected as a child of a SPECIFIC container whose own allowedChildren does not name it, not just a child no container anywhere admits (Math, above)\n";

assertRenders(
    'a Figure (a legal FigureGrid child) is NOT accepted directly inside a card-grid, whose own allowedChildren is only [\"card\"] - the wrapping <met-figure> tag is dropped even though Figure IS a legal child of some other manifest container',
    "<met card-grid>\n<met figure src=\"a.png\">\n</met>",
    '<met-card-grid>',
    ['<met-figure'],
);

assertRenders(
    'a Card (a legal CardGrid child) is NOT accepted directly inside a figure-grid, whose own allowedChildren is only [\"figure\"] - symmetric with the previous case',
    "<met figure-grid>\n<met card title=\"x\">\n</met>\n</met>",
    '<met-figure-grid>',
    ['<met-card'],
);

assertRenders(
    'a Figure nested inside a card-section (a "flow" scope, deliberately unrestricted) still renders normally, even though its own nearest "components" ancestor further out is a card whose allowedChildren is only ["card-section"] - the flow scope in between must shield it from that check, not inherit it',
    "<met card title=\"x\">\n<met card-section>\nProse. <met figure src=\"a.png\"> more prose.\n</met>\n</met>",
    '<met-figure src="a.png">',
    ['<pre'],
);

echo "\nsyntax/container.php+flow.php: an INVALID intermediate wrapper must not become the authoritative validation scope for its own descendants - a child valid only under the invalid wrapper's own allowedChildren must not leak through once that wrapper is dropped\n";

assertRenders(
    'a Figure nested inside a FigureGrid nested inside a CardGrid: FigureGrid is not a legal CardGrid child (dropped), so Figure - legal only under FigureGrid, never under CardGrid directly - must ALSO be rejected, not validated against the doomed FigureGrid wrapper',
    "<met card-grid>\n<met figure-grid>\n<met figure src=\"a.png\">\n</met>\n</met>\n</met>",
    '<met-card-grid>',
    ['<met-figure-grid', '<met-figure'],
);

echo "\nsyntax/flow.php: an invalid flow wrapper's ENTIRE subtree (not just literal UNMATCHED prose) must be suppressed - formatting/lists/links/headings/nested met-components all flatten via render()'s own shared \$renderer->doc buffer, so dropping only the wrapper's own tag is not enough\n";

assertRenders(
    'a <met tab> panel opened directly under a Card (not a legal Card child - only card-section is): bold text, a list, and a link inside its body must ALL disappear along with the invalid wrapper tag, none of them flattening into the Card',
    "<met card title=\"x\">\n<met tab id=\"bad\" label=\"Bad\">\n**This text must not leak**\n\n  * Neither must this list\n\n[[https://example.com|Nor this link]]\n</met>\n</met>",
    '<met-card title="x">',
    ['<met-tab', 'This text must not leak', 'Neither must this list', 'Nor this link', 'example.com'],
);

assertRenders(
    'a met-component nested inside that same invalid <met tab> body also does not leak, even though Figure would otherwise be a legal Card descendant elsewhere',
    "<met card title=\"x\">\n<met tab id=\"bad\" label=\"Bad\">\n<met figure src=\"a.png\">\n</met>\n</met>",
    '<met-card title="x">',
    ['<met-tab', '<met-figure'],
);

assertRenders(
    // A heading's VISIBLE rendered output (the real <h#> tag and its own
    // section-wrapper <div class="levelN">) is correctly suppressed here
    // - proving the buffer-swap mechanism works for headings too, not
    // just plain formatting/lists/links. One known, documented residual
    // gap (see beginRenderSuppression()'s own comment in
    // inc/component.php): DokuWiki's section-EDIT-BUTTON metadata (an
    // invisible `<!-- EDIT{...} -->` HTML comment carrying the heading's
    // own title as JSON, used only by the wiki's own edit-section UI, not
    // rendered as visible content at all) is tracked as side-channel
    // renderer state rather than written through $renderer->doc during
    // this span, so it is NOT caught by the swap - out of scope, since
    // this affects only that invisible machine-readable comment, never
    // anything a reader actually sees.
    'a heading inside that same invalid <met tab> body does not leak its VISIBLE rendering into the Card (its own <h#> tag and section-wrapper div are both suppressed)',
    "<met card title=\"x\">\n<met tab id=\"bad\" label=\"Bad\">\n==== A heading ====\n</met>\n</met>",
    '<met-card title="x">',
    // DokuWiki's own headings always carry attributes (`<h2 class=...`);
    // the card's own fallback heading (`<h3>x</h3>`) is expected.
    ['<met-tab', '<h1 ', '<h2 ', '<h3 ', '<h4 ', 'class="level'],
);

echo "\nsyntax/flow.php <met card-section> - reuses the same (flow, stack) mode as <met-tab>/<met-text>/<met-project>, no new PHP dispatch code, and genuinely admits prose, lists, and nested met-components\n";

assertRenders(
    'a card-section containing an ordinary prose paragraph renders as a real <p>, not flattened/escaped',
    "<met card-section>\nPhysics-based QPE using polarimetric radars and commercial microwave links.\n</met>",
    '<met-card-section>
<p>
Physics-based QPE using polarimetric radars and commercial microwave links.',
    ['<pre'],
);

assertRenders(
    'a card-section containing a bulleted list renders as a real <ul>/<li> list, not flattened text',
    "<met card-section>\n  * Full exploitation of radar polarimetry\n  * Improved processing of CML data\n</met>",
    '<ul',
    ['<pre'],
);
assertRenders(
    'the same bulleted-list card-section really contains two real <li> items',
    "<met card-section>\n  * Full exploitation of radar polarimetry\n  * Improved processing of CML data\n</met>",
    '<li',
);

assertRenders(
    'a bold-only "heading-like" line inside a card-section does not get bad auto-paragraph wrapping - it renders as a real <strong>, still inside its own paragraph',
    "<met card-section>\n**Core Objectives:**\n</met>",
    "<met-card-section>\n<p>\n<strong>Core Objectives:",
    ['<pre'],
);

assertRenders(
    'a nested Figure inside a card-section renders correctly, alongside real prose - proving card-section\'s "flow" content model genuinely admits other met-components, not just text',
    "<met card-section>\nSee below.\n\n<met figure src=\"a.png\" caption=\"x\">\n</met>",
    '<met-card-section>
<p>
See below.',
);
assertRenders(
    'the nested Figure from the same card-section really renders as a real <met-figure>',
    "<met card-section>\nSee below.\n\n<met figure src=\"a.png\" caption=\"x\">\n</met>",
    '<met-figure src="a.png" caption="x">',
);

assertRenders(
    'the deep case: a card-grid with a card containing three card-sections (prose, a bold line, and a list) all render cleanly with no raw tag leakage',
    "<met card-grid sort=\"asc\" sort-by=\"start-date\" sort-type=\"date\">\n" .
        "<met card title=\"P1\" data-start-date=\"2025-07-28\">\n" .
        "<met card-section>\nProse.\n</met>\n" .
        "<met card-section>\n**Core Objectives:**\n</met>\n" .
        "<met card-section>\n  * One\n  * Two\n</met>\n" .
        "</met>\n</met>",
    '<met-card-grid sort="asc" sort-by="start-date" sort-type="date"><met-card title="P1" data-start-date="2025-07-28"><div slot="met-fallback" data-met-fallback-text><h3>P1</h3></div><met-card-section>
<p>
Prose.',
    ['<pre'],
);

assertRenders(
    'an unclosed card-section does not crash the parser - it simply runs to the end of its content',
    "<met card-section>\ntext, never closed",
    '<met-card-section>',
);

echo "\narbitrary safe data-* attributes on <met card> survive verbatim (generic pass-through, no card-specific PHP special-casing - see inc/component.php's own parseAttrs()/buildSafeAttrString())\n";

assertRenders(
    'an arbitrary data-start-date attribute on <met card> survives verbatim onto the rendered <met-card> tag - it is not a special Card prop, purely generic pass-through',
    '<met card title="x" data-start-date="2025-07-28">',
    'data-start-date="2025-07-28"',
    ['<pre'],
);

assertRenders(
    'a second, differently-named arbitrary data-* attribute (data-priority) also survives verbatim, proving this is genuinely generic and not a start-date-specific allowance',
    '<met card title="x" data-priority="10">',
    'data-priority="10"',
    ['<pre'],
);

assertRenders(
    'an unsafe href on <met card> is dropped, same as any other navigation-url attribute elsewhere in this plugin - no card-specific carve-out in the URL allowlist',
    '<met card title="x" href="javascript:alert(1)">',
    '<met-card title="x">',
    ['javascript:'],
);

echo "\nlegacy-cached-instruction compatibility: an upgraded DokuWiki install may still hold render instructions compiled by an OLDER build of this plugin, from before 'valid'/'suppressionStartedHere' existed in handle()'s own returned data at all (DokuWiki never recompiles a page's cached instructions just because the plugin changed) - render() must tolerate that missing data, not throw a TypeError calling beginRenderSuppression()/endRenderSuppression() with null, and not merely happen to avoid a crash while still emitting a PHP undefined-array-key warning\n";

require_once __DIR__ . '/syntax/flow.php';
require_once __DIR__ . '/syntax/leaf.php';
require_once __DIR__ . '/syntax/container.php';
require_once __DIR__ . '/syntax/rich.php';
require_once __DIR__ . '/syntax/inline.php';

/** Direct render() harness bypassing handle()/the Lexer entirely - the
 * only way to actually construct the exact legacy shape being tested
 * (a real cached instruction's $data array missing keys handle() always
 * populates today), since going through a real wiki-text parse can never
 * produce that shape with the CURRENT plugin build. Runs each call under
 * a custom error handler so a PHP warning/notice (e.g. an undefined
 * array key) fails the assertion exactly like a thrown TypeError would,
 * rather than passing silently just because nothing fatal happened. */
function assertRenderDirect(string $label, $plugin, array $calls, string $expectedDoc, string $seed = ''): void
{
    global $failures;

    $renderer = p_get_renderer('xhtml');
    $renderer->doc = $seed;

    $triggered = null;
    set_error_handler(function (int $errno, string $errstr) use (&$triggered): bool {
        $triggered = $errstr;
        return true;
    });

    try {
        foreach ($calls as $data) {
            $plugin->render('xhtml', $renderer, $data);
        }
    } catch (\Throwable $e) {
        restore_error_handler();
        $failures++;
        echo "  FAIL  $label\n";
        echo "        threw " . get_class($e) . ": " . $e->getMessage() . "\n";
        return;
    }
    restore_error_handler();

    if ($triggered !== null) {
        $failures++;
        echo "  FAIL  $label\n";
        echo "        triggered a PHP warning/notice: $triggered\n";
        return;
    }

    if ($renderer->doc === $expectedDoc) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n";
        echo "        expected: $expectedDoc\n";
        echo "        got: {$renderer->doc}\n";
    }
}

$flow = new syntax_plugin_metcomponents_flow();
$leaf = new syntax_plugin_metcomponents_leaf();
$container = new syntax_plugin_metcomponents_container();
$rich = new syntax_plugin_metcomponents_rich();
$inline = new syntax_plugin_metcomponents_inline();

assertRenderDirect(
    'flow.php::render() tolerates a legacy ENTER/EXIT pair missing "valid" AND "suppressionStartedHere" entirely (compiled before either field existed) - normalizes both to their legacy-compatible defaults (valid => true, suppressionStartedHere => false) and renders exactly as a current, explicitly-valid instruction would',
    $flow,
    [
        ['state' => DOKU_LEXER_ENTER, 'name' => 'tab', 'attrs' => 'id="a" label="A"'],
        ['state' => DOKU_LEXER_EXIT, 'name' => 'tab'],
    ],
    '<met-tab id="a" label="A"><h3 data-met-tab-fallback-heading><a href="#a">A</a></h3></met-tab>',
);

assertRenderDirect(
    'flow.php::render() tolerates a legacy invalid ENTER/EXIT pair that carries "valid" but predates "suppressionStartedHere" - normalizes the missing key to false and still suppresses this wrapper\'s own tag, without ever passing null into beginRenderSuppression()/endRenderSuppression() (both strictly typed bool)',
    $flow,
    [
        ['state' => DOKU_LEXER_ENTER, 'name' => 'tab', 'attrs' => 'id="bad" label="Bad"', 'valid' => false],
        ['state' => DOKU_LEXER_EXIT, 'name' => 'tab', 'valid' => false],
    ],
    'before',
    'before',
);

assertRenderDirect(
    'flow.php::render() current (non-legacy) invalid-flow suppression is unchanged by this fix: an ENTER/EXIT pair with valid=false and suppressionStartedHere=true still buffer-swaps $renderer->doc for the whole span and discards everything written inside it, restoring the pre-existing content afterward',
    $flow,
    [
        ['state' => DOKU_LEXER_ENTER, 'name' => 'tab', 'attrs' => 'id="bad" label="Bad"', 'valid' => false, 'suppressionStartedHere' => true],
        ['state' => DOKU_LEXER_EXIT, 'name' => 'tab', 'valid' => false, 'suppressionStartedHere' => true],
    ],
    'before',
    'before',
);

assertRenderDirect(
    'leaf.php::render() tolerates a legacy leaf instruction missing "valid" entirely - defaults to valid and renders exactly as a current, explicitly-valid instruction would',
    $leaf,
    [
        ['name' => 'figure', 'attrs' => 'src="a.png"'],
    ],
    '<met-figure src="a.png"><img slot="met-fallback" src="a.png" alt="" loading="lazy" decoding="async"></met-figure>',
);

assertRenderDirect(
    'leaf.php::render() current (non-legacy) invalid-leaf dropping is unchanged: an explicit valid=false instruction still renders nothing at all',
    $leaf,
    [
        ['name' => 'figure', 'attrs' => 'src="a.png"', 'valid' => false],
    ],
    '',
);

assertRenderDirect(
    'container.php::render() tolerates a legacy ENTER/EXIT pair missing "valid" entirely - defaults to valid and renders exactly as a current, explicitly-valid instruction would',
    $container,
    [
        ['state' => DOKU_LEXER_ENTER, 'name' => 'figure-grid', 'attrs' => 'columns="2"'],
        ['state' => DOKU_LEXER_EXIT, 'name' => 'figure-grid'],
    ],
    '<met-figure-grid columns="2"></met-figure-grid>',
);

assertRenderDirect(
    'container.php::render() current (non-legacy) invalid-container dropping is unchanged: an explicit valid=false ENTER/EXIT pair still renders neither the opening nor the closing tag',
    $container,
    [
        ['state' => DOKU_LEXER_ENTER, 'name' => 'figure-grid', 'attrs' => 'columns="2"', 'valid' => false],
        ['state' => DOKU_LEXER_EXIT, 'name' => 'figure-grid', 'valid' => false],
    ],
    '',
);

assertRenderDirect(
    'rich.php::render() tolerates a legacy rich instruction missing "valid" entirely - defaults to valid and renders exactly as a current, explicitly-valid instruction would',
    $rich,
    [
        ['name' => 'carousel-slide', 'attrs' => 'src="a.png"', 'body' => 'Caption text', 'valid' => true],
    ],
    '<met-carousel-slide src="a.png" caption="Caption text"><img slot="met-fallback" src="a.png" alt="Caption text" loading="lazy" decoding="async"><div slot="met-fallback" data-met-fallback-text><p>Caption text</p></div></met-carousel-slide>',
);
// The same legacy instruction, but with 'valid' actually absent - proves
// the default applies, not that this particular fixture happened to
// already carry it.
assertRenderDirect(
    'rich.php::render() legacy-missing "valid" case, confirmed with the key genuinely absent from the data array (not merely set to true)',
    $rich,
    [
        ['name' => 'carousel-slide', 'attrs' => 'src="a.png"', 'body' => 'Caption text'],
    ],
    '<met-carousel-slide src="a.png" caption="Caption text"><img slot="met-fallback" src="a.png" alt="Caption text" loading="lazy" decoding="async"><div slot="met-fallback" data-met-fallback-text><p>Caption text</p></div></met-carousel-slide>',
);

assertRenderDirect(
    'rich.php::render() current (non-legacy) invalid-rich dropping is unchanged: an explicit valid=false instruction still renders nothing at all',
    $rich,
    [
        ['name' => 'carousel-slide', 'attrs' => 'src="a.png"', 'body' => 'Caption text', 'valid' => false],
    ],
    '',
);

assertRenderDirect(
    'inline.php::render() tolerates a legacy cached Math instruction missing "valid" entirely - defaults to valid and renders exactly as a current, explicitly-valid instruction would',
    $inline,
    [
        ['name' => 'math', 'attrs' => 'tex="x^2"'],
    ],
    '<met-math tex="x^2"><span slot="met-fallback" data-met-fallback-text>x^2</span></met-math>',
);

assertRenderDirect(
    'inline.php::render() current (non-legacy) invalid-inline dropping is unchanged: an explicit valid=false instruction still renders nothing at all',
    $inline,
    [
        ['name' => 'math', 'attrs' => 'tex="x^2"', 'valid' => false],
    ],
    '',
);


echo "\nComposed <met table> (table-head/body/foot > table-row > table-cell) - syntax/container.php + syntax/cell.php\n";

/** Renders wikitext through the real DokuWiki parser to XHTML. */
function renderWiki(string $wikitext): string
{
    $info = [];
    return p_render('xhtml', p_get_instructions($wikitext), $info);
}

/** Collapses whitespace around tags and runs of whitespace, so assertions
 * can compare structure without caring about indentation. */
function normHtml(string $html): string
{
    return trim(preg_replace('/\s+/', ' ', preg_replace_callback('/>\s+|\s+</', static fn($m) => $m[0][0] === '>' ? '>' : '<', $html)));
}

/** The `<met-table>...</met-table>` fragment(s) of a rendered page. */
function tableFragment(string $html): string
{
    return preg_match('#<met-table\b.*?</met-table>#s', $html, $m) ? $m[0] : '';
}

/**
 * Structural validity of every <table> in `$html`, without a browser: every
 * tag is matched on a stack and checked against the HTML content model the
 * browser parser enforces (and would otherwise silently "repair" by
 * reparenting) - table children are only thead/tbody/tfoot/colgroup/
 * caption, sections hold only tr, tr holds only th/td - and nothing but
 * whitespace/comments may sit directly in those elements, and no <p> may
 * open inside table structure. Returns a list of problems (empty = valid).
 */
function tableStructureErrors(string $html): array
{
    $html = preg_replace('/<!--.*?-->/s', '', $html);
    $errors = [];
    $stack = [];
    $void = ['br', 'img', 'hr', 'input', 'col', 'meta', 'link', 'wbr'];
    $allowedChildren = [
        'table' => ['thead', 'tbody', 'tfoot', 'colgroup', 'caption'],
        'thead' => ['tr'], 'tbody' => ['tr'], 'tfoot' => ['tr'],
        'tr' => ['th', 'td'],
    ];
    $structural = ['table', 'thead', 'tbody', 'tfoot', 'tr'];
    $parts = preg_split('/(<\/?[a-zA-Z][a-zA-Z0-9-]*\b[^>]*>)/', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
    foreach ($parts as $part) {
        if ($part === '') {
            continue;
        }
        if (!preg_match('/^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b/', $part, $m)) {
            if (trim($part) !== '' && $stack !== [] && in_array(end($stack), $structural, true)) {
                $errors[] = 'text directly inside <' . end($stack) . '>: ' . trim($part);
            }
            continue;
        }
        $tag = strtolower($m[2]);
        if (in_array($tag, $void, true)) {
            continue;
        }
        if ($m[1] === '/') {
            $top = array_pop($stack);
            if ($top !== $tag) {
                $errors[] = "unbalanced </$tag> (open: " . ($top ?? 'none') . ')';
            }
            continue;
        }
        $parent = $stack === [] ? null : end($stack);
        if ($parent !== null && isset($allowedChildren[$parent]) && !in_array($tag, $allowedChildren[$parent], true)) {
            $errors[] = "<$tag> directly inside <$parent>";
        }
        if (in_array($tag, ['thead', 'tbody', 'tfoot', 'tr'], true) && !in_array($parent, ['table', 'thead', 'tbody', 'tfoot'], true)) {
            $errors[] = "<$tag> outside table structure";
        }
        if (in_array($tag, ['th', 'td'], true) && $parent !== 'tr') {
            $errors[] = "<$tag> outside a <tr>";
        }
        if ($tag === 'p' && array_intersect($stack, ['thead', 'tbody', 'tfoot', 'tr']) !== []) {
            $errors[] = '<p> inside table structure';
        }
        $stack[] = $tag;
    }
    if ($stack !== []) {
        $errors[] = 'unclosed: ' . implode(',', $stack);
    }
    return $errors;
}

/**
 * `$checkStructure` is false only for assertions about LEGACY DokuWiki
 * tables, whose markup is DokuWiki's own (older releases emit a bare <tr>
 * after </thead>, which browsers accept) - the structure check exists to
 * prove the composed output is valid, not to police DokuWiki's renderer.
 */
function assertHtml(string $label, string $html, array $contains = [], array $notContains = [], bool $checkStructure = true): void
{
    global $failures;
    $normalized = normHtml($html);
    $problems = [];
    foreach ($contains as $needle) {
        if (!str_contains($normalized, $needle)) {
            $problems[] = "missing: $needle";
        }
    }
    foreach ($notContains as $needle) {
        if (str_contains($normalized, $needle)) {
            $problems[] = "unexpected: $needle";
        }
    }
    if ($checkStructure) {
        $problems = array_merge($problems, tableStructureErrors($html));
    }
    if ($problems === []) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n";
        foreach ($problems as $problem) {
            echo "        $problem\n";
        }
        echo "        got: $normalized\n";
    }
}

assertHtml(
    'a simple two-column composed table compiles to exactly the native table the legacy syntax produces',
    renderWiki('<met table><met table-head><met table-row><met table-cell header scope="col">Name</met><met table-cell header scope="col">Value</met></met></met><met table-body><met table-row><met table-cell>Example</met><met table-cell>123</met></met></met></met>'),
    ['<met-table><div class="table"><table class="inline"><thead><tr><th scope="col">Name</th><th scope="col">Value</th></tr></thead><tbody><tr><td>Example</td><td>123</td></tr></tbody></table></div></met-table>'],
    ['<met-table-', '<met-table-row', '<p>'],
);

assertHtml(
    'table attributes reach the <met-table> host (existing attribute security still applies); header, body and footer sections render in order',
    renderWiki('<met table variant="grid" title="Table 1" caption="Totals" onclick="x()"><met table-head><met table-row><met table-cell header>H</met></met></met><met table-body><met table-row><met table-cell>b</met></met></met><met table-foot><met table-row><met table-cell>f</met></met></met></met>'),
    ['<met-table variant="grid" title="Table 1" caption="Totals">', '<thead><tr><th>H</th></tr></thead><tbody><tr><td>b</td></tr></tbody><tfoot><tr><td>f</td></tr></tfoot></table>'],
    ['onclick'],
);

assertHtml(
    'a table with only a body (no head, no foot) is valid',
    renderWiki('<met table><met table-body><met table-row><met table-cell>only</met></met></met></met>'),
    ['<table class="inline"><tbody><tr><td>only</td></tr></tbody></table>'],
    ['<thead>', '<tfoot>'],
);

assertHtml(
    'multiple header rows, multiple body rows, colspan, rowspan and explicit row/column header scopes are emitted natively',
    renderWiki('<met table>
<met table-head>
  <met table-row>
    <met table-cell header scope="col" rowspan="2">Scenario</met>
    <met table-cell header scope="colgroup" colspan="2">Group</met>
  </met>
  <met table-row>
    <met table-cell header scope="col">a</met>
    <met table-cell header scope="col">b</met>
  </met>
</met>
<met table-body>
  <met table-row>
    <met table-cell header scope="row">Run 1</met><met table-cell>1</met><met table-cell>2</met>
  </met>
  <met table-row>
    <met table-cell header scope="row">Run 2</met><met table-cell>3</met><met table-cell>4</met>
  </met>
</met>
</met>'),
    [
        '<th scope="col" rowspan="2">Scenario</th>',
        '<th scope="colgroup" colspan="2">Group</th>',
        '<tr><th scope="col">a</th><th scope="col">b</th></tr></thead>',
        '<tbody><tr><th scope="row">Run 1</th><td>1</td><td>2</td></tr><tr><th scope="row">Run 2</th><td>3</td><td>4</td></tr></tbody>',
    ],
    ['<p>'],
);

assertHtml(
    'cells keep real inline content: formatting, links, sub/superscript, inline LaTeX, <met math>, and escape markup characters',
    renderWiki('<met table><met table-body><met table-row>
<met table-cell>**bold** //italic// <sub>2</sub><sup>3</sup> [[https://example.com|link]]</met>
<met table-cell>$Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})$ and <met math tex="x^2"></met>
<met table-cell>a < b & c</met>
</met></met></met>'),
    [
        '<strong>bold</strong><em>italic</em><sub>2</sub><sup>3</sup><a href="https://example.com"',
        '>link</a></td>',
        '<met-math tex="Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})"><span slot="met-fallback" data-met-fallback-text>Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})</span></met-math>and<met-math tex="x^2"><span slot="met-fallback" data-met-fallback-text>x^2</span></met-math></td>',
        'a &lt; b &amp; c',
    ],
);

assertHtml(
    'cells have the same inline capabilities as captions: autolinked URLs, media, monospace, citations and cross-references (no block or raw HTML)',
    renderWiki('<met table><met table-body><met table-row>
<met table-cell>https://auto.example/x [[wiki:page|internal]] \'\'mono\'\' {{wiki:img.png?40|alt}}</met>
<met table-cell>see <met cite ref="smith2020" /> and <met xref target="fig1" /></met>
</met></met></met>'),
    [
        '<a href="https://auto.example/x" class="urlextern"',
        '>internal</a>',
        '<code>mono</code>',
        '<img src="',
        'alt="alt"',
        '<met-cite ref="smith2020"><a slot="met-fallback" href="#smith2020">smith2020</a></met-cite>',
        '<met-xref target="fig1"><a slot="met-fallback" href="#fig1">fig1</a></met-xref>',
    ],
    ['<p>', '<ul>'],
);

assertHtml(
    'cell text stays literal: no typography substitution of (c), quotes, apostrophes in LaTeX or smileys',
    renderWiki("<met table><met table-body><met table-row><met table-cell>(c)</met><met table-cell>\$f'(x)\$ and 3x4 and \"q\" 8-)</met></met></met></met>"),
    ['<td>(c)</td>', '<td><met-math tex="f&#039;(x)"><span slot="met-fallback" data-met-fallback-text>f&#039;(x)</span></met-math>and 3x4 and &quot;q&quot; 8-)</td>'],
    ['©', '×', '“', '’'],
);

assertHtml(
    'cell appearance: alignment becomes the DokuWiki alignment class, the rest a validated inline style',
    renderWiki('<met table><met table-body><met table-row><met table-cell align="right" valign="top" width="8rem" nowrap background="#eef" text-color="rgb(10, 20, 30)" colspan="1">v</met></met></met></met>'),
    ['<td class="rightalign" style="vertical-align:top;width:8rem;white-space:nowrap;background-color:#eef;color:rgb(10, 20, 30)">v</td>'],
    ['colspan'],
);

assertHtml(
    'cell attribute validation: invalid or unsafe values are dropped (with a developer comment), never emitted',
    renderWiki('<met table><met table-body><met table-row><met table-cell colspan="0" rowspan="abc" scope="row" align="middle" valign="up" width="ev il" background="red;background-image:url(x)" text-color="expression(1)" onclick="alert(1)" bogus="1">v</met></met></met></met>'),
    [
        '<td><!--',
        'invalid "colspan" ignored',
        'invalid "rowspan" ignored',
        '"scope" ignored (it is only valid together with "header")',
        'invalid "align" ignored',
        'invalid "valign" ignored',
        'invalid "width" ignored',
        'invalid "background" ignored',
        'invalid "text-color" ignored',
        'unknown attribute "bogus" ignored',
        '-->v</td>',
    ],
    ['style=', 'url(', 'onclick', 'alert', 'colspan="', 'rowspan="', ' scope='],
);

assertHtml(
    'a header cell rejects an invalid scope but keeps the th',
    renderWiki('<met table><met table-body><met table-row><met table-cell header scope="diagonal">v</met></met></met></met>'),
    ['<th><!--', 'invalid "scope" ignored', '-->v</th>'],
    [' scope='],
);

assertHtml(
    'indentation and newlines between composed tags produce no paragraphs and no stray text nodes',
    renderWiki("Before.\n\n<met table caption=\"c\">\n\n   <met table-body>\n\n      <met table-row>\n\n         <met table-cell>\n             one\n         </met>\n\n      </met>\n\n   </met>\n\n</met>\n\nAfter."),
    ['<p>Before.</p>', '<td>one</td>', '<p>After.</p>'],
    ['<p></p>'],
);

assertHtml(
    'a composed table works inside a <met tab> alongside prose',
    renderWiki("<met tabs><met tab id=\"a\" label=\"A\">\nIntro text.\n\n<met table caption=\"c\"><met table-body><met table-row><met table-cell>in tab</met></met></met></met>\n\nOutro text.\n</met></met>"),
    [
        '<met-tab id="a" label="A">',
        '<p>Intro text.</p><met-table caption="c"><div class="table"><table class="inline"><tbody><tr><td>in tab</td></tr></tbody></table></div></met-table><p>Outro text.</p></met-tab>',
    ],
);

assertHtml(
    'a composed table works inside <met text>',
    renderWiki('<met text justify><met table><met table-body><met table-row><met table-cell>in text</met></met></met></met></met>'),
    ['<met-text justify="true"><met-table><div class="table"><table class="inline"><tbody><tr><td>in text</td></tr></tbody></table></div></met-table></met-text>'],
);

assertHtml(
    'malformed: a row outside any section is discarded with a comment; the valid rows and the rest of the page survive',
    renderWiki("<met table>\n<met table-body><met table-row><met table-cell>ok</met></met></met>\n<met table-row><met table-cell>stray</met></met>\n</met>\n\nPage tail."),
    ['<tbody><tr><td>ok</td></tr></tbody>', '"met table-row" ignored: it is only allowed directly inside', '<p>Page tail.</p>'],
    ['stray'],
);

assertHtml(
    'malformed: a cell placed directly in a section is discarded with a comment',
    renderWiki("<met table><met table-body><met table-cell>loose</met><met table-row><met table-cell>ok</met></met></met></met>\n\nPage tail."),
    ['<tbody><!--', '"met table-cell" ignored', '<tr><td>ok</td></tr></tbody>', '<p>Page tail.</p>'],
    ['loose'],
);

assertHtml(
    'malformed: a section outside any table never emits table structure',
    renderWiki("<met table-body><met table-row><met table-cell>orphan</met></met></met>\n\nPage tail."),
    ['"met table-body" ignored', '<p>Page tail.</p>'],
    ['<tr', '<td', 'orphan', '<tbody'],
);

assertHtml(
    'malformed: a table with no table-body is replaced by a comment instead of half a table',
    renderWiki("<met table><met table-head><met table-row><met table-cell header>H</met></met></met></met>\n\nPage tail."),
    ['"met table" ignored: it needs at least one "met table-body"', '<p>Page tail.</p>'],
    ['<table', '<met-table', 'H'],
);

assertHtml(
    'malformed: stray prose inside the composed form is dropped with a comment, not rendered into the table',
    renderWiki("<met table><met table-body>hello <met table-row><met table-cell>a</met></met></met>\noops</met>\n\nPage tail."),
    ['<tbody><tr><td>a</td></tr><!--', 'text ignored directly inside "met table-body"', 'text ignored directly inside "met table"', '<p>Page tail.</p>'],
    ['hello', 'oops'],
);

assertHtml(
    'malformed: a table-part used inside a legacy DokuWiki-syntax table is rejected - the two forms cannot be mixed',
    renderWiki("<met table>\n^ A ^ B ^\n| 1 | 2 |\n<met table-body><met table-row><met table-cell>CELLTEXT</met></met></met>\n</met>\n\nPage tail."),
    ['<table class="inline">', '<th class="col0">A</th>', '"met table-body" ignored', 'cannot be mixed with DokuWiki table syntax', '<p>Page tail.</p>'],
    ['CELLTEXT'],
    false,
);

assertHtml(
    'malformed: a composed table inside a container that does not allow it is discarded whole',
    renderWiki("<met figure-grid><met table><met table-body><met table-row><met table-cell>z</met></met></met></met></met>\n\nPage tail."),
    ['<met-figure-grid>', '"met table" ignored', '<p>Page tail.</p>'],
    ['<table', '<td', 'z</'],
);

assertHtml(
    'malformed: a table part nested through an invalid unwrapped container (figure-grid inside a table-head) is still discarded - its rows must not validate against the more distant head and leak',
    renderWiki("<met table><met table-head><met figure-grid><met table-body><met table-row><met table-cell>LEAK</met></met></met></met></met><met table-body><met table-row><met table-cell>ok</met></met></met></met>\n\nPage tail."),
    ['<tbody><tr><td>ok</td></tr></tbody>', '<p>Page tail.</p>'],
    ['LEAK'],
);

// Unclosed constructs: DokuWiki emits no EXIT for them, so a scope that swaps
// the render buffer must be closed for it (action.php, PARSER_HANDLER_DONE) -
// otherwise everything rendered before it is lost.
assertHtml(
    'unclosed composed table: the page before it survives and the table is closed properly',
    renderWiki("Text before.\n\n<met table caption=\"c\"><met table-body><met table-row><met table-cell>ok</met></met></met>\n\nTrailing."),
    ['<p>Text before.</p>', '<tbody><tr><td>ok</td></tr></tbody></table></div></met-table>'],
);

assertHtml(
    'unclosed composed table without a body: the page before it survives and the table is replaced by a comment',
    renderWiki("Text before.\n\n<met table><met table-head><met table-row><met table-cell header>H</met></met></met>\n\nTrailing."),
    ['<p>Text before.</p>', '"met table" ignored: it needs at least one "met table-body"'],
    ['<table', '<met-table'],
);

assertHtml(
    'unclosed invalid table-row at page level: the page before it survives and the row is discarded',
    renderWiki("Text before.\n\n<met table-row><met table-cell>LEAK</met>\n\nTrailing text."),
    ['<p>Text before.</p>', '"met table-row" ignored'],
    ['LEAK', '<tr', '<td'],
);

assertHtml(
    'unclosed invalid flow wrapper under a card (an invalid <met tab>): the page before it survives',
    renderWiki("Text before.\n\n<met card><met tab id=\"a\" label=\"A\">\nLEAK text"),
    ['<p>Text before.</p>'],
    ['LEAK'],
    false,
);

assertHtml(
    'a bare table-cell (or table-row) at page level does not leak content or unbalance later markup',
    renderWiki("<met table-cell>x</met>\n\n<met table-row><met table-cell>y</met></met>\n\nPage tail."),
    ['<p>Page tail.</p>'],
    ['<td', '<tr', '>x<', '>y<'],
);

// Backward compatibility: native DokuWiki syntax is untouched.
assertHtml(
    'legacy native DokuWiki table syntax inside <met table> still renders exactly as before',
    renderWiki("<met table variant=\"academic\">\n^ Name ^ Value ^\n| Example | 123 |\n</met>"),
    ['<met-table variant="academic"><div class="table sectionedit1"><table class="inline">', '<th class="col0">Name</th>', '<td class="col0">Example</td>'],
    ['<met-table-', 'ignored'],
    false,
);

assertHtml(
    'legacy syntax with rowspan/colspan (^^ and :::) still renders',
    renderWiki("<met table>\n^ A ^ Group ^^\n^ ::: ^ x ^ y ^\n| r | 1 | 2 |\n</met>"),
    ['colspan="2"', 'rowspan="2"'],
    ['ignored'],
    false,
);

// The task's example, verbatim (single body row), then the full P4 table.
$specExample = <<<'WIKI'
<met table
    variant="modern"
    title="Table 1"
    caption="Simulated peak discharge..."
    width="800"
    align="center">

    <met table-head>
        <met table-row>
            <met table-cell header scope="col" rowspan="2">
                Scenario
            </met>
            <met table-cell header scope="colgroup" colspan="6">
                $Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})$
            </met>
            <met table-cell header scope="colgroup" colspan="6">
                Relative error (%)
            </met>
        </met>

        <met table-row>
            <met table-cell header scope="col">(a)</met>
            <met table-cell header scope="col">(b)</met>
            <met table-cell header scope="col">(c)</met>
            <met table-cell header scope="col">(d)</met>
            <met table-cell header scope="col">(e)</met>
            <met table-cell header scope="col">(f)</met>
            <met table-cell header scope="col">(a)</met>
            <met table-cell header scope="col">(b)</met>
            <met table-cell header scope="col">(c)</met>
            <met table-cell header scope="col">(d)</met>
            <met table-cell header scope="col">(e)</met>
            <met table-cell header scope="col">(f)</met>
        </met>
    </met>

    <met table-body>
        <met table-row>
            <met table-cell header scope="row">Sentinel-1 DA</met>
            <met table-cell>969</met>
            <met table-cell>122</met>
            <met table-cell>425</met>
            <met table-cell>125</met>
            <met table-cell>420</met>
            <met table-cell>300</met>
            <met table-cell>3.1</met>
            <met table-cell>39</met>
            <met table-cell>29</met>
            <met table-cell>8.3</met>
            <met table-cell>30</met>
            <met table-cell>43</met>
        </met>
    </met>
</met>
WIKI;
$specHtml = renderWiki($specExample);
assertHtml(
    'the task\'s example works exactly as written: grouped LaTeX headers, 12 sub-columns, a row header and 12 values',
    $specHtml,
    [
        '<met-table variant="modern" title="Table 1" caption="Simulated peak discharge..." width="800" align="center">',
        '<th scope="col" rowspan="2">Scenario</th>',
        '<th scope="colgroup" colspan="6"><met-math tex="Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})"><span slot="met-fallback" data-met-fallback-text>Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})</span></met-math></th>',
        '<th scope="colgroup" colspan="6">Relative error (%)</th>',
        '<th scope="row">Sentinel-1 DA</th><td>969</td><td>122</td><td>425</td><td>125</td><td>420</td><td>300</td><td>3.1</td><td>39</td><td>29</td><td>8.3</td><td>30</td><td>43</td>',
    ],
    ['<p>', 'ignored'],
);
if (preg_match_all('/<th[ >]/', $specHtml) === 16 && preg_match_all('/<td[ >]/', $specHtml) === 12) {
    echo "  PASS  the example yields 16 header cells and 12 data cells\n";
} else {
    $failures++;
    echo "  FAIL  the example yields 16 header cells and 12 data cells\n";
}

// Full P4 scientific table (three scenarios x twelve values), composed.
$p4Rows = [
    ['Sentinel-1 DA', ['969', '122', '425', '125', '420', '300'], ['3.1', '39', '29', '8.3', '30', '43']],
    ['ESA CCI DA', ['1015', '142', '460', '130', '450', '320'], ['1.5', '29', '23', '4.1', '25', '39']],
    ['ParFlow/CLM-OL', ['949', '77', '392', '76', '380', '225'], ['5.1', '61', '34', '36', '36', '51']],
];
$letters = ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)'];
$p4Caption = 'Peak discharge $Q_\mathrm{peak}$ and its relative error for the six evaluated events (a)–(f).<br>Relative error is $|Q_\mathrm{sim}-Q_\mathrm{obs}|/Q_\mathrm{obs}\times 100$, where the observed peak comes from the gauge record.<br>DA: data assimilation; OL: open loop.';
// Must stay identical to P4_TABLE in src/components/table/tableExamples.ts
// (tableExamples.test.ts compares that module's output to the golden file).
$p4 = '<met table title="Table 1." caption="' . $p4Caption . '" column-align="left right right right right right right right right right right right right">'
    . '<met table-head><met table-row>'
    . '<met table-cell header scope="col" rowspan="2">Scenario</met>'
    . '<met table-cell header scope="colgroup" colspan="6">$Q_{\mathrm{peak}}\;(\mathrm{m}^{3}\,\mathrm{s}^{-1})$</met>'
    . '<met table-cell header scope="colgroup" colspan="6">Relative error (%)</met></met><met table-row>';
foreach ([...$letters, ...$letters] as $letter) {
    $p4 .= '<met table-cell header scope="col">' . $letter . '</met>';
}
$p4 .= '</met></met><met table-body>';
foreach ($p4Rows as [$scenario, $q, $err]) {
    $p4 .= '<met table-row><met table-cell header scope="row">' . $scenario . '</met>';
    foreach ([...$q, ...$err] as $value) {
        $p4 .= '<met table-cell>' . $value . '</met>';
    }
    $p4 .= '</met>';
}
$p4 .= '</met></met>';
$p4Html = renderWiki($p4);
assertHtml(
    'the full P4 scientific table (3 scenarios x 12 values) compiles to valid native table HTML',
    $p4Html,
    ['</tr><tr><th scope="row">ESA CCI DA</th><td>1015</td>', '<td>39</td></tr><tr><th scope="row">ParFlow/CLM-OL</th>'],
    ['<p>', 'ignored'],
);

// The runtime config is inlined into the page head as data (no extra
// request before components can render), and must stay inert inside the
// inline <script> whatever the admin's JSON contains.
echo "\naction.php runtime config inlining\n";
$injectHead = static function (): string {
    $data = ['script' => [], 'style' => []];
    $event = new \dokuwiki\Extension\Event('TPL_METAHEADER_OUTPUT', $data);
    plugin_load('action', 'metcomponents')->injectAssets($event);
    return implode("\n", array_map(static fn($s) => $s['_data'] ?? '', $event->data['script']));
};
$configFile = DOKU_INC . 'conf/metcomponents.json';
$configBackup = is_file($configFile) ? file_get_contents($configFile) : null;
try {
    @unlink($configFile);
    $head = $injectHead();
    if (strpos($head, '__MET_COMPONENTS_CONFIG') === false) {
        echo "  PASS  no config file: no config global, so components never wait on one\n";
    } else {
        $failures++;
        echo "  FAIL  no config file: no config global, so components never wait on one\n";
    }
    file_put_contents($configFile, '{"theme":{"colors":{"accent":"</script><script>alert(1)</script>"}},"components":{}}');
    $head = $injectHead();
    $expected = 'window.__MET_COMPONENTS_CONFIG__ = {"theme":{"colors":{"accent":"\u003C/script\u003E\u003Cscript\u003Ealert(1)\u003C/script\u003E"}},"components":{}};';
    if (strpos($head, $expected) !== false && stripos($head, '</script') === false && strpos($head, 'ajax.php') === false) {
        echo "  PASS  a config file is inlined as inert JSON data, with no config request\n";
    } else {
        $failures++;
        echo "  FAIL  a config file is inlined as inert JSON data, with no config request\n$head\n";
    }
    $tabsStrip = static function (): bool {
        $data = ['script' => [], 'style' => [], 'link' => [], 'noscript' => []];
        $event = new \dokuwiki\Extension\Event('TPL_METAHEADER_OUTPUT', $data);
        plugin_load('action', 'metcomponents')->injectAssets($event);
        // The strip is switched off by the noscript rules as a plain style.
        return !in_array(true, array_map(static fn(array $style): bool => str_contains($style['_data'] ?? '', 'met-tabs[data-met-preview] > *'), $event->data['style']), true);
    };
    file_put_contents($configFile, '{"components":{"tabs":{"variant":"soft","density":"auto","activation":"manual"}}}');
    $softStrip = $tabsStrip();
    file_put_contents($configFile, '{"components":{"tabs":{"variant":"legacy"}}}');
    $legacyStrip = $tabsStrip();
    if ($softStrip && !$legacyStrip) {
        echo "  PASS  a site default tab layout the strip does not reproduce switches the pre-upgrade strip off\n";
    } else {
        $failures++;
        echo "  FAIL  a site default tab layout the strip does not reproduce switches the pre-upgrade strip off\n";
    }
    // Still the "legacy" config: the tabs rules are now also a plain style.
    $data = ['script' => [], 'style' => [], 'link' => [], 'noscript' => []];
    $event = new \dokuwiki\Extension\Event('TPL_METAHEADER_OUTPUT', $data);
    plugin_load('action', 'metcomponents')->injectAssets($event);
    $noscriptCss = implode("\n", array_map(static fn(array $n): string => $n['_data'] ?? '', $event->data['noscript']));
    $styleCss = implode("\n", array_map(static fn(array $n): string => $n['_data'] ?? '', $event->data['style']));
    if (str_contains($noscriptCss, ':root met-card > [data-met-fallback-text]')
        && str_contains($noscriptCss, 'met-tabs[data-met-preview] > *')
        && !str_contains($noscriptCss, '/*')
        && !str_contains($styleCss, ':root met-card > [data-met-fallback-text]')) {
        echo "  PASS  the fallback text's no-JS styles are only ever inside <noscript> (comments stripped), never in the plain-style copy of the tabs rules\n";
    } else {
        $failures++;
        echo "  FAIL  the fallback text's no-JS styles are only ever inside <noscript> (comments stripped), never in the plain-style copy of the tabs rules\n";
    }
    file_put_contents($configFile, '{not json');
    if (strpos($injectHead(), '__MET_COMPONENTS_CONFIG') === false) {
        echo "  PASS  a malformed config file is not emitted\n";
    } else {
        $failures++;
        echo "  FAIL  a malformed config file is not emitted\n";
    }
} finally {
    if ($configBackup === null) {
        @unlink($configFile);
    } else {
        file_put_contents($configFile, $configBackup);
    }
}

// Page-level CSS: one cacheable, cache-busted <link> to the built bundle,
// or - without a build - the source files inlined in cascade order.
echo "\naction.php stylesheet delivery\n";
$injectAll = static function (): array {
    $data = ['script' => [], 'style' => [], 'link' => []];
    $event = new \dokuwiki\Extension\Event('TPL_METAHEADER_OUTPUT', $data);
    plugin_load('action', 'metcomponents')->injectAssets($event);
    return $event->data;
};
$cssBundle = DOKU_PLUGIN . 'metcomponents/dist/met-components.css';
$cssBundleBackup = is_file($cssBundle) ? file_get_contents($cssBundle) : null;
try {
    @unlink($cssBundle);
    $head = $injectAll();
    $inline = implode("\n", array_column($head['style'], '_data'));
    $styleLinks = array_filter($head['link'], static fn(array $link): bool => ($link['rel'] ?? '') !== 'modulepreload');
    if (count($head['style']) === 10 && strpos($inline, ':where(:root)') < strpos($inline, 'met-tabs') && strpos($inline, 'met-tabs') < strpos($inline, 'met-hero') && strpos($inline, 'met-hero') < strpos($inline, 'met-card-section') && $styleLinks === []) {
        echo "  PASS  without a built bundle, the ten source stylesheets (tokens first) are inlined in cascade order\n";
    } else {
        $failures++;
        echo "  FAIL  without a built bundle, the ten source stylesheets (tokens first) are inlined in cascade order\n";
    }
    @mkdir(dirname($cssBundle), 0777, true);
    file_put_contents($cssBundle, 'met-tabs{display:block}');
    $head = $injectAll();
    $href = $head['link'][0]['href'] ?? '';
    if (count($head['style']) === 1 && ($head['link'][0]['rel'] ?? '') === 'preload'
        && ($head['link'][0]['as'] ?? '') === 'style'
        && preg_match('#/lib/plugins/metcomponents/dist/met-components\.css\?v=[0-9a-f]+(-\d+)?$#', $href) === 1
        && $head['style'][0]['_data'] === '@import url("' . $href . '");') {
        echo "  PASS  with a built bundle, one preloaded, versioned stylesheet import replaces all inline CSS\n";
    } else {
        $failures++;
        echo "  FAIL  with a built bundle, one preloaded, versioned stylesheet import replaces all inline CSS\n";
    }
    // Per page: only the core sheets and those of the components the page
    // renders (its recorded tags), each a hashed file, in cascade order.
    global $ID, $INFO, $ACT, $JSINFO;
    $cssMap = DOKU_PLUGIN . 'metcomponents/dist/css-map.json';
    $cssMapBackup = is_file($cssMap) ? file_get_contents($cssMap) : null;
    file_put_contents($cssMap, json_encode(['sheets' => [
        ['file' => 'tokens.css', 'href' => 'chunks/met-css-tokens-aa.css', 'tags' => null],
        ['file' => 'fallback.css', 'href' => 'chunks/met-css-fallback-bb.css', 'tags' => null],
        ['file' => 'project.css', 'href' => 'chunks/met-css-project-cc.css', 'tags' => ['met-project']],
        ['file' => 'table.css', 'href' => 'chunks/met-css-table-dd.css', 'tags' => ['met-table']],
    ]]));
    try {
        $ID = 'metcomponents_css_test';
        $ACT = 'show';
        p_set_metadata($ID, ['plugin_metcomponents' => ['tags' => ['met-table' => true, 'met-figure' => true]]]);
        $head = $injectAll();
        $imports = implode('', array_column($head['style'], '_data'));
        $preloads = array_column(array_filter($head['link'], static fn(array $l): bool => ($l['rel'] ?? '') === 'preload'), 'href');
        if (count($head['style']) === 1
            && preg_match_all('#@import url\("[^"]*/dist/chunks/met-css-(\w+)-\w+\.css"\);#', $imports, $m) === 3
            && $m[1] === ['tokens', 'fallback', 'table']
            && count($preloads) === 3) {
            echo "  PASS  a page loads only the core stylesheets and those of the components it renders\n";
        } else {
            $failures++;
            echo "  FAIL  a page loads only the core stylesheets and those of the components it renders: $imports\n";
        }
        $deferred = array_column(array_filter($head['link'], static fn(array $l): bool => ($l['media'] ?? '') === 'print'), 'href');
        if (count($deferred) === 1 && str_contains($deferred[0], 'met-css-project-')) {
            echo "  PASS  the other component sheets still load, without blocking rendering\n";
        } else {
            $failures++;
            echo "  FAIL  the other component sheets still load, without blocking rendering\n";
        }
        // An included page's components count as the page's own.
        p_set_metadata('metcomponents_css_included', ['plugin_metcomponents' => ['tags' => ['met-project' => true]]]);
        p_set_metadata($ID, ['plugin_include' => ['pages' => [['id' => 'metcomponents_css_included']]]]);
        $head = $injectAll();
        $imports = implode('', array_column($head['style'], '_data'));
        if (str_contains($imports, 'met-css-project-') && str_contains($imports, 'met-css-table-')) {
            echo "  PASS  components of an included page get their stylesheets up front\n";
        } else {
            $failures++;
            echo "  FAIL  components of an included page get their stylesheets up front: $imports\n";
        }
        p_set_metadata($ID, ['plugin_include' => null]);
        p_set_metadata('metcomponents_css_included', ['plugin_metcomponents' => null]);
        $ACT = 'edit';
        $head = $injectAll();
        if (str_contains(implode('', array_column($head['style'], '_data')), 'met-components.css')) {
            echo "  PASS  without a page's component list, the full bundle is loaded\n";
        } else {
            $failures++;
            echo "  FAIL  without a page's component list, the full bundle is loaded\n";
        }
    } finally {
        p_set_metadata($ID, ['plugin_metcomponents' => null]);
        if ($cssMapBackup === null) {
            @unlink($cssMap);
        } else {
            file_put_contents($cssMap, $cssMapBackup);
        }
    }

    // Rendered by the real tpl_metaheaders(): the bundle must stay after
    // lib/exe/css.php and in the style group (after other plugins' links
    // and scripts), where the inline stylesheets it replaces were.
    $ID = 'wiki:syntax';
    $ACT = 'show';
    $INFO = pageinfo();
    ob_start();
    tpl_metaheaders(true);
    $html = (string) ob_get_clean();
    $cssPhp = strpos($html, 'lib/exe/css.php');
    $preload = strpos($html, 'rel="preload"');
    $lastScript = strrpos($html, '</script>');
    $import = strpos($html, '@import url(');
    if ($cssPhp !== false && $preload !== false && $import !== false && $lastScript !== false
        && $cssPhp < $preload && $lastScript < $import) {
        echo "  PASS  the real <head> keeps the bundle after css.php and in the style group\n";
    } else {
        $failures++;
        echo "  FAIL  the real <head> keeps the bundle after css.php and in the style group\n";
    }
} finally {
    if ($cssBundleBackup === null) {
        @unlink($cssBundle);
    } else {
        file_put_contents($cssBundle, $cssBundleBackup);
    }
}

// Only URLs that name their exact bytes may be cached as immutable. The
// loader and the stylesheet keep fixed file names (the server ignores
// their ?v= query), so an old ?v= URL returns new bytes after a deploy.
echo "\n.htaccess cache rules\n";
$htaccess = (string) file_get_contents(DOKU_PLUGIN . 'metcomponents/.htaccess');
preg_match_all('#<(If|ElseIf) "([^"]+)">\s*Header set Cache-Control "([^"]+)"#', $htaccess, $cacheRules, PREG_SET_ORDER);
$immutableFixedName = false;
$fixedNameRevalidated = false;
foreach ($cacheRules as [, , $condition, $value]) {
    if (str_contains($condition, 'met-components')) {
        $immutableFixedName = $immutableFixedName || str_contains($value, 'immutable') || str_contains($value, 'max-age=3');
        $fixedNameRevalidated = $fixedNameRevalidated || $value === 'no-cache';
    }
}
$chunksImmutable = (bool) array_filter($cacheRules, static fn(array $rule): bool => str_contains($rule[2], '(chunks|mathjax-fonts)') && str_contains($rule[3], 'immutable'));
if ($chunksImmutable && $fixedNameRevalidated && !$immutableFixedName) {
    echo "  PASS  content-hashed chunks are immutable; the fixed-name loader and stylesheet are revalidated\n";
} else {
    $failures++;
    echo "  FAIL  content-hashed chunks are immutable; the fixed-name loader and stylesheet are revalidated\n";
}

echo "\ncomponent metadata, module preloads and content-hashed versions\n";
$metadataOf = static function (string $wikitext): array {
    $renderer = new Doku_Renderer_metadata();
    $renderer->meta = [];
    $renderer->persistent = [];
    foreach (p_get_instructions($wikitext) as $instruction) {
        call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
    }
    return $renderer->meta['plugin_metcomponents']['tags'] ?? [];
};
$tags = $metadataOf("<met tabs>\n<met tab id=\"a\" label=\"A\">\n<met figure src=\"a.png\">\n\n</met>\n<met tab id=\"b\" label=\"B\">\nx <met math tex=\"x\"> y\n</met>\n</met>\n\n<met table><met table-body><met table-row><met table-cell>c</met></met></met></met>");
ksort($tags);
if (array_keys($tags) === ['met-figure', 'met-math', 'met-tab', 'met-table', 'met-tabs']) {
    echo "  PASS  the page metadata records every custom element the page renders, and no native table parts\n";
} else {
    $failures++;
    echo '  FAIL  the page metadata records every custom element the page renders, and no native table parts: ' . json_encode($tags) . "\n";
}

echo "\ndelimited math (syntax/mathdelim.php)\n";
$fallback = static fn(string $tex): string => '<span slot="met-fallback" data-met-fallback-text>' . $tex . '</span>';
$delimited = renderWiki('<met text>
Energy $E=mc^2$ costs $5 and $10; a \$3 fee. Display $$\int f$$, \(a\) and \[b\] and \begin{align}a&=b\end{align} end.

<code>$y$ stays code</code>
</met>

Top-level $x^2$ is left to any other math plugin.');
foreach ([
    'inline $…$ inside component content becomes <met-math>' => '<met-math tex="E=mc^2">' . $fallback('E=mc^2') . '</met-math>',
    'prices stay text' => 'costs $5 and $10; a \$3 fee.',
    '$$…$$ is display math' => '<met-math tex="\int f" display="">' . $fallback('\int f') . '</met-math>',
    '\(…\) is inline math' => '<met-math tex="a">' . $fallback('a') . '</met-math>',
    '\[…\] is display math' => '<met-math tex="b" display="">',
    'a display environment keeps its own TeX' => '<met-math tex="\begin{align}a&amp;=b\end{align}" display="">',
    'code keeps its dollars' => '$y$ stays code',
    'outside component content the match is written back escaped, as a site math plugin expects' => 'Top-level $x^2$ is left',
] as $label => $expected) {
    if (str_contains($delimited, $expected)) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n        expected to contain: $expected\n        got: $delimited\n";
    }
}
if (substr_count($delimited, '<met-math') === 5) {
    echo "  PASS  nothing else becomes math\n";
} else {
    $failures++;
    echo "  FAIL  nothing else becomes math: " . substr_count($delimited, '<met-math') . " <met-math> elements\n";
}
$tags = $metadataOf('Top-level $x$ only.');
$tagsInside = $metadataOf('<met text>Inside $x$.</met>');
if (!isset($tags['met-math']) && isset($tagsInside['met-math'])) {
    echo "  PASS  the page metadata records met-math only for delimited math that renders as one\n";
} else {
    $failures++;
    echo '  FAIL  the page metadata records met-math only for delimited math that renders as one: ' . json_encode([$tags, $tagsInside]) . "\n";
}
$mathdelim = plugin_load('syntax', 'metcomponents_mathdelim');
$confProperty = new ReflectionProperty($mathdelim, 'conf');
$confProperty->setAccessible(true);
$savedConf = $confProperty->getValue($mathdelim);
$confProperty->setValue($mathdelim, ['math_delimiters' => 'everywhere'] + (array) $savedConf);
try {
    $everywhere = renderWiki('Top-level $x^2$ too.');
} finally {
    $confProperty->setValue($mathdelim, $savedConf);
}
if (str_contains($everywhere, '<met-math tex="x^2">')) {
    echo "  PASS  math_delimiters=everywhere renders top-level delimited math as <met-math> too\n";
} else {
    $failures++;
    echo "  FAIL  math_delimiters=everywhere renders top-level delimited math as <met-math> too\n        got: $everywhere\n";
}

// math_delimiters=off also reaches the browser scanner, through a head meta.
$action = plugin_load('action', 'metcomponents');
$actionConf = new ReflectionProperty($action, 'conf');
$actionConf->setAccessible(true);
$savedActionConf = $actionConf->getValue($action);
$metaFor = static function (string $scope) use ($action, $actionConf, $savedActionConf): bool {
    $actionConf->setValue($action, ['math_delimiters' => $scope] + (array) $savedActionConf);
    try {
        $data = ['script' => [], 'style' => [], 'meta' => []];
        $event = new \dokuwiki\Extension\Event('TPL_METAHEADER_OUTPUT', $data);
        $action->injectAssets($event);
        foreach ($event->data['meta'] ?? [] as $meta) {
            if (($meta['name'] ?? '') === 'met-math-delimiters' && ($meta['content'] ?? '') === 'off') {
                return true;
            }
        }
        return false;
    } finally {
        $actionConf->setValue($action, $savedActionConf);
    }
};
if ($metaFor('off') && !$metaFor('components') && !$metaFor('everywhere')) {
    echo "  PASS  math_delimiters=off writes the met-math-delimiters meta the browser scanner honors (and only then)\n";
} else {
    $failures++;
    echo "  FAIL  math_delimiters=off writes the met-math-delimiters meta the browser scanner honors (and only then)\n";
}

echo "\nstructured data (JSON-LD) and first-image priority\n";
$recordedOf = static function (string $wikitext): array {
    $renderer = new Doku_Renderer_metadata();
    $renderer->meta = [];
    $renderer->persistent = [];
    foreach (p_get_instructions($wikitext) as $instruction) {
        call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
    }
    return $renderer->meta['plugin_metcomponents'] ?? [];
};
$recorded = $recordedOf(
    "<met figure src=\"/wiki/media/radar.png\" title=\"Figure 1\" caption=\"Radar <b>loop</b>\" intrinsic-width=\"800\" intrinsic-height=\"400\">\n\n"
    . "<met figure src=\"javascript:alert(1)\" caption=\"x\">\n\n"
    . "<met bibliography>\n<met reference id=\"k\" authors=\"Kötsche, A.; Maahn, M.\" year=\"2026\" publication-title=\"Snow in turbulence\" container-title=\"ACP\" volume=\"26\" pages=\"1-2\" doi=\"https://doi.org/10.5194/acp-26-3277-2026\">\nBody.\n</met>\n<met reference id=\"n\">\nNo metadata at all.\n</met>\n</met>"
);
$jsonLd = metcomponents_component_manifest::structuredData(
    $recorded,
    'https://wiki.example/doku.php?id=p',
    'CORSIPP',
    'Snowfall in complex terrain.',
    static fn(string $src): ?string => str_starts_with($src, '/') ? 'https://wiki.example' . $src : null,
);
$image = $jsonLd['image'][0] ?? [];
$citation = $jsonLd['citation'][0] ?? [];
$expectations = [
    'a page with figures and references gets a schema.org WebPage' => ($jsonLd['@type'] ?? null) === 'WebPage' && ($jsonLd['name'] ?? null) === 'CORSIPP',
    'a figure becomes an ImageObject with an absolute URL, plain-text caption and its size' => ($image['contentUrl'] ?? null) === 'https://wiki.example/wiki/media/radar.png' && ($image['caption'] ?? null) === 'Radar loop' && ($image['width'] ?? null) === 800,
    'an unsafe image URL is never recorded' => count($jsonLd['image'] ?? []) === 1,
    'a reference becomes a ScholarlyArticle with authors, year, journal volume and a normalized DOI' => ($citation['@type'] ?? null) === 'ScholarlyArticle'
        && ($citation['author'][1]['name'] ?? null) === 'Maahn, M.'
        && ($citation['datePublished'] ?? null) === '2026'
        && ($citation['isPartOf']['isPartOf']['name'] ?? null) === 'ACP'
        && ($citation['identifier']['value'] ?? null) === '10.5194/acp-26-3277-2026'
        && ($citation['sameAs'] ?? null) === 'https://doi.org/10.5194/acp-26-3277-2026',
    'a reference with no identifying metadata is left out' => count($jsonLd['citation'] ?? []) === 1,
    'authors carry structured family and given names' => ($citation['author'][0]['familyName'] ?? null) === 'Kötsche' && ($citation['author'][0]['givenName'] ?? null) === 'A.',
    'a page range gives pageStart and pageEnd' => ($citation['pageStart'] ?? null) === '1' && ($citation['pageEnd'] ?? null) === '2',
    'a metadata-only reference gets its entry text in the page HTML' => str_contains(
        renderWiki("<met bibliography>\n<met reference id=\"v\" authors=\"von Terzi, L.; Kneifel, S.\" year=\"2022\" publication-title=\"Ice <b>processes</b>\" container-title=\"ACP\" volume=\"22\" pages=\"1–2\" doi=\"10.5194/acp-22-11795-2022\">\n</met>\n</met>"),
        '<p data-met-reference-generated slot="met-generated">von Terzi, L., S. Kneifel, 2022: Ice &lt;b&gt;processes&lt;/b&gt;, <i>ACP</i>, 22, 1–2, <a class="urlextern" href="https://doi.org/10.5194/acp-22-11795-2022">https://doi.org/10.5194/acp-22-11795-2022</a>.</p></met-reference>',
    ),
    'generated source retains authored markup and adds selected server content' => (static function (): bool {
        $html = renderWiki("<met bibliography content-source=\"generated\" author-style=\"meteo\">\n<met reference id=\"chen\" authors=\"Chen, J.-Y.; Trömel, S.; Ryzhkov, A.; Simmer, C.\" year=\"2021\" publication-title=\"Assessing C-band radar\" doi=\"10.1175/JHM-D-20-0299.1\">\nAuthored //reference//.\n</met>\n</met>");
        return str_contains($html, 'data-met-reference-display="generated"')
            && str_contains($html, 'Authored <em>reference</em>.')
            && str_contains($html, '<p data-met-reference-generated slot="met-generated">Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing C-band radar, <a class="urlextern" href="https://doi.org/10.1175/JHM-D-20-0299.1">https://doi.org/10.1175/JHM-D-20-0299.1</a>.</p>');
    })(),
    'reference source and author-style override bibliography defaults' => (static function (): bool {
        $html = renderWiki("<met bibliography content-source=\"generated\" author-style=\"initials-first\">\n<met reference id=\"manual\" content-source=\"manual\" authors=\"Chen, J.-Y.; Trömel, S.\" year=\"2021\">\nWritten.\n</met>\n<met reference id=\"styled\" author-style=\"surname-first\" authors=\"Chen, J.-Y.; Trömel, S.\" year=\"2021\">\n</met>\n</met>");
        return str_contains($html, 'content-source="manual"')
            && str_contains($html, 'Written.')
            && substr_count($html, 'data-met-reference-generated') === 1
            && str_contains($html, '<p data-met-reference-generated slot="met-generated">Chen, J.-Y., Trömel, S., 2021.</p>');
    })(),
    'all generated author styles preserve order and Unicode names' => (static function (): bool {
        $attrs = ['authors' => 'van der Waals, María-José Anne; O’Neill-Smith, Élodie, Jr.; World Meteorological Organization', 'year' => '2021'];
        $expected = [
            'meteo' => 'van der Waals, M.-J. A., É. O’Neill-Smith, Jr., World Meteorological Organization, 2021.',
            'surname-first' => 'van der Waals, M.-J. A., O’Neill-Smith, É., Jr., World Meteorological Organization, 2021.',
            'initials-first' => 'M.-J. A. van der Waals, É. O’Neill-Smith, Jr., World Meteorological Organization, 2021.',
            'full-name' => 'María-José Anne van der Waals, Élodie O’Neill-Smith, Jr., World Meteorological Organization, 2021.',
        ];
        foreach ($expected as $style => $text) {
            if (!str_contains(metcomponents_component_manifest::referenceFallbackHtml($attrs, $style), $text)) {
                return false;
            }
        }
        return true;
    })(),
    'compact initials survive every generated author style' => (static function (): bool {
        $attrs = ['authors' => 'Grabowski, W.W.; Morrison, H.'];
        $expected = [
            'meteo' => 'Grabowski, W.W., H. Morrison.',
            'surname-first' => 'Grabowski, W.W., Morrison, H.',
            'initials-first' => 'W.W. Grabowski, H. Morrison.',
            'full-name' => 'W.W. Grabowski, H. Morrison.',
        ];
        foreach ($expected as $style => $text) {
            if (!str_contains(metcomponents_component_manifest::referenceFallbackHtml($attrs, $style), $text)) {
                return false;
            }
        }
        return true;
    })(),
    'issue-only metadata cannot replace authored reference content' => (static function (): bool {
        $html = renderWiki("<met bibliography content-source=\"generated\">\n<met reference id=\"issue-only\" issue=\"10\">\nAuthored.\n</met>\n</met>");
        return str_contains($html, 'Authored.')
            && !str_contains($html, 'data-met-reference-display="generated"')
            && !str_contains($html, 'data-met-reference-generated');
    })(),
    'an authored reference body is never replaced' => !str_contains(
        renderWiki("<met bibliography>\n<met reference id=\"k\" year=\"2026\" doi=\"10.1/x\">\nAuthored.\n</met>\n</met>"),
        'class="urlextern" href="https://doi.org/10.1/x"',
    ),
    'a DOI reference is identified by its DOI URL' => ($citation['@id'] ?? null) === 'https://doi.org/10.5194/acp-26-3277-2026',
    'an issue nests as Periodical > PublicationVolume > PublicationIssue' => (metcomponents_component_manifest::structuredData(
        ['references' => [['publication-title' => 'T', 'container-title' => 'J', 'volume' => '26', 'issue' => '4']]],
        'u', 't', 'd', static fn($s) => $s,
    )['citation'][0]['isPartOf'] ?? null) === ['@type' => 'PublicationIssue', 'issueNumber' => '4', 'isPartOf' => ['@type' => 'PublicationVolume', 'volumeNumber' => '26', 'isPartOf' => ['@type' => 'Periodical', 'name' => 'J']]],
    'a multi-reference citation gets one fallback link per reference' => metcomponents_component_manifest::inlineFallback('cite', ['ref' => 'a b, c'])
        === '<a slot="met-fallback" href="#a">a</a>; <a slot="met-fallback" href="#b">b</a>; <a slot="met-fallback" href="#c">c</a>',
    'a single citation keeps its one fallback link' => metcomponents_component_manifest::inlineFallback('cite', ['ref' => 'a', 'text' => 'A, 2020'])
        === '<a slot="met-fallback" href="#a">A, 2020</a>',
    'a page with neither gets no JSON-LD block at all' => metcomponents_component_manifest::structuredData([], 'u', 't', 'd', static fn($s) => $s) === null,
    'a figure carries its anchor, credit, license URL, source and language' => (static function (): bool {
        $recorded = [];
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions('<met figure id="fig-radar" src="/m/r.png" caption="Radar" credit="DWD" license="<a href=&quot;https://creativecommons.org/licenses/by/4.0/&quot;>CC BY 4.0</a>" source="https://example.org/orig">') as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $recorded = $renderer->meta['plugin_metcomponents'] ?? [];
        $data = metcomponents_component_manifest::structuredData($recorded, 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s, 'en');
        $image = $data['image'][0] ?? [];
        return ($image['@id'] ?? null) === 'https://w/p#fig-radar'
            && ($image['creditText'] ?? null) === 'DWD'
            && ($image['license'] ?? null) === 'https://creativecommons.org/licenses/by/4.0/'
            && ($image['isBasedOn'] ?? null) === 'https://example.org/orig'
            && ($data['inLanguage'] ?? null) === 'en';
    })(),
    'a pre-rendered expression becomes real MathML in the fallback slot; a miss or a tagged equation keeps the TeX source' => (static function (): bool {
        $property = new ReflectionProperty('metcomponents_component_manifest', 'mathCache');
        $property->setAccessible(true);
        $saved = $property->getValue();
        $property->setValue(null, [
            sha1('I|x^2') => '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>',
            sha1('D|y') => '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>y</mi></math>',
        ]);
        try {
            $hit = metcomponents_component_manifest::inlineFallback('math', ['tex' => 'x^2']);
            $miss = metcomponents_component_manifest::inlineFallback('math', ['tex' => 'z']);
            // The number of a tagged equation is only known once it renders.
            $tagged = metcomponents_component_manifest::inlineFallback('math', ['tex' => 'y', 'display' => 'true', 'tag' => '3']);
            return str_contains($hit, 'data-met-prerendered') && str_contains($hit, '<math xmlns')
                && $miss === '<span slot="met-fallback" data-met-fallback-text>z</span>'
                && $tagged === '<span slot="met-fallback" data-met-fallback-text>y</span>';
        } finally {
            $property->setValue(null, $saved);
        }
    })(),
    'cached MathML is only accepted from the allowlist' => (static function (): bool {
        $ns = 'xmlns="http://www.w3.org/1998/Math/MathML"';
        return metcomponents_component_manifest::isSafeMathml("<math $ns display=\"block\"><mi mathvariant=\"bold\">x</mi><mo>&lt;</mo></math>")
            && !metcomponents_component_manifest::isSafeMathml("<math $ns><mi href=\"javascript:x\">x</mi></math>")
            && !metcomponents_component_manifest::isSafeMathml("<math $ns><mi style=\"position:fixed\">x</mi></math>")
            && !metcomponents_component_manifest::isSafeMathml("<math $ns><script>x</script></math>")
            && !metcomponents_component_manifest::isSafeMathml("<math $ns><mi>x</mi></math><img src=x/>")
            && !metcomponents_component_manifest::isSafeMathml('<script>alert(1)</script>');
    })(),
    'a card grid is listed as an ItemList of what its cards state, and schema="none" opts out' => (static function (): bool {
        $meta = static function (string $wiki): array {
            $renderer = new Doku_Renderer_metadata();
            $renderer->meta = [];
            $renderer->persistent = [];
            foreach (p_get_instructions($wiki) as $instruction) {
                call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
            }
            return $renderer->meta['plugin_metcomponents'] ?? [];
        };
        $build = static fn(array $recorded, array $context = []) => metcomponents_component_manifest::structuredData($recorded, 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s, 'en', null, $context);
        $wiki = "<met card-grid>\n<met card title=\"A\" subtitle=\"Sub\" href=\"/p/a\" image=\"/m/a.png\">\n</met>\n<met card title=\"Hidden\" schema=\"none\" href=\"/p/h\">\n</met>\n<met card title=\"Bad\" href=\"javascript:x\">\n</met>\n</met>";
        $list = $build($meta($wiki))['mainEntity'] ?? [];
        $items = $list['itemListElement'] ?? [];
        return ($list['@type'] ?? null) === 'ItemList'
            && count($items) === 2
            && ($items[0]['name'] ?? null) === 'A'
            && ($items[0]['description'] ?? null) === 'Sub'
            && ($items[0]['url'] ?? null) === 'https://w/p/a'
            && ($items[0]['image'] ?? null) === 'https://w/m/a.png'
            && ($items[1]['name'] ?? null) === 'Bad' && !isset($items[1]['url'])
            && !isset($items[0]['@type_guess'])
            && $build($meta(str_replace('<met card-grid>', '<met card-grid schema="none">', $wiki))) === null
            && $build($meta($wiki), ['cards' => false]) === null;
    })(),
    'a sorted grid lists its cards in the order the page shows them' => (static function (): bool {
        $meta = static function (string $wiki): array {
            $renderer = new Doku_Renderer_metadata();
            $renderer->meta = [];
            $renderer->persistent = [];
            foreach (p_get_instructions($wiki) as $instruction) {
                call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
            }
            return $renderer->meta['plugin_metcomponents'] ?? [];
        };
        $data = metcomponents_component_manifest::structuredData($meta("<met card-grid sort=\"desc\" sort-by=\"date\" sort-type=\"date\">\n<met card title=\"Old\" data-date=\"2020-01-01\">\n</met>\n<met card title=\"None\">\n</met>\n<met card title=\"New\" data-date=\"2024-05-01\">\n</met>\n</met>"), 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s);
        $names = array_column($data['mainEntity']['itemListElement'] ?? [], 'name');
        return $names === ['New', 'Old', 'None'];
    })(),
    'nested grids: each card is in exactly one list, a card inside a card in none' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        $wiki = "<met card-grid>\n<met card title=\"Outer\">\n<met card-section>\n<met card-grid>\n<met card title=\"Inner\">\n</met>\n</met>\n</met>\n</met>\n<met card title=\"Outer 2\">\n</met>\n</met>";
        foreach (p_get_instructions($wiki) as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $recorded = $renderer->meta['plugin_metcomponents'] ?? [];
        $data = metcomponents_component_manifest::structuredData($recorded, 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s);
        $graph = $data['@graph'] ?? [];
        $lists = [
            array_column($graph[0]['mainEntity']['itemListElement'] ?? [], 'name'),
            array_column($graph[1]['itemListElement'] ?? [], 'name'),
        ];
        sort($lists);
        // The inner grid is nested in a card section: its list is not the
        // page's main content.
        return $lists === [['Inner'], ['Outer', 'Outer 2']]
            && ($data['@graph'][0]['@type'] ?? null) === 'CollectionPage'
            && ($data['@graph'][1]['@type'] ?? null) === 'ItemList';
    })(),
    'an article with headings and a small grid stays a WebPage; its list is a node of the graph, not a part' => (static function (): bool {
        $recorded = [
            'cards' => [['grid' => 1, 'title' => 'A', 'href' => '/x']],
            'card_lists' => [['cards' => [0], 'main' => true]],
        ];
        $data = metcomponents_component_manifest::structuredData($recorded, 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s, 'en', null, ['headings' => 4]);
        $page = $data['@graph'][0] ?? [];
        return ($data['@context'] ?? null) === 'https://schema.org'
            && ($page['@type'] ?? null) === 'WebPage'
            && !isset($page['hasPart']) && !isset($page['mainEntity']) && !isset($page['@context'])
            && ($data['@graph'][1]['@type'] ?? null) === 'ItemList';
    })(),
    'card links: protocol-relative, ?id= and doku.php?id= links resolve; relative ones through the page resolver' => (static function (): bool {
        $cards = [];
        foreach (['//other.example/a', '?id=ns:page#Sec', '/doku.php?id=ns:other', 'ns:third', '/abs/path'] as $i => $href) {
            $cards[] = ['grid' => 1, 'title' => 'C' . $i, 'href' => $href];
        }
        $recorded = ['cards' => $cards, 'card_lists' => [['cards' => [0, 1, 2, 3, 4], 'main' => true]]];
        $data = metcomponents_component_manifest::structuredData($recorded, 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s, 'en', null, [
            'resolvePage' => static fn(string $link): string => 'https://w/doku.php?id=' . $link,
        ]);
        return array_column($data['mainEntity']['itemListElement'] ?? [], 'url') === [
            'https://other.example/a',
            'https://w/doku.php?id=ns:page#Sec',
            'https://w/doku.php?id=ns:other',
            'https://w/doku.php?id=ns:third',
            'https://w/abs/path',
        ];
    })(),
    'a captioned grid is an ImageGallery whose legacy images are ImageObjects' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions("<met figure-grid title=\"Figure 3\" caption=\"Two panels\" images='[{\"src\":\"/m/a.png\",\"caption\":\"A\"},{\"src\":\"/m/b.png\",\"alt\":\"B\"}]'>") as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $data = metcomponents_component_manifest::structuredData($renderer->meta['plugin_metcomponents'] ?? [], 'https://w/p', 't', 'd', static fn($s) => 'https://w' . $s);
        $gallery = $data['hasPart'][0] ?? [];
        return count($data['image'] ?? []) === 2
            && ($gallery['@type'] ?? null) === 'ImageGallery'
            && ($gallery['name'] ?? null) === 'Figure 3'
            && ($gallery['description'] ?? null) === 'Two panels'
            && ($gallery['associatedMedia'][1]['contentUrl'] ?? null) === 'https://w/m/b.png';
    })(),
    'a captioned table is a schema.org Table; an uncaptioned one is not recorded' => (static function (): bool {
        $recordedOf = static function (string $wikitext): array {
            $renderer = new Doku_Renderer_metadata();
            $renderer->meta = [];
            $renderer->persistent = [];
            foreach (p_get_instructions($wikitext) as $instruction) {
                call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
            }
            return $renderer->meta['plugin_metcomponents'] ?? [];
        };
        $with = metcomponents_component_manifest::structuredData(
            $recordedOf("<met table title=\"Table 1.\" caption=\"Radar sites\" description=\"Four radars.\">\n^ A ^ B ^\n| 1 | 2 |\n</met>"),
            'https://w/p', 't', 'd', static fn($s) => $s,
        );
        $without = metcomponents_component_manifest::structuredData(
            $recordedOf("<met table>\n^ A ^ B ^\n| 1 | 2 |\n</met>"),
            'https://w/p', 't', 'd', static fn($s) => $s,
        );
        $table = $with['hasPart'][0] ?? [];
        return ($table['@type'] ?? null) === 'Table'
            && ($table['name'] ?? null) === 'Table 1. Radar sites'
            && ($table['description'] ?? null) === 'Four radars.'
            && $without === null;
    })(),
    'the first fallback image is promoted to eager loading' => str_contains(
        renderWiki("<met figure src=\"a.png\">\n\n<met figure src=\"b.png\">"),
        '<img slot="met-fallback" src="a.png" alt="" fetchpriority="high" loading="eager" decoding="async"></met-figure>',
    ) && str_contains(
        renderWiki("<met figure src=\"a.png\">\n\n<met figure src=\"b.png\">"),
        '<img slot="met-fallback" src="b.png" alt="" loading="lazy" decoding="async">',
    ),
    'an authored priority on the first image is respected, and no later image is promoted instead' => str_contains(
        renderWiki("<met figure src=\"a.png\" fetch-priority=\"low\">\n\n<met figure src=\"b.png\">"),
        'src="a.png" alt="" fetchpriority="low" loading="lazy"',
    ) && str_contains(
        renderWiki("<met figure src=\"a.png\" fetch-priority=\"low\">\n\n<met figure src=\"b.png\">"),
        'src="b.png" alt="" loading="lazy"',
    ),
    'an image hidden in a not-initially-open tab is never promoted; the visible one is' => (static function (): bool {
        $html = metcomponents_component_manifest::prioritizeFirstImage(
            '<met-tabs><met-tab id="a" data-met-initial><p>x</p></met-tab><met-tab id="b">'
            . '<img slot="met-fallback" src="hidden.png" loading="lazy"></met-tab></met-tabs>'
            . '<img slot="met-fallback" src="after.png" loading="lazy">'
        );
        return str_contains($html, 'src="hidden.png" loading="lazy"')
            && str_contains($html, 'src="after.png" fetchpriority="high" loading="eager"');
    })(),
    'a promoted <picture> goes eager with high priority and loses sizes=auto (valid on lazy images only), sources untouched' => (static function (): bool {
        $html = metcomponents_component_manifest::prioritizeFirstImage(
            '<picture slot="met-fallback"><source type="image/webp" srcset="a.webp 640w" sizes="auto, 100vw">'
            . '<img src="a.png" sizes="auto, 100vw" width="2" height="1" loading="lazy" decoding="async"></picture>'
            . '<picture slot="met-fallback"><img src="b.png" loading="lazy"></picture>'
        );
        return str_contains($html, '<source type="image/webp" srcset="a.webp 640w" sizes="100vw">')
            && str_contains($html, '<img src="a.png" sizes="100vw" width="2" height="1" fetchpriority="high" loading="eager" decoding="async">')
            && str_contains($html, '<img src="b.png" loading="lazy">');
    })(),
    'a slider renders its slides as real figure markup inside a scroll track, and the initial slide alone is active and prioritized' => (static function (): bool {
        $html = renderWiki("<met slider label=\"Highlights\" initial-slide=\"1\" heading-level=\"2\">\n"
            . "<met slide src=\"a.png\" title=\"A\">First</met>\n<met slide src=\"b.png\" title=\"B\" href=\"https://example.com\">Second</met>\n</met>");
        return str_contains($html, '<met-slider label="Highlights"')
            && str_contains($html, '<div class="met-slider__track">')
            && substr_count($html, '<figure class="met-slide__figure">') === 2
            && substr_count($html, ' data-active') === 1
            && preg_match('#<met-slide data-active[^>]*src="b\.png".*?<img data-met-media src="b\.png"#s', $html) === 1
            && !str_contains($html, '<img data-met-media src="a.png"')
            && str_contains($html, '<h2 class="met-slide__title">B</h2>')
            && str_contains($html, 'fetchpriority="high" loading="eager"')
            && substr_count($html, 'loading="lazy"') === 1
            && str_contains($html, '<a class="met-slide__cta" href="https://example.com">More Information</a>');
    })(),
    'a slider names its phone preset in data-mobile-variant: mobile-variant, else variant, else classic' => (static function (): bool {
        $slide = "\n<met slide src=\"a.png\" title=\"A\"></met>\n</met>";
        return str_contains(renderWiki('<met slider variant="cards" mobile-variant="hero">' . $slide), ' data-mobile-variant="hero"')
            && str_contains(renderWiki('<met slider variant="cards">' . $slide), ' data-mobile-variant="cards"')
            && str_contains(renderWiki('<met slider variant="gallery" mobile-variant="bogus">' . $slide), ' data-mobile-variant="gallery"')
            && str_contains(renderWiki('<met slider variant="&quot;x">' . $slide), ' data-mobile-variant="classic"')
            && str_contains(renderWiki('<met slider>' . $slide), ' data-mobile-variant="classic"');
    })(),
    'a slider writes its radius and colors as custom properties for the first paint, and only safe values' => (static function (): bool {
        $slide = "\n<met slide src=\"a.png\" title=\"A\"></met>\n</met>";
        $styled = renderWiki('<met slider radius="12" shadow="soft" border="subtle" border-color="#047857" accent-color="rgb(194 65 12)">' . $slide);
        $unsafe = renderWiki('<met slider radius="12px" border-color="red;background:url(x)" accent-color="var(--x)">' . $slide);
        $plain = renderWiki('<met slider>' . $slide);
        return str_contains($styled, ' style="--met-slider-radius-attr:12px;--met-slider-border-color-attr:#047857;--met-slider-accent-attr:rgb(194 65 12)"')
            && str_contains($styled, 'shadow="soft"') && str_contains($styled, 'border="subtle"')
            && preg_match('#<met-slider[^>]* style=#', $unsafe) === 0
            && preg_match('#<met-slider[^>]* style=#', $plain) === 0;
    })(),
    'slide images ask for the width each variant gives them, on phones and wider, lazy ones included' => (static function (): bool {
        $column = metcomponents_component_manifest::imageSizes('slide', []);
        $slides = '<met-slide><img src="a.png" sizes="' . $column . '"></met-slide>'
            . '<met-slide><picture><source srcset="b.webp 640w" sizes="auto, ' . $column . '"><img src="b.png" sizes="auto, ' . $column . '" loading="lazy"></picture></met-slide>';
        $cards = metcomponents_component_manifest::finishSlider($slides, ['variant' => 'cards']);
        $hero = metcomponents_component_manifest::finishSlider($slides, ['variant' => 'cards', 'mobile-variant' => 'hero']);
        $wideCards = '(min-width: 75rem) 23rem, (min-width: 60rem) 33vw, 50vw';
        return metcomponents_component_manifest::sliderImageSizes([]) === '(max-width: 40rem) 88vw, ' . $column
            && substr_count($cards, 'sizes="(max-width: 40rem) 84vw, ' . $wideCards . '"') === 1
            && substr_count($cards, 'sizes="auto, (max-width: 40rem) 84vw, ' . $wideCards . '"') === 2
            && substr_count($hero, '(max-width: 40rem) 100vw, ' . $wideCards) === 3
            && !str_contains($cards . $hero, 'sizes="' . $column . '"');
    })(),
    'a slide caption with markup stays escaped text with its source in data-met-rich, never live markup' => (static function (): bool {
        $html = renderWiki("<met slider>\n<met slide src=\"a.png\" title=\"A\">Plain <b>bold</b></met>\n</met>");
        return str_contains($html, 'data-met-rich="Plain &lt;b&gt;bold&lt;/b&gt;"')
            && !str_contains($html, '<b>bold</b>');
    })(),
    'a slider is one ImageGallery of its slides in the page metadata' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        $wikitext = "<met slider label=\"Highlights\">\n<met slide src=\"a.png\" title=\"A\"></met>\n<met slide src=\"b.png\" title=\"B\"></met>\n</met>";
        foreach (p_get_instructions($wikitext) as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $meta = $renderer->meta['plugin_metcomponents'] ?? [];
        return count($meta['images'] ?? []) === 2
            && ($meta['galleries'][0]['title'] ?? null) === 'Highlights'
            && ($meta['galleries'][0]['images'] ?? null) === [0, 1]
            && isset($meta['tags']['met-slider']);
    })(),
    'preset="page" expands to the production attributes; explicit ones win' => str_contains(
        renderWiki("<met project preset=\"page\" width=\"full\">\nx\n</met>"),
        '<met-project preset="page" width="full" layout="box" padding="md" border="none" background="surface">',
    ),
    'a section heading is a real heading with an id, and names the region' => (static function (): bool {
        $html = normHtml(renderWiki("<met project-section heading=\"Key findings\" kind=\"summary\">\nx\n</met>"));
        return preg_match('#<met-project-section heading="Key findings" kind="summary" role="region" aria-labelledby="(key_findings[0-9]*)"><h3 data-met-section-heading id="\1">Key findings</h3>#', $html) === 1;
    })(),
    'references are a doc-bibliography landmark; an unnamed prose section gets no role' => str_contains(
        renderWiki("<met project-references>\n  * A\n</met>"),
        '<met-project-references role="doc-bibliography">',
    ) && str_contains(renderWiki("<met project-body>\nx\n</met>"), '<met-project-body>'),
    'a header eyebrow is rendered as text before the title' => str_contains(
        normHtml(renderWiki("<met project-header eyebrow=\"SPP 2115 · Phase 2\">\n===== Title =====\n</met>")),
        '<met-project-header eyebrow="SPP 2115 · Phase 2"><p data-met-header-eyebrow>SPP 2115 · Phase 2</p>',
    ),
    'a project page is described as a ResearchProject with members, tab parts and breadcrumbs' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        $wikitext = "<met project preset=\"page\" program=\"SPP 2115 PROM\" funder=\"DFG\" start-date=\"2019\" keywords=\"radar, snowfall\" same-as=\"https://gepris.dfg.de/gepris/projekt/1, javascript:alert(1)\" identifier=\"GEPRIS 1\">\n"
            . "<met project-header>\n===== A seamless column (HydroColumn) =====\n\nProject by\\\\\n**DWD**\n\n"
            . "DWD: [[:researchers#mathiasgergely|Mathias Gergely (PostDoc)]] and [[:researchers#michaelfrech|Michael Frech (PI)]]\n</met>\n"
            . "<met tabs active=\"abstract\">\n<met tab id=\"abstract\" label=\"Abstract\">\nText\n</met>\n<met tab id=\"2023\" label=\"Status 2023\">\nMore\n</met>\n</met>\n</met>";
        foreach (p_get_instructions($wikitext) as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $data = metcomponents_component_manifest::structuredData(
            $renderer->meta['plugin_metcomponents'] ?? [],
            'https://w/p', 'HydroColumn', 'An abstract.', static fn($s) => $s, 'en', ['name' => 'W', 'url' => 'https://w/'],
            [
                'breadcrumb' => [['name' => 'Home', 'url' => 'https://w/'], ['name' => 'Projects', 'url' => 'https://w/projects'], ['name' => 'HydroColumn', 'url' => 'https://w/p']],
                'dateModified' => 1700000000,
                'resolvePage' => static fn(string $id) => 'https://w/' . ltrim($id, ':'),
            ],
        );
        $project = $data['mainEntity'] ?? [];
        $members = $project['member'] ?? [];
        return ($project['@type'] ?? null) === 'ResearchProject'
            && ($project['name'] ?? null) === 'A seamless column (HydroColumn)'
            && ($project['alternateName'] ?? null) === 'HydroColumn'
            && ($project['description'] ?? null) === 'An abstract.'
            && ($project['funder']['name'] ?? null) === 'DFG'
            && ($project['parentOrganization']['name'] ?? null) === 'SPP 2115 PROM'
            && ($project['foundingDate'] ?? null) === '2019'
            && ($project['keywords'] ?? null) === 'radar, snowfall'
            && count($members) === 3
            && ($members[0]['roleName'] ?? null) === 'Host institution'
            && ($members[0]['member']['@type'] ?? null) === 'Organization'
            && ($members[0]['member']['name'] ?? null) === 'DWD'
            && ($members[2]['@type'] ?? null) === 'OrganizationRole'
            && ($members[2]['roleName'] ?? null) === 'PI'
            && ($members[2]['member']['name'] ?? null) === 'Michael Frech'
            && ($members[2]['member']['url'] ?? null) === 'https://w/researchers#michaelfrech'
            && ($project['sameAs'] ?? null) === 'https://gepris.dfg.de/gepris/projekt/1'
            && ($project['identifier'] ?? null) === 'GEPRIS 1'
            && ($project['mainEntityOfPage']['@id'] ?? null) === 'https://w/p'
            && ($data['isPartOf']['@id'] ?? null) === 'https://w/#website'
            && ($data['about']['@id'] ?? null) === 'https://w/p#/schema/project'
            && ($data['hasPart'][1]['url'] ?? null) === 'https://w/p#2023'
            && ($data['hasPart'][1]['name'] ?? null) === 'Status 2023'
            && ($data['hasPart'][1]['cssSelector'] ?? null) === '[id="2023"]'
            && !isset($project['additionalProperty'])
            && ($data['breadcrumb']['itemListElement'][2]['position'] ?? null) === 3
            && ($data['dateModified'] ?? null) === gmdate('c', 1700000000);
    })(),
    'a linked institution names the host organization, not a person; tab ids never collide with the project node' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        $wikitext = "<met project>\n<met project-header>\n===== T =====\n\nProject by\\\\\n**[[:inst:dwd|DWD]]**\n\nDWD: [[:researchers#a|Ann A (PI)]]\n</met>\n"
            . "<met tabs active=\"project\">\n<met tab id=\"project\" label=\"Project\">\nx\n</met>\n<met tab id=\"project\" label=\"Again\">\ny\n</met>\n</met>\n</met>";
        foreach (p_get_instructions($wikitext) as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $data = metcomponents_component_manifest::structuredData(
            $renderer->meta['plugin_metcomponents'] ?? [], 'https://w/p', 't', 'd', static fn($s) => $s, 'en', ['name' => 'W', 'url' => 'https://w/'],
            ['resolvePage' => static fn(string $id) => 'https://w/' . ltrim($id, ':')],
        );
        $members = $data['mainEntity']['member'] ?? [];
        return count($members) === 2
            && ($members[0]['member']['@type'] ?? null) === 'Organization'
            && ($members[0]['member']['name'] ?? null) === 'DWD'
            && ($members[1]['member']['name'] ?? null) === 'Ann A'
            && count($data['hasPart'] ?? []) === 1
            && ($data['hasPart'][0]['@id'] ?? null) !== ($data['mainEntity']['@id'] ?? null);
    })(),
    'an authored role or aria-label on a section is never duplicated' => (static function (): bool {
        $html = renderWiki("<met project-section heading=\"Notes\" role=\"note\" aria-label=\"Side notes\">\nx\n</met>");
        return substr_count($html, ' role=') === 1 && str_contains($html, 'role="note"')
            && !str_contains($html, 'aria-labelledby') && substr_count($html, 'aria-label=') === 1;
    })(),
    'a native section keeps safe globals, resolves its enum defaults to data hooks and needs no region role' => (static function (): bool {
        $html = renderWiki('<met section heading="About" id="programme" aria-label="Programme information" class="intro" onclick="alert(1)" width="bogus">x</met>');
        return str_contains($html, '<section class="met-section intro" data-width="reading" data-spacing="md" data-variant="plain" data-align="start" id="programme" aria-label="Programme information"><h2 data-met-section-heading id="about">About</h2>')
            && !str_contains($html, 'role=')
            && !str_contains($html, 'aria-labelledby')
            && !str_contains($html, 'onclick=')
            && !str_contains($html, '<met-section');
    })(),
    'a section speaks the project container vocabulary: shadow/padding only when authored, no surface' => (static function (): bool {
        $card = renderWiki('<met section label="Research areas" variant="card">x</met>');
        $over = renderWiki('<met section label="Research areas" variant="CARD" shadow="none" padding="lg" surface="rule">x</met>');
        $bad = renderWiki('<met section label="Research areas" variant="glass" shadow="huge">x</met>');
        return str_contains($card, 'data-variant="card" data-align="start" aria-label="Research areas"')
            && !str_contains($card, 'data-shadow') && !str_contains($card, 'data-padding')
            && str_contains($over, 'data-variant="card" data-shadow="none" data-padding="lg" data-align="start"')
            && !str_contains($over, 'surface')
            && str_contains($bad, 'data-variant="plain" data-align="start"') && !str_contains($bad, 'data-shadow');
    })(),
    'a native section with an empty authored name is still named by its heading' => (static function (): bool {
        $html = renderWiki('<met section heading="Goals" aria-label="" heading-level="3">x</met>');
        return preg_match('#<section class="met-section" data-width="reading" data-spacing="md" data-variant="plain" data-align="start" aria-labelledby="(goals[0-9]*)"><h3 data-met-section-heading id="\1">Goals</h3>#', $html) === 1
            && !str_contains($html, 'aria-label=""')
            && !str_contains($html, 'data-heading-level');
    })(),
    'a hero is a native header with its eyebrow, one h1 (title and subtitle line) and summary' => (static function (): bool {
        $html = renderWiki('<met hero title="Programme &amp; Co" subtitle="Second line" eyebrow="DFG" summary="Short summary." width="wide" tone="neutral" onmouseover="x">Body</met>');
        return str_contains($html, '<header class="met-hero" data-align="center" data-width="wide" data-title-size="md" data-tone="neutral"><p class="met-hero__eyebrow">DFG</p><h1 class="met-hero__title" id="programme_co">Programme &amp; Co <span class="met-hero__subtitle">Second line</span></h1><p class="met-hero__summary">Short summary.</p>')
            && substr_count($html, '<h1') === 1
            && !str_contains($html, 'onmouseover')
            && !str_contains($html, ' title=')
            && str_contains($html, '</header>');
    })(),
    'a hero without a title falls back to the page title, then the wiki title - never the page id' => (static function (): bool {
        global $conf, $ID;
        $savedTitle = $conf['title'];
        $savedId = $ID;
        $conf['title'] = 'Wiki Name';
        $ID = 'no_such_page_for_hero';
        $html = renderWiki('<met hero summary="Only a summary"></met>');
        $conf['title'] = $savedTitle;
        $ID = $savedId;
        return str_contains($html, '>Wiki Name</h1><p class="met-hero__summary">Only a summary</p>')
            && !str_contains($html, '>no_such_page_for_hero<');
    })(),
    'a logo grid is a named native list of logos with real sizes and no custom element or script' => (static function (): bool {
        $html = renderWiki("<met logo-grid columns=\"4\" variant=\"muted\">\n<met logo src=\"wiki:dokuwiki-128.png\" alt=\"DokuWiki\" href=\"https://example.org/\" width=\"64\">\n<met logo src=\"https://example.org/l.svg\" alt=\"External\" loading=\"lazy\">\n<met logo src=\"javascript:alert(1)\" alt=\"Bad\">\n<met logo src=\"/x.png\" alt=\"Bad link\" href=\"javascript:alert(1)\">\n</met>");
        return str_contains($html, '<ul class="met-logo-grid" data-columns="4" data-gap="md" data-variant="muted" data-logo-height="auto" role="list" aria-label="Partner and funder logos">')
            && preg_match('#<li class="met-logo"><a href="https://example.org/" rel="noopener"><img src="[^"]*fetch\.php\?media=wiki:dokuwiki-128\.png" alt="DokuWiki" width="64" height="64" loading="eager" decoding="async"></a></li>#', $html) === 1
            && str_contains($html, '<li class="met-logo"><img src="https://example.org/l.svg" alt="External" loading="lazy" decoding="async"></li>')
            && str_contains($html, '<li class="met-logo"><img src="/x.png" alt="Bad link" loading="eager" decoding="async"></li>')
            && !str_contains($html, 'javascript:')
            && !str_contains($html, 'data-loading')
            && !str_contains($html, '<met-');
    })(),
    'a logo grid takes an authored accessible name and drops an empty label' => (static function (): bool {
        return str_contains(renderWiki("<met logo-grid label=\"Funders\">\n<met logo src=\"/a.png\" alt=\"A\">\n</met>"), 'role="list" aria-label="Funders"')
            && str_contains(renderWiki("<met logo-grid label=\"\" aria-labelledby=\"h\">\n<met logo src=\"/a.png\" alt=\"A\">\n</met>"), 'aria-labelledby="h" role="list">');
    })(),
    'a large local image gets an automatic, token-signed srcset capped at its display width; small, external and SVG images do not' => (static function (): bool {
        // A PNG header is all getimagesize() reads: a 1000x500 image (padded past the 8 KB under which an image is left alone).
        $ihdr = pack('NNCCCCC', 1000, 500, 8, 2, 0, 0, 0);
        $png = "\x89PNG\r\n\x1a\n" . pack('N', 13) . 'IHDR' . $ihdr . pack('N', crc32('IHDR' . $ihdr)) . str_repeat("\0", 9000);
        $file = mediaFN('wiki:met-srcset-test.png');
        io_makeFileDir($file);
        file_put_contents($file, $png);
        metcomponents_image_source::forget();
        metcomponents_image_markup::reset();
        $logo = renderWiki("<met logo-grid>\n<met logo src=\"wiki:met-srcset-test.png\" alt=\"Wide\" width=\"300\">\n</met>");
        $figure = renderWiki('<met figure src="' . ml('wiki:met-srcset-test.png', '', true, '&', false) . '" alt="Wide" width="400">');
        $pretty = renderWiki('<met figure src="' . DOKU_BASE . 'media/wiki/met-srcset-test.png" alt="Pretty">');
        $small = renderWiki('<met figure src="' . ml('wiki:dokuwiki-128.png', '', true, '&', false) . '" alt="Small">');
        $authored = renderWiki('<met figure src="' . ml('wiki:met-srcset-test.png', '', true, '&', false) . '" srcset="/a.png 1x" alt="Authored">');
        $off = renderWiki('<met figure src="' . ml('wiki:met-srcset-test.png', '', true, '&', false) . '" image-optimize="off" alt="Off">');
        @unlink($file);
        metcomponents_image_source::forget();
        metcomponents_image_markup::reset();
        // 300px display -> candidates up to 600 css-px-at-2x, in steps of at least 1.5x, then the original.
        return preg_match('#<img src="[^"]*media=wiki:met-srcset-test\.png" alt="Wide" width="300" height="150" srcset="[^"]*w=320&amp;tok=[0-9a-f]+&amp;media=wiki:met-srcset-test\.png 320w, [^"]* 640w, [^"]*media=wiki:met-srcset-test\.png 1000w" sizes="min\(300px, 100vw\)"#', $logo) === 1
            && !str_contains($logo, ' 800w')
            && preg_match('#<met-figure [^>]*intrinsic-width="1000" intrinsic-height="500"#', $figure) === 1
            && preg_match('#<img(?: slot="met-fallback")? src="[^"]*" srcset="[^"]* 320w,[^"]* 1000w" sizes="[^"]*min\(400px, 100vw\)" alt="Wide" width="1000" height="500"#', $figure) === 1
            // the pretty /<base>/media/ URL most production figures use is recognised, and keeps its authored src
            && preg_match('#<met-figure [^>]*intrinsic-width="1000"#', $pretty) === 1
            && str_contains($pretty, 'src="' . DOKU_BASE . 'media/wiki/met-srcset-test.png"')
            && !str_contains($small, 'srcset=')
            && str_contains($authored, 'srcset="/a.png 1x"') && !str_contains($authored, 'sizes=')
            && !str_contains($off, 'srcset=') && str_contains($off, 'width="1000" height="500"');
    })(),
    'native-element components record their stylesheet, never a script chunk; seo records only metadata' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions("<met seo name=\"Programme\">\n<met hero title=\"T\"></met>\n<met section heading=\"S\">x</met>\n<met logo-grid>\n<met logo src=\"/a.png\" alt=\"A\">\n</met>\n<met figure src=\"/f.png\" alt=\"F\">") as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $meta = $renderer->meta['plugin_metcomponents'] ?? [];
        $styles = array_keys($meta['styles'] ?? []);
        sort($styles);
        return !empty($meta['present'])
            && $styles === ['met-hero', 'met-logo-grid', 'met-section']
            && array_keys($meta['tags'] ?? []) === ['met-figure']
            && ($meta['seo']['props']['name'] ?? null) === 'Programme';
    })(),
    'the start page seo declares the site publisher every page references, with the entity type and page type it names' => (static function (): bool {
        $site = ['name' => 'PROM', 'url' => 'https://w/', 'alternateName' => ['Polarimetric Radar', 'PROM'],
            'publisher' => ['@type' => 'ResearchProject', '@id' => 'https://w/#organization', 'name' => 'Polarimetric Radar', 'logo' => 'https://w/logo.png']];
        $other = metcomponents_component_manifest::structuredData([], 'https://w/other', 'Other', '', static fn($s) => $s, 'en', $site);
        $home = metcomponents_component_manifest::structuredData(
            ['seo' => ['props' => ['name' => 'Polarimetric Radar', 'entity' => 'Organization', 'page-type' => 'AboutPage', 'alternate-name' => 'PROM, SPP 2115', 'description' => 'About it.', 'url' => 'https://programme.example/']]],
            'https://w/start', 'Home title', 'Page description', static fn($s) => $s, 'en', $site, ['organizationId' => 'https://w/#organization'],
        );
        return ($other['isPartOf']['publisher']['@id'] ?? null) === 'https://w/#organization'
            && ($other['isPartOf']['alternateName'] ?? null) === 'Polarimetric Radar'
            && ($other['@type'] ?? null) === 'WebPage'
            && ($home['@type'] ?? null) === 'AboutPage'
            && ($home['mainEntity']['@type'] ?? null) === 'Organization'
            && ($home['mainEntity']['@id'] ?? null) === 'https://w/#organization'
            && ($home['mainEntity']['url'] ?? null) === 'https://programme.example/'
            && ($home['mainEntity']['description'] ?? null) === 'About it.'
            && ($home['mainEntity']['alternateName'] ?? null) === ['PROM', 'SPP 2115', 'Home title'];
    })(),
    'hero title and summary populate page metadata without replacing explicit metadata' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions('<met hero title="Homepage title" summary="A concise overview"></met>') as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $generated = $renderer->meta;
        $explicitRenderer = new Doku_Renderer_metadata();
        $explicitRenderer->meta = ['title' => 'Authored page title', 'description' => ['abstract' => 'Authored abstract']];
        $explicitRenderer->persistent = [];
        metcomponents_component_manifest::recordComponent($explicitRenderer, [
            'name' => 'hero', 'attrs' => 'title="Homepage title" summary="A concise overview"', 'valid' => true,
        ]);
        $explicit = $explicitRenderer->meta;
        return ($generated['title'] ?? null) === 'Homepage title'
            && ($generated['description']['abstract'] ?? null) === 'A concise overview'
            && ($explicit['title'] ?? null) === 'Authored page title'
            && ($explicit['description']['abstract'] ?? null) === 'Authored abstract';
    })(),
    'structured-data="false" leaves the project out' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions("<met project structured-data=\"false\">\n<met project-header>\n===== T =====\n</met>\n</met>") as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        return metcomponents_component_manifest::structuredData($renderer->meta['plugin_metcomponents'] ?? [], 'https://w/p', 't', 'd', static fn($s) => $s) === null;
    })(),
    'structured logo and social image resolve namespaced media IDs before URL validation' => (static function (): bool {
        $resolved = [];
        $data = metcomponents_component_manifest::structuredData(
            ['seo' => ['props' => ['name' => 'Programme', 'logo' => 'add:dfg_priority_2115_prom.jpeg', 'social-image' => 'add:share_preview.png']]],
            'https://w/p', 'Programme', '', static function (string $src) use (&$resolved): ?string {
                $resolved[] = $src;
                return 'https://w/lib/exe/fetch.php?media=' . rawurlencode($src);
            },
        );
        return ($data['mainEntity']['logo'] ?? '') === 'https://w/lib/exe/fetch.php?media=add%3Adfg_priority_2115_prom.jpeg'
            && ($data['primaryImageOfPage']['contentUrl'] ?? '') === 'https://w/lib/exe/fetch.php?media=add%3Ashare_preview.png'
            && $resolved === ['add:dfg_priority_2115_prom.jpeg', 'add:share_preview.png'];
    })(),
    'unsafe URI schemes are rejected before invoking the structured image resolver' => (static function (): bool {
        $calls = 0;
        $data = metcomponents_component_manifest::structuredData(
            ['seo' => ['props' => ['name' => 'Programme', 'logo' => 'javascript:alert(1)', 'social-image' => 'data:image/png;base64,abc']]],
            'https://w/p', 'Programme', '', static function (string $src) use (&$calls): string { $calls++; return 'https://w/' . $src; },
        );
        return $calls === 0 && !isset($data['mainEntity']['logo']) && !isset($data['primaryImageOfPage']);
    })(),
    'an explicit social image survives structured-data="false" without project data' => (static function (): bool {
        $renderer = new Doku_Renderer_metadata();
        $renderer->meta = [];
        $renderer->persistent = [];
        foreach (p_get_instructions('<met project structured-data="false" social-image="/share.jpg"></met>') as $instruction) {
            call_user_func_array([$renderer, $instruction[0]], $instruction[1] ?: []);
        }
        $data = metcomponents_component_manifest::structuredData(
            $renderer->meta['plugin_metcomponents'] ?? [], 'https://w/p', 't', 'd', static fn($s) => str_starts_with($s, '/') ? 'https://w' . $s : $s,
        );
        return ($data['primaryImageOfPage']['contentUrl'] ?? null) === 'https://w/share.jpg'
            && !isset($data['mainEntity']);
    })(),
];
foreach ($expectations as $label => $ok) {
    if ($ok) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n";
    }
}

echo "\na sorted card grid arrives in its sorted order (container.php, sortCardGridChildren())\n";
$cardOrder = static function (string $grid, array $keys): string {
    $cards = '';
    foreach ($keys as $title => $key) {
        $cards .= "<met card title=\"$title\"" . ($key === null ? '' : " data-k=\"$key\"") . ">\n</met>\n";
    }
    preg_match_all('/<met-card title="([^"]+)"/', renderWiki("<met card-grid $grid>\n$cards</met>"), $m);
    return implode(',', $m[1]);
};
$expectations = [
    'dates ascending, an invalid or missing date last, equal dates in authored order' => $cardOrder(
        'sort="asc" sort-by="k" sort-type="date"',
        ['a' => '2021-03-01', 'b' => '2023-02-29', 'c' => '2019-06-16', 'd' => null, 'e' => '2021-03-01', 'f' => '2020-02-29'],
    ) === 'c,f,a,e,b,d',
    'descending flips valid keys only: invalid ones still sort last' => $cardOrder(
        'sort="desc" sort-by="k" sort-type="number"',
        ['a' => '2', 'b' => 'n/a', 'c' => '10', 'd' => ' 2.5 ', 'e' => '-1e1'],
    ) === 'c,d,a,e,b',
    'the first card after sorting is the one whose image loads eagerly' => str_contains(
        renderWiki("<met card-grid sort=\"asc\" sort-by=\"k\" sort-type=\"number\">\n<met card title=\"late\" image=\"late.png\" data-k=\"9\">\n</met>\n<met card title=\"early\" image=\"early.png\" data-k=\"1\">\n</met>\n</met>"),
        '<img slot="met-fallback" src="early.png" alt="early" fetchpriority="high" loading="eager"',
    ),
    'text keys (browser locale collation) keep authored order for the browser to sort' => $cardOrder(
        'sort="asc" sort-by="k"',
        ['b' => 'beta', 'a' => 'alpha'],
    ) === 'b,a',
    'a number key only JavaScript reads (hexadecimal) leaves the whole grid to the browser' => $cardOrder(
        'sort="asc" sort-by="k" sort-type="number"',
        ['a' => '0x10', 'b' => '3'],
    ) === 'a,b',
    'an unsorted grid keeps authored order' => $cardOrder('', ['b' => null, 'a' => null]) === 'b,a',
];
foreach ($expectations as $label => $ok) {
    if ($ok) {
        echo "  PASS  $label\n";
    } else {
        $failures++;
        echo "  FAIL  $label\n";
    }
}

$assetMapPath =DOKU_PLUGIN . 'metcomponents/dist/asset-map.json';
$assetMapBackup = is_file($assetMapPath) ? file_get_contents($assetMapPath) : null;
// The PHP CI job runs without a frontend build: give the loader a file to version.
$loaderPath = DOKU_PLUGIN . 'metcomponents/dist/met-components.js';
$loaderBackup = is_file($loaderPath) ? file_get_contents($loaderPath) : null;
$preloadPage = 'metcomponents_test:preloads';
try {
    @mkdir(dirname($assetMapPath), 0777, true);
    file_put_contents($loaderPath, $loaderBackup ?? '/* stub */');
    file_put_contents($assetMapPath, json_encode([
        'versions' => ['met-components.js' => 'abc123abc123', 'met-components.css' => 'def456def456'],
        'entryImports' => ['chunks/preload-helper-A.js'],
        'tags' => [
            'met-tabs' => ['chunks/met-tabs-T.js', 'chunks/react-R.js'],
            'met-figure' => ['chunks/met-figure-F.js', 'chunks/react-R.js'],
            'met-math' => ['chunks/met-math-M.js', 'chunks/react-R.js'],
            'met-card' => ['chunks/met-card-C.js'],
        ],
    ]));
    saveWikiText($preloadPage, "Snowfall plays an important role in the water cycle.\n\n<met tabs>\n<met tab id=\"a\" label=\"A\">\n<met figure src=\"a.png\">\n\n</met>\n<met tab id=\"b\" label=\"B\">\n<met math tex=\"x\">\n</met>\n</met>", 'metcomponents test');
    global $ID, $ACT;
    $ID = $preloadPage;
    $ACT = 'show';
    $head = $injectAll();
    $preloads = array_values(array_map(
        static fn(array $link): string => $link['href'],
        array_filter($head['link'], static fn(array $link): bool => ($link['rel'] ?? '') === 'modulepreload'),
    ));
    $base = DOKU_BASE . 'lib/plugins/metcomponents/dist/';
    if ($preloads === [$base . 'chunks/preload-helper-A.js', $base . 'chunks/met-tabs-T.js', $base . 'chunks/react-R.js']) {
        echo "  PASS  the loader's imports and the Tabs chunks a page with tabs needs are preloaded, each once; other components' are not\n";
    } else {
        $failures++;
        echo '  FAIL  module preloads: ' . json_encode($preloads) . "\n";
    }
    $script = array_values(array_filter($head['script'], static fn(array $s): bool => ($s['type'] ?? '') === 'module'))[0]['src'] ?? '';
    if (str_ends_with($script, 'met-components.js?v=abc123abc123')) {
        echo "  PASS  the loader URL is versioned by its content hash from the asset map\n";
    } else {
        $failures++;
        echo "  FAIL  the loader URL is versioned by its content hash from the asset map: $script\n";
    }
    $ldScripts = array_values(array_filter($head['script'], static fn(array $s): bool => ($s['type'] ?? '') === 'application/ld+json'));
    $ld = json_decode($ldScripts[0]['_data'] ?? 'null', true);
    if (count($ldScripts) === 1 && ($ld['@type'] ?? null) === 'WebPage'
        && str_ends_with((string) ($ld['image'][0]['contentUrl'] ?? ''), '/a.png')
        && preg_match('#^https?://#', (string) ($ld['image'][0]['contentUrl'] ?? '')) === 1) {
        echo "  PASS  a page view gets one JSON-LD block describing its figure with an absolute image URL\n";
    } else {
        $failures++;
        echo '  FAIL  JSON-LD in the page head: ' . json_encode($ldScripts) . "\n";
    }
    if (!array_key_exists('defer', array_values(array_filter($head['script'], static fn(array $s): bool => ($s['type'] ?? '') === 'module'))[0] ?? [])) {
        echo "  PASS  the module loader script carries no redundant defer attribute\n";
    } else {
        $failures++;
        echo "  FAIL  the module loader script carries no redundant defer attribute\n";
    }
    $descriptions = array_values(array_filter($head['meta'] ?? [], static fn(array $m): bool => ($m['name'] ?? '') === 'description'));
    if (count($descriptions) === 1 && trim((string) ($descriptions[0]['content'] ?? '')) !== '') {
        echo "  PASS  a page using met-components gets one meta description from its abstract\n";
    } else {
        $failures++;
        echo '  FAIL  meta description: ' . json_encode($descriptions) . "\n";
    }
    $long = str_repeat('Snowfall in complex terrain is poorly understood. ', 8);
    $short = metcomponents_component_manifest::metaDescription($long);
    if (mb_strlen($short) <= 160 && str_ends_with($short, '…') && !str_contains($short, '  ')) {
        echo "  PASS  a long abstract is cut at a word boundary to at most 160 characters\n";
    } else {
        $failures++;
        echo "  FAIL  a long abstract is cut at a word boundary to at most 160 characters: $short\n";
    }
    $ACT = 'edit';
    $head = $injectAll();
    $preloads = array_filter($head['link'], static fn(array $link): bool => ($link['rel'] ?? '') === 'modulepreload');
    if (count($preloads) === 1) {
        echo "  PASS  outside the plain page view only the loader's own imports are preloaded\n";
    } else {
        $failures++;
        echo "  FAIL  outside the plain page view only the loader's own imports are preloaded\n";
    }
    @unlink($assetMapPath);
    $ACT = 'show';
    $head = $injectAll();
    $script = array_values(array_filter($head['script'], static fn(array $s): bool => ($s['type'] ?? '') === 'module'))[0]['src'] ?? '';
    $preloads = array_filter($head['link'], static fn(array $link): bool => ($link['rel'] ?? '') === 'modulepreload');
    if ($preloads === [] && preg_match('#met-components\.js\?v=\d+-\d+$#', $script) === 1) {
        echo "  PASS  without an asset map (an older build): no preloads, and an mtime-and-size version\n";
    } else {
        $failures++;
        echo "  FAIL  without an asset map (an older build): no preloads, and an mtime-and-size version: $script\n";
    }
} finally {
    saveWikiText($preloadPage, '', 'metcomponents test cleanup');
    if ($loaderBackup === null) {
        @unlink($loaderPath);
    }
    if ($assetMapBackup === null) {
        @unlink($assetMapPath);
    } else {
        file_put_contents($assetMapPath, $assetMapBackup);
    }
}

// Shared URL-safety vectors: the runtime's src/shared/urlSafety.ts is
// tested against the same file, so the PHP and browser policies cannot
// drift apart. They live next to the golden fixtures (MET_GOLDEN_DIR).
echo "\nshared URL-safety vectors\n";
$urlCasesDir = getenv('MET_GOLDEN_DIR');
$urlCasesPath = ($urlCasesDir === false || $urlCasesDir === '') ? null : rtrim($urlCasesDir, '/') . '/url-safety-cases.json';
if ($urlCasesPath === null) {
    echo "  SKIP  shared URL-safety vectors (MET_GOLDEN_DIR not set)\n";
} else {
    $urlCases = json_decode((string) @file_get_contents($urlCasesPath), true);
    if (!is_array($urlCases)) {
        $failures++;
        echo "  FAIL  cannot read $urlCasesPath\n";
    } else {
        $urlCaseFailures = 0;
        foreach ($urlCases['isSafeUrl'] as $case) {
            if (metcomponents_component_manifest::isSafeUrl($case['value'], $case['allowData']) !== $case['safe']) {
                $urlCaseFailures++;
                echo '  FAIL  isSafeUrl: ' . $case['note'] . ' (' . json_encode($case['value']) . ")\n";
            }
        }
        foreach ($urlCases['isSafeSrcset'] as $case) {
            if (metcomponents_component_manifest::isSafeSrcset($case['value']) !== $case['safe']) {
                $urlCaseFailures++;
                echo '  FAIL  isSafeSrcset: ' . $case['note'] . ' (' . json_encode($case['value']) . ")\n";
            }
        }
        $failures += $urlCaseFailures;
        if ($urlCaseFailures === 0) {
            echo '  PASS  all ' . (count($urlCases['isSafeUrl']) + count($urlCases['isSafeSrcset'])) . " shared URL-safety vectors\n";
        }
    }
}

// Golden file: the exact P4 markup the browser tests load, kept in sync
// with the plugin by this very comparison (set MET_UPDATE_GOLDEN=1 to
// rewrite it after an intentional change).
$goldenDir = getenv('MET_GOLDEN_DIR');
if ($goldenDir !== false && $goldenDir !== '') {
    $goldenPath = rtrim($goldenDir, '/') . '/table-composed.golden.html';
    $fragment = tableFragment($p4Html) . "\n";
    if (getenv('MET_UPDATE_GOLDEN') === '1') {
        file_put_contents($goldenPath, $fragment);
        echo "  INFO  wrote $goldenPath\n";
    } elseif (is_file($goldenPath) && file_get_contents($goldenPath) === $fragment) {
        echo "  PASS  the P4 golden fixture used by the browser tests matches the plugin's output\n";
    } else {
        $failures++;
        echo "  FAIL  the P4 golden fixture used by the browser tests is out of date (re-run with MET_UPDATE_GOLDEN=1)\n";
    }
} else {
    echo "  SKIP  golden fixture comparison (MET_GOLDEN_DIR not set)\n";
}

echo $failures === 0 ? "\nALL CHECKS PASSED\n" : "\n$failures CHECK(S) FAILED\n";
exit($failures === 0 ? 0 : 1);
