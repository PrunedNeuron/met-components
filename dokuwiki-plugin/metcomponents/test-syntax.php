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
    // The same inline HTML a `caption="..."` attribute accepts: a styled
    // span (underline/italic panel labels), with the text styling kept.
    'a figure body-caption keeps class, title and text styling on its inline tags, as a caption attribute does',
    "<met figure src=\"a.png\">\n<br><span style='text-decoration:underline; font-style:italic;' class=\"panel\" title=\"Panel a\">Panel (a)</span>: Median \$K_{DP}\$ values.\n</met>",
    '<span slot="caption"><br><span style="text-decoration:underline;font-style:italic" class="panel" title="Panel a">Panel (a)</span>: Median <met-math tex="K_{DP}">',
);

assertRenders(
    'a figure body-caption drops event handlers, unknown attributes and unsafe CSS but keeps the text and the safe declarations',
    "<met figure src=\"a.png\">\nA <span onclick=\"alert(1)\" data-x=\"1\" style=\"position:fixed;color:red;background:url(x.png);font-style:italic\">word</span>.\n</met>",
    '<span style="color:red;font-style:italic">word</span>',
    ['onclick', 'data-x', 'position', 'url('],
);

assertRenders(
    'a figure body-caption link may carry class and style next to a safe href',
    "<met figure src=\"a.png\">\nSee <a href=\"https://example.com/a?b=1&amp;c=2\" class=\"ref\" style=\"color:red\">the paper</a>.\n</met>",
    '<a href="https://example.com/a?b=1&amp;c=2" class="ref" style="color:red" rel="noopener noreferrer">the paper</a>',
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
    '<met-tabs label="CORSIPP project reports" data-met-preview data-met-orientation="horizontal"><nav data-met-tabs-preview class="met-tabs__bar" aria-label="CORSIPP project reports"><div class="met-tabs__scroller" data-overflow="scroll"><div class="met-tabs__tablist" data-variant="soft" data-fit="content" data-density="auto" data-align="start" data-size="md"><a class="met-tabs__tab" href="#abstract" data-active><span class="met-tabs__tab-label">Abstract</span></a><a class="met-tabs__tab" href="#2025"><span class="met-tabs__tab-label">2025</span></a></div></div></nav><met-tab id="abstract" label="Abstract" data-met-initial>',
);

echo "\nserver-rendered fallback images (fallbackImage)\n";

assertHtml(
    'a figure carries its image as an unassigned fallback with the same src, srcset and sizes, its width cap and its intrinsic size',
    renderWiki('<met figure src="a.png" srcset="a-480.png 480w, a-960.png 960w" sizes="(max-width: 600px) 100vw, 600px" alt="Radar" intrinsic-width="960" intrinsic-height="540" width="640">'),
    ['<img slot="met-fallback" src="a.png" srcset="a-480.png 480w, a-960.png 960w" sizes="(max-width: 600px) 100vw, 600px" alt="Radar" width="640" height="360" fetchpriority="high" loading="eager" decoding="async" style="max-inline-size:640px">'],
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
$nestedAnchorHtml = renderWiki("<met card-grid>\n<met card title=\"T\" subtitle=\"S\" href=\"/t\">\n<met card-section>\n[[https://example.com|A section link]]\n</met>\n</met>\n</met><met figure src=\"a.png\" title=\"T\" caption=\"C\" href=\"/f\">");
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
    ['<nav data-met-tabs-preview class="met-tabs__bar"><div class="met-tabs__scroller" data-overflow="scroll"><div class="met-tabs__tablist" data-variant="soft" data-fit="content" data-density="auto" data-align="start" data-size="md"><a class="met-tabs__tab" href="#a"><span class="met-tabs__tab-label">A</span></a><a class="met-tabs__tab" href="#b" data-active><span class="met-tabs__tab-label">B &amp;amp; C</span></a></div></div></nav>', '<met-tab id="b" label="B &amp;amp; C" data-met-initial>'],
    ['<met-tab id="a" label="A" data-met-initial>'],
    false,
);
assertHtml(
    'a short-label goes beside its label for a narrow strip; a label with a colon but no short-label stays whole',
    $tabsWiki('', [' id="a" label="P1: QPE" short-label=" P1 "', ' id="b" label="Note: draft"']),
    ['<a class="met-tabs__tab" href="#a" data-active><span class="met-tabs__tab-label"><span class="met-tabs__tab-label-full" data-met-tabs-full>P1: QPE</span><span class="met-tabs__tab-label-short" data-met-tabs-short>P1</span></span></a><a class="met-tabs__tab" href="#b"><span class="met-tabs__tab-label">Note: draft</span></a>', '<h3 data-met-tab-fallback-heading><a href="#a">P1: QPE</a></h3>'],
    ['data-met-tabs-short>Note', 'data-met-tabs-tail'],
    false,
);
assertHtml(
    'a disabled or unknown active falls back to the first enabled tab; disabled tabs are marked',
    $tabsWiki(' active="a"', [' id="a" label="A" disabled', ' id="b" label="B"', ' id="c" label="C" disabled="false"']),
    ['<span class="met-tabs__tab" data-disabled><span class="met-tabs__tab-label">A</span></span><a class="met-tabs__tab" href="#b" data-active><span class="met-tabs__tab-label">B</span></a><a class="met-tabs__tab" href="#c"><span class="met-tabs__tab-label">C</span></a>', '<met-tab id="b" label="B" data-met-initial>'],
    [],
    false,
);
foreach ([
    'a single tab' => ['', [' id="a" label="A"']],
    'a duplicate id' => ['', [' id="a" label="A"', ' id="a" label="B"']],
    'a missing id' => ['', [' id="a" label="A"', ' label="B"']],
    'a blank label' => ['', [' id="a" label="A"', ' id="b" label="  "']],
    'every tab disabled' => ['', [' id="a" label="A" disabled', ' id="b" label="B" disabled']],
] as $case => [$tabsAttrs, $tabs]) {
    assertHtml(
        "no pre-upgrade strip (stacked fallback) for $case, which the component would also reject",
        $tabsWiki($tabsAttrs, $tabs),
        ['<h3 data-met-tab-fallback-heading><a href="#a">A</a></h3>'],
        ['data-met-tabs-preview', 'data-met-preview', 'data-met-initial'],
        false,
    );
}
foreach ([
    'a vertical strip' => [' orientation="vertical"', 'data-met-preview data-met-orientation="vertical"'],
    'the underline variant' => [' variant="underline"', 'data-variant="underline"'],
    'the legacy variant (any case)' => [' variant="Legacy"', 'data-variant="legacy"'],
    'compact density' => [' density="compact"', 'data-density="compact"'],
    'tabs that fill the row' => [' fit="fill"', 'data-fit="fill"'],
    'a wrapping strip' => [' overflow="wrap"', 'data-overflow="wrap"'],
    'the overflow menu (a scrolling strip before upgrade)' => [' overflow="menu"', 'data-overflow="scroll"'],
    'the segmented variant' => [' variant="segmented"', 'data-variant="segmented"'],
    'the glass variant' => [' variant="glass"', 'data-variant="glass"'],
    'a centered strip' => [' align="center"', 'data-align="center"'],
    'large tabs' => [' size="lg"', 'data-size="lg"'],
    'no divider line' => [' divider="false"', 'data-divider="false"'],
] as $case => [$tabsAttrs, $expected]) {
    assertHtml(
        "the pre-upgrade strip reproduces $case with the enhanced strip's own data attributes",
        $tabsWiki($tabsAttrs, [' id="a" label="A"', ' id="b" label="B"']),
        [$expected, 'data-met-tabs-preview', '<met-tab id="a" label="A" data-met-initial>'],
        [],
        false,
    );
}
assertHtml(
    'the default look spelled out, or a value the component would ignore, keeps the strip',
    $tabsWiki(' variant="soft" density="auto" fit="content" overflow="scroll" orientation="horizontal" align="start" size="md" divider', [' id="a" label="A"', ' id="b" label="B"']) . $tabsWiki(' variant="sparkly"', [' id="c" label="C"', ' id="d" label="D"']),
    ['<a class="met-tabs__tab" href="#a" data-active><span class="met-tabs__tab-label">A</span></a><a class="met-tabs__tab" href="#b"><span class="met-tabs__tab-label">B</span></a></div></div></nav>', '<div class="met-tabs__scroller" data-overflow="scroll"><div class="met-tabs__tablist" data-variant="soft" data-fit="content" data-density="auto" data-align="start" data-size="md"><a class="met-tabs__tab" href="#c" data-active><span class="met-tabs__tab-label">C</span></a><a class="met-tabs__tab" href="#d"><span class="met-tabs__tab-label">D</span></a></div></div></nav>'],
    [],
    false,
);
assertHtml(
    "a tab's badge follows its label in the strip (escaped), and blank badges add nothing",
    $tabsWiki('', [' id="a" label="A" badge="3"', ' id="b" label="B" badge="&lt;New&gt;"', ' id="c" label="C" badge="  "']),
    // (the badge's leading space is real output; this suite's own HTML
    // normalizer drops whitespace after a tag before comparing)
    ['<a class="met-tabs__tab" href="#a" data-active><span class="met-tabs__tab-label">A</span><span class="met-tabs__tab-badge" data-met-tabs-badge>3</span></a><a class="met-tabs__tab" href="#b"><span class="met-tabs__tab-label">B</span><span class="met-tabs__tab-badge" data-met-tabs-badge>&amp;lt;New&amp;gt;</span></a><a class="met-tabs__tab" href="#c"><span class="met-tabs__tab-label">C</span></a></div></div></nav>'],
    [],
    false,
);
assertHtml(
    'an ignored tab renders nothing at all (no tag, heading, content or nested component) and is not in the strip; a disabled one still is',
    renderWiki("<met tabs>\n<met tab id=\"a\" label=\"A\">\nalpha\n</met>\n<met tab id=\"draft\" label=\"Draft\" ignored>\n===== Draft heading =====\nSECRET-DRAFT-TEXT\n\n<met text justify>\nnested\n</met>\n</met>\n<met tab id=\"old\" label=\"Old\" disabled>\nretired\n</met>\n</met>"),
    ['<a class="met-tabs__tab" href="#a" data-active><span class="met-tabs__tab-label">A</span></a><span class="met-tabs__tab" data-disabled><span class="met-tabs__tab-label">Old</span></span></div></div></nav>', '<met-tab id="old" label="Old" disabled="true">'],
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
        '<a class="met-tabs__tab" href="#o1" data-active><span class="met-tabs__tab-label">Outer 1</span></a><a class="met-tabs__tab" href="#o2"><span class="met-tabs__tab-label">Outer 2</span></a></div></div></nav>',
        '<a class="met-tabs__tab" href="#i1" data-active><span class="met-tabs__tab-label">Inner 1</span></a><a class="met-tabs__tab" href="#i2"><span class="met-tabs__tab-label">Inner 2</span></a></div></div></nav>',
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
    "<met bibliography id=\"refs-2026\" label=\"References\" variant=\"plain\" content-source=\"manual\" extract=\"off\">\n<met reference id=\"ref-kotsche\" author-short=\"Kötsche et al.\" year=\"2026\" title=\"Snow processes\" doi=\"10.5194/example\">\nKötsche et al., 2026: Snow processes, [[https://doi.org/10.5194/example|https://doi.org/10.5194/example]].\n</met>\n</met>",
    '<met-bibliography id="refs-2026" label="References" variant="plain" content-source="manual" extract="off"><met-reference id="ref-kotsche" author-short="Kötsche et al." year="2026" title="Snow processes" doi="10.5194/example">',
);

$referenceWithAuthors = static function (string $bibAttrs, string $refAttrs): string {
    return "<met bibliography label=\"References\"$bibAttrs>\n<met reference id=\"r\"$refAttrs authors=\"Seifert, Axel; Jakub, F.; Kneifel, S.\" year=\"2026\" publication-title=\"Title\">\n</met>\n</met>";
};
assertRenders(
    'a generated reference puts "and" before the last author by default (and generated content is the default source)',
    $referenceWithAuthors('', ''),
    'Seifert, A., F. Jakub, and S. Kneifel, 2026: Title',
);
assertRenders(
    'author-conjunction on the bibliography changes every generated entry (none: a plain comma list)',
    $referenceWithAuthors(' author-conjunction="none"', ''),
    'Seifert, A., F. Jakub, S. Kneifel, 2026: Title',
);
assertRenders(
    'author-conjunction on a reference overrides its bibliography',
    $referenceWithAuthors(' author-conjunction="none"', ' author-conjunction="ampersand"'),
    'Seifert, A., F. Jakub, &amp; S. Kneifel, 2026: Title',
);
assertRenders(
    'profile="surname-ampersand" on the bibliography gives surname-first authors joined with &',
    $referenceWithAuthors(' profile="surname-ampersand"', ''),
    'Seifert, A., Jakub, F., &amp; Kneifel, S., 2026: Title',
);
assertRenders(
    'profile="\$aliases" is no profile',
    $referenceWithAuthors(' profile="\$aliases"', ''),
    'Seifert, A., F. Jakub, and S. Kneifel, 2026: Title',
);
assertRenders(
    'profile="apa" on the bibliography (the former name) gives surname-first authors joined with &',
    $referenceWithAuthors(' profile="apa"', ''),
    'Seifert, A., Jakub, F., &amp; Kneifel, S., 2026: Title',
);
assertRenders(
    'a bibliography\'s own author-style beats its profile',
    $referenceWithAuthors(' profile="apa" author-style="meteo"', ''),
    'Seifert, A., F. Jakub, &amp; S. Kneifel, 2026: Title',
);
assertRenders(
    'a reference\'s profile beats its bibliography\'s settings, and an unknown profile is ignored',
    $referenceWithAuthors(' author-conjunction="none" profile="nope"', ' profile="apa"'),
    'Seifert, A., Jakub, F., &amp; Kneifel, S., 2026: Title',
);
assertRenders(
    'two generated authors read "A and B" without a comma',
    "<met reference id=\"two\" authors=\"Seifert, A.; Kneifel, S.\" year=\"2026\" publication-title=\"Title\">\n</met>",
    'Seifert, A. and S. Kneifel, 2026: Title',
);

assertRenders(
    'the authoritative manually-authored reference body is rendered by DokuWiki rather than reconstructed from metadata',
    "<met bibliography label=\"References\" content-source=\"manual\">\n<met reference id=\"ref-manual\" title=\"Metadata title\">\nManual **bibliography text** with [[https://example.com|a link]].\n</met>\n</met>",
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

echo "\nsyntax/container.php <met card>/<met card-section> - a curated (components) container nesting a flow child, exactly like a rich child never nests further components but here card-section itself admits genuine flow content\n";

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
        && str_contains($noscriptCss, 'met-tabs[data-met-preview],met-tabs[data-met-preview] > *')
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
    if (count($head['style']) === 11 && strpos($inline, ':where(:root)') < strpos($inline, 'met-tabs') && strpos($inline, 'met-tabs') < strpos($inline, 'met-hero') && strpos($inline, 'met-hero') < strpos($inline, 'met-card-section') && $styleLinks === []) {
        echo "  PASS  without a built bundle, the eleven source stylesheets (tokens first) are inlined in cascade order\n";
    } else {
        $failures++;
        echo "  FAIL  without a built bundle, the eleven source stylesheets (tokens first) are inlined in cascade order\n";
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
        // Small sheets are inlined; large ones stay imported; the order of
        // the map is kept across both.
        $chunkDir = DOKU_PLUGIN . 'metcomponents/dist/chunks/';
        @mkdir($chunkDir, 0777, true);
        $smallSheet = $chunkDir . 'met-css-tokens-ee.css';
        $largeSheet = $chunkDir . 'met-css-table-ff.css';
        file_put_contents($smallSheet, ':root{--met-test:1}');
        file_put_contents($largeSheet, str_repeat('.met-test{color:red}', 1000));
        file_put_contents($cssMap, json_encode(['sheets' => [
            ['file' => 'tokens.css', 'href' => 'chunks/met-css-tokens-ee.css', 'tags' => null],
            ['file' => 'table.css', 'href' => 'chunks/met-css-table-ff.css', 'tags' => ['met-table']],
            ['file' => 'fallback.css', 'href' => 'chunks/met-css-fallback-bb.css', 'tags' => null],
        ]]));
        try {
            $head = $injectAll();
            $styles = array_column($head['style'], '_data');
            $preloads = array_column(array_filter($head['link'], static fn(array $l): bool => ($l['rel'] ?? '') === 'preload'), 'href');
            if (count($styles) === 2
                && $styles[0] === ':root{--met-test:1}'
                && preg_match('#^@import url\("[^"]*met-css-table-ff\.css"\);@import url\("[^"]*met-css-fallback-bb\.css"\);$#', $styles[1]) === 1
                && count($preloads) === 2) {
                echo "  PASS  small stylesheets are inlined, large ones imported, in cascade order\n";
            } else {
                $failures++;
                echo "  FAIL  small stylesheets are inlined, large ones imported, in cascade order: " . json_encode($styles) . "\n";
            }
        } finally {
            @unlink($smallSheet);
            @unlink($largeSheet);
        }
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
$pieces = metcomponents_component_manifest::bodyPiecesFromCalls([
    ['plugin', ['metcomponents_mathdelim', ['match' => '$x$']]],
    ['plugin', ['metcomponents_inline', ['name' => 'math', 'attrs' => 'tex="y" display="true"']]],
]);
if (array_column($pieces, 'text') === ['\\(x\\)', '\\[y\\]']) {
    echo "  PASS  bibliography extraction keeps math source without fallback text\n";
} else {
    $failures++;
    echo '  FAIL  bibliography math source ' . json_encode($pieces) . "\n";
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

// Structured data (JSON-LD, Open Graph, Twitter, Scholar), its recording from
// <met …> directives and the head tags: see test-seo.php.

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
    global $ID, $ACT, $INFO, $REV;
    $ID = $preloadPage;
    $ACT = 'show';
    $REV = '';
    $INFO = pageinfo();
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
    $imageNodes = array_values(array_filter($ld['@graph'] ?? [], static fn(array $n): bool => ($n['@type'] ?? '') === 'ImageObject'));
    $pageNodes = array_values(array_filter($ld['@graph'] ?? [], static fn(array $n): bool => ($n['@type'] ?? '') === 'WebPage'));
    $imageUrl = (string) ($imageNodes[0]['contentUrl'] ?? '');
    if (count($ldScripts) === 1 && count($pageNodes) === 1 && str_ends_with($imageUrl, '/a.png')
        && preg_match('#^https?://#', $imageUrl) === 1
        && ($pageNodes[0]['image'][0]['@id'] ?? null) === ($imageNodes[0]['@id'] ?? '')) {
        echo "  PASS  a page view gets one JSON-LD graph describing its figure with an absolute image URL\n";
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

echo "\ncitations inside caption attributes\n";
$html = renderWiki('<met figure-grid caption="Radar data <met cite ref="chen2021" mode="narrative"> and <met xref target="fig-1">."><met figure src="https://example.org/a.png" alt="A"></met>');
assertHtml('a figure-grid caption keeps its citation as a real, validated element', $html, [
    'caption="Radar data &lt;met-cite ref=&quot;chen2021&quot; mode=&quot;narrative&quot;&gt;&lt;/met-cite&gt; and &lt;met-xref target=&quot;fig-1&quot;&gt;&lt;/met-xref&gt;."',
], ['" and <met', 'mode="narrative"'], false);
$html = renderWiki("<met figure src=\"https://example.org/a.png\" caption='See <met cite ref=\"a b\" onclick=\"x\">.'>");
assertHtml('a single-quoted caption citation is compiled and stripped of unsafe attributes', $html, [
    'caption="See &lt;met-cite ref=&quot;a b&quot;&gt;&lt;/met-cite&gt;."',
], ['onclick'], false);
$html = renderWiki('<met figure src="https://example.org/a.png" caption="Plain 3 < 4 caption">');
assertHtml('an ordinary caption with a less-than sign is unchanged', $html, ['caption="Plain 3 &lt; 4 caption"'], [], false);

echo "\nsections: an unset heading-level nests below the enclosing headed section\n";
$nested = "<met section heading=\"Outer\">\n<met project-section heading=\"Inner\">\n<met project-section heading=\"Deep\" heading-level=\"5\">\n<met project-section heading=\"Deeper\">\ntext\n</met>\n</met>\n</met>\n</met>\n<met project-section heading=\"After\">\ntext\n</met>";
assertRenders('a nested section takes the level below its headed parent', $nested, '<h3 data-met-section-heading id="inner">Inner</h3>');
assertRenders('an authored heading-level wins and its children follow it', $nested, '<h6 data-met-section-heading id="deeper">Deeper</h6>');
assertRenders('a section after the nest falls back to its own default', $nested, '<h3 data-met-section-heading id="after">After</h3>');

echo "\nbibliography: extraction, presentation, copy-safe branches\n";
// Instructions cached by an earlier plugin version carry the body as a
// plain string: it is still a body, so a manual reference keeps it.
$legacy = p_get_instructions("<met reference id=\"legacy\" content-source=\"manual\" publication-title=\"Only a title\">\nAuthored legacy body text.\n</met>");
foreach ($legacy as &$call) {
    if (($call[0] ?? '') === 'plugin' && is_array($call[1][1]['referenceBody'] ?? null)) {
        $call[1][1]['referenceBody'] = 'Authored legacy body text.';
    }
}
unset($call);
$legacyInfo = [];
$html = p_render('xhtml', $legacy, $legacyInfo);
assertHtml('a legacy string body (cached instructions) is still a body: manual keeps it, no generated stub', $html, [
    'Authored legacy body text.',
], ['data-met-reference-generated'], false);

$chen = 'Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, Journal of Hydrometeorology, 22(10), 2617-2631, https://doi.org/10.1175/JHM-D-20-0299.1.';
$html = renderWiki("<met bibliography variant=\"legacy\" extract=\"auto\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
assertHtml('extract="auto": the raw extraction travels with the fingerprint of its body, apart from the authored attributes', $html, [
    'data-met-extracted="{&quot;v&quot;:' . metcomponents_bibextract::version() . ',&quot;fp&quot;:&quot;',
    '&quot;year&quot;:&quot;2021&quot;',
    '&quot;doi&quot;:&quot;10.1175/JHM-D-20-0299.1&quot;',
    '&quot;containerTitle&quot;:&quot;Journal of Hydrometeorology&quot;',
], [' year="2021"'], false);
assertHtml('a reconstructable body becomes the formatted entry: the extracted journal is italicised', $html, [
    'data-met-reference-display="generated"',
    '<p data-met-reference-generated slot="met-generated">Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits',
    '<i>Journal of Hydrometeorology</i>',
], [], false);
$html = renderWiki("<met bibliography variant=\"legacy\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
assertHtml('extraction is auto by default: a bibliography without extract reads and formats its entries', $html, [
    'data-met-extracted=',
    'data-met-reference-display="generated"',
    '<i>Journal of Hydrometeorology</i>',
], [], false);
$html = renderWiki("<met reference id=\"chen2021\">\n$chen\n</met>");
assertHtml('a standalone reference without extract is read too', $html, ['data-met-extracted='], [], false);
// The site's runtime config (conf/metcomponents.json) overrides the built-in
// default; the parsed file is cached per request, so reset it around this.
$siteDefaults = new ReflectionProperty('metcomponents_component_manifest', 'siteBibliographyDefaults');
$siteConfigFile = DOKU_INC . 'conf/metcomponents.json';
$siteConfigBackup = is_file($siteConfigFile) ? file_get_contents($siteConfigFile) : null;
try {
    file_put_contents($siteConfigFile, '{"components":{"bibliography":{"extract":"off"}}}');
    $siteDefaults->setValue(null, null);
    $html = renderWiki("<met bibliography variant=\"legacy\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
    assertHtml('a site-level extract "off" turns the default off', $html, ['Assessing the benefits'], ['data-met-extracted', 'data-met-reference-generated'], false);
    $html = renderWiki("<met bibliography variant=\"legacy\" extract=\"auto\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
    assertHtml('an explicit extract="auto" still wins over a site-level "off"', $html, ['data-met-extracted='], [], false);
} finally {
    if ($siteConfigBackup === null) {
        @unlink($siteConfigFile);
    } else {
        file_put_contents($siteConfigFile, $siteConfigBackup);
    }
    $siteDefaults->setValue(null, null);
}
$html = renderWiki("<met bibliography variant=\"legacy\" extract=\"auto\" content-source=\"manual\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
assertHtml('content-source="manual" keeps the authored body even when it reconstructs', $html, ['data-met-extracted='], ['data-met-reference-generated', 'data-met-reference-display'], false);
$html = renderWiki("<met bibliography variant=\"legacy\" extract=\"off\">\n<met reference id=\"chen2021\">\n$chen\n</met>\n</met>");
assertHtml('with extraction off, an unanalysed body without metadata stays as written', $html, ['Assessing the benefits'], ['data-met-extracted', 'data-met-reference-generated'], false);
$html = renderWiki("<met bibliography variant=\"legacy\" extract=\"off\">\n<met reference id=\"r1\" authors=\"Doe, J.\" year=\"2020\">\nDoe, J., 2020: A full entry, Some Journal, 1, 2-3.\n</met>\n</met>");
assertHtml('generated (default), extraction off: partial explicit metadata never truncates an authored body', $html, ['A full entry'], ['data-met-reference-generated'], false);
$html = renderWiki("<met bibliography extract=\"auto\">\n<met reference id=\"chen2021\" year=\"2020\" extract=\"off\">\n$chen\n</met>\n</met>");
assertHtml('a reference-level extract="off" overrides its bibliography', $html, [' year="2020"'], ['data-met-extracted'], false);
$html = renderWiki("<met bibliography extract=\"strict\">\n<met reference id=\"chen2021\" year=\"2020\">\n$chen\n</met>\n</met>");
assertHtml('an explicit attribute corrects its own field in the generated entry', $html, ['and C. Simmer, 2020: Assessing'], ['and C. Simmer, 2021: Assessing'], false);
$html = renderWiki("<met bibliography extract=\"auto\">\n<met reference id=\"x\">\nSomething, somewhere, sometime: not a reference at all.\n</met>\n</met>");
assertHtml('a body that cannot be reconstructed stays as written', $html, ['not a reference at all'], ['data-met-reference-generated'], false);
$html = renderWiki('<met bibliography container-style="plain" title-style="quoted"><met reference id="r1" authors="Doe, J." year="2020" publication-title="A title" container-title="A Journal" volume="1" pages="2-3"></met></met>');
assertHtml('container-style and title-style shape the generated entry', $html, ['Doe, J., 2020: “A title”, A Journal, 1, 2-3.'], ['<i>A Journal</i>'], false);
$html = renderWiki('<met bibliography doi-style="label"><met reference id="r3" year="2020" doi="10.1/x"></met><met reference id="r4" year="2020" doi="10.1/y" doi-style="link"></met></met>');
assertHtml('doi-style sets the DOI text and keeps the doi.org link', $html, ['2020, DOI:<a class="urlextern" href="https://doi.org/10.1/x" target="_blank" rel="noopener noreferrer">10.1/x</a>.', '2020,<a class="urlextern" href="https://doi.org/10.1/y" target="_blank" rel="noopener noreferrer">DOI</a>.'], ['>https://doi.org/10.1/x<'], false);
$html = renderWiki('<met bibliography><met reference id="r5" year="1985" doi="https://doi.org/10.1175/1520-0426%281985%29002%3C0357%3ADRSLIC%3E2.0.CO%3B2"></met><met reference id="r6" year="2020" url="https://example.org/caf%C3%A9%2Fx"></met></met>');
assertHtml('an escaped DOI or URL reads unescaped and links encoded', $html, ['href="https://doi.org/10.1175/1520-0426%281985%29002%3C0357%3ADRSLIC%3E2.0.CO%3B2" target="_blank" rel="noopener noreferrer">https://doi.org/10.1175/1520-0426(1985)002&lt;0357:DRSLIC&gt;2.0.CO;2</a>', 'href="https://example.org/caf%C3%A9%2Fx" target="_blank" rel="noopener noreferrer">https://example.org/café%2Fx</a>'], ['%25'], false);
$html = renderWiki('<met bibliography><met reference id="r2" authors="{World Meteorological Organization}" year="2017" publication-title="International Cloud Atlas"></met></met>');
assertHtml('an institutional author is shown without its braces', $html, ['World Meteorological Organization, 2017: International Cloud Atlas.'], ['">{World'], false);

// Shared reference-extraction fixtures: src/shared/referenceExtract.ts is
// tested against the same file, so the server and client extractors
// cannot drift apart (tests/fixtures/bibliography/extract.json).
echo "\nshared reference-extraction fixtures\n";
require_once __DIR__ . '/inc/bibextract.php';
$extractDir = getenv('MET_GOLDEN_DIR');
$extractPath = ($extractDir === false || $extractDir === '') ? null : rtrim($extractDir, '/') . '/../../fixtures/bibliography/extract.json';
if ($extractPath === null) {
    echo "  SKIP  shared reference-extraction fixtures (MET_GOLDEN_DIR not set)\n";
} else {
    $extractCases = json_decode((string) @file_get_contents($extractPath), true);
    if (!is_array($extractCases['cases'] ?? null)) {
        $failures++;
        echo "  FAIL  cannot read $extractPath\n";
    } else {
        $extractFailures = 0;
        foreach ($extractCases['cases'] as $case) {
            $result = metcomponents_bibextract::extract($case['input']);
            $expected = $case['fields'];
            $actual = $result['fields'];
            ksort($expected);
            ksort($actual);
            $opening = array_filter(['name' => $result['evidence']['openingName'] ?? null, 'year' => $result['evidence']['openingYear'] ?? null]);
            if ($expected !== $actual || $result['issues'] !== $case['issues'] || $result['residual'] !== $case['residual'] || $opening !== ($case['opening'] ?? [])) {
                $extractFailures++;
                echo '  FAIL  extraction: ' . $case['name'] . "\n        got: " . json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
            }
        }
        $failures += $extractFailures;
        if ($extractFailures === 0) {
            echo '  PASS  all ' . count($extractCases['cases']) . " shared reference-extraction fixtures\n";
        }
    }
}

// Shared body-model fixtures (tests/fixtures/bibliography/body.json), also
// run by src/shared/referenceBody.test.ts over the same content as HTML:
// DokuWiki markup must give the identical text, links and overlapping spans.
echo "\nshared body-model fixtures\n";
$bodyPath = $extractPath === null ? null : dirname($extractPath) . '/body.json';
if ($bodyPath === null) {
    echo "  SKIP  shared body-model fixtures (MET_GOLDEN_DIR not set)\n";
} else {
    $bodyCases = json_decode((string) @file_get_contents($bodyPath), true);
    if (!is_array($bodyCases['cases'] ?? null)) {
        $failures++;
        echo "  FAIL  cannot read $bodyPath\n";
    } else {
        $mathBody = metcomponents_bibextract::bodyModel($bodyCases['math']['pieces']);
        $title = "Flux   " . $bodyCases['math']['pieces'][1]['text'] . "   end";
        $metadata = metcomponents_component_manifest::referenceRecord(['publication-title' => $title, 'container-title' => $title]);
        if (metcomponents_component_manifest::plainText('$x<y$ <b>next</b>') !== '$x<y$ next'
            || $mathBody !== $bodyCases['math']['expected']
            || $metadata['title'] !== $mathBody['text']
            || $metadata['containerTitle'] !== $mathBody['text']
            || metcomponents_component_manifest::plainText($title) !== $mathBody['text']) {
            $failures++;
            echo '  FAIL  multiline TeX body ' . json_encode($mathBody) . "\n";
        }
        foreach ($bodyCases['cases'] as $case) {
            $model = metcomponents_bibextract::bodyModel(metcomponents_component_manifest::bodyPiecesFromCalls(p_get_instructions($case['wiki'])));
            if ($model === $case['expected']) {
                echo '  PASS  ' . $case['name'] . "\n";
            } else {
                $failures++;
                echo '  FAIL  ' . $case['name'] . "\n    expected " . json_encode($case['expected'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n    got      " . json_encode($model, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
            }
        }
    }
}

// Shared end-to-end pipeline fixtures (tests/fixtures/bibliography/pipeline.json),
// also run by src/shared/referencePipeline.test.ts: the resolved record, the
// content decision and the generated entry must be identical.
echo "\nshared reference-pipeline fixtures\n";
$pipelinePath = $extractPath === null ? null : dirname($extractPath) . '/pipeline.json';
if ($pipelinePath === null) {
    echo "  SKIP  shared reference-pipeline fixtures (MET_GOLDEN_DIR not set)\n";
} else {
    $pipelineCases = json_decode((string) @file_get_contents($pipelinePath), true);
    if (!is_array($pipelineCases['cases'] ?? null)) {
        $failures++;
        echo "  FAIL  cannot read $pipelinePath\n";
    } else {
        $pipelineFailures = 0;
        $defaults = metcomponents_bibextract::rules()['presentationDefaults'];
        foreach ($pipelineCases['cases'] as $case) {
            $presentation = $case['presentation'] + $defaults;
            $resolution = metcomponents_component_manifest::resolveReference($case['attrs'], $case['pieces'], $presentation['extract'], (string) ($presentation['typeHint'] ?? ''));
            $record = $resolution['record'];
            $shown = [];
            $unplaced = [];
            $segments = metcomponents_component_manifest::referenceSegments($record, $presentation, $shown, $unplaced);
            $hasBody = metcomponents_bibextract::bodyModel($case['pieces'])['text'] !== '';
            $decision = metcomponents_bibresolve::decideContent($record, $presentation['contentSource'], $hasBody, $segments !== [], $shown, $unplaced);
            $canonical = [];
            foreach (array_merge(metcomponents_bibresolve::FIELDS, ['authorShort']) as $field) {
                if (($record[$field] ?? '') !== '') {
                    $canonical[$field] = $record[$field];
                }
            }
            foreach (['authorsIncomplete', 'undated'] as $flag) {
                if (!empty($record[$flag])) {
                    $canonical[$flag] = true;
                }
            }
            foreach (['provenance', 'issues'] as $key) {
                if (isset($record[$key])) {
                    $canonical[$key] = $record[$key];
                }
            }
            $got = ['record' => $canonical, 'content' => $decision['content'], 'blockers' => $decision['blockers']];
            if (isset($decision['notes'])) {
                $got['notes'] = $decision['notes'];
            }
            $got['segments'] = $segments;
            $sortKeys = static function ($value) use (&$sortKeys) {
                if (!is_array($value)) {
                    return $value;
                }
                if (!array_is_list($value)) {
                    ksort($value);
                }
                return array_map($sortKeys, $value);
            };
            if ($sortKeys($got) !== $sortKeys($case['expected'])) {
                $pipelineFailures++;
                echo '  FAIL  pipeline: ' . $case['name'] . "\n        got:      " . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                    . "\n        expected: " . json_encode($case['expected'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
            }
        }
        $failures += $pipelineFailures;
        if ($pipelineFailures === 0) {
            echo '  PASS  all ' . count($pipelineCases['cases']) . " shared reference-pipeline fixtures\n";
        }
    }
}

// Parity sweep over the real-reference corpus (tests/fixtures/bibliography/
// corpus.parity.json, recorded by tests/eval/corpusParity.test.ts): the
// same body pieces must give the same fingerprint and extraction here.
echo "\ncorpus parity (PHP and TypeScript extractors)\n";
$parityPath = $extractPath === null ? null : dirname($extractPath) . '/corpus.parity.json';
if ($parityPath === null) {
    echo "  SKIP  corpus parity (MET_GOLDEN_DIR not set)\n";
} else {
    $parity = json_decode((string) @file_get_contents($parityPath), true);
    if (!is_array($parity['records'] ?? null) || ($parity['version'] ?? null) !== metcomponents_bibextract::version()) {
        $failures++;
        echo "  FAIL  cannot read $parityPath, or it was recorded for another rules version\n";
    } else {
        $parityFailures = 0;
        $sorted = static function ($value) use (&$sorted) {
            if (!is_array($value)) {
                return $value;
            }
            if (!array_is_list($value)) {
                ksort($value);
            }
            return array_map($sorted, $value);
        };
        foreach ($parity['records'] as $record) {
            $body = metcomponents_bibextract::bodyModel($record['pieces']);
            $result = metcomponents_bibextract::extract($body);
            $got = ['fp' => metcomponents_bibextract::fingerprint($body), 'fields' => $result['fields'], 'issues' => $result['issues'], 'residual' => $result['residual']];
            $want = ['fp' => $record['fp'], 'fields' => $record['fields'], 'issues' => $record['issues'], 'residual' => $record['residual']];
            if ($sorted($got) !== $sorted($want)) {
                $parityFailures++;
                if ($parityFailures <= 5) {
                    echo '  FAIL  corpus parity: ' . $record['id'] . "\n        got:      " . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                        . "\n        expected: " . json_encode($want, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
                }
            }
        }
        $failures += $parityFailures;
        echo $parityFailures === 0
            ? '  PASS  all ' . count($parity['records']) . " corpus references extract identically\n"
            : "  FAIL  $parityFailures corpus reference(s) differ\n";
    }
}

// Shared DOI fixtures (tests/fixtures/bibliography/doi.json), also run by src/shared/doi.test.ts.
echo "\nshared DOI fixtures\n";
$doiPath = $extractPath === null ? null : dirname($extractPath) . '/doi.json';
if ($doiPath === null) {
    echo "  SKIP  shared DOI fixtures (MET_GOLDEN_DIR not set)\n";
} else {
    $doiCases = json_decode((string) @file_get_contents($doiPath), true);
    if (!is_array($doiCases['dois'] ?? null) || !is_array($doiCases['links'] ?? null)) {
        $failures++;
        echo "  FAIL  cannot read $doiPath\n";
    } else {
        $doiFailures = 0;
        foreach ($doiCases['dois'] as $case) {
            $doi = metcomponents_doi::normalize($case['input']);
            $got = ['normalize' => $doi];
            if ($doi !== '') {
                $got += ['url' => metcomponents_doi::url($doi), 'display' => metcomponents_doi::displayUrl($doi)];
            }
            $want = $case;
            unset($want['input']);
            ksort($want);
            ksort($got);
            if ($got !== $want || metcomponents_doi::normalize($doi) !== $doi) {
                $doiFailures++;
                echo '  FAIL  DOI: ' . $case['input'] . "\n        got: " . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
            }
        }
        foreach ($doiCases['links'] as $case) {
            if (metcomponents_doi::displayLink($case['input']) !== $case['display']) {
                $doiFailures++;
                echo '  FAIL  link text: ' . $case['input'] . "\n";
            }
        }
        foreach ($doiCases['bareDois'] ?? [] as $case) {
            $got = [];
            foreach (metcomponents_component_manifest::referenceEnhancements($case['body'], [], 'italic') as $e) {
                if ($e['kind'] === 'doi') {
                    $got[] = ['text' => $e['text'], 'href' => $e['href']];
                }
            }
            if ($got !== $case['links']) {
                $doiFailures++;
                echo '  FAIL  bare DOI: ' . $case['body'] . "\n        got: " . json_encode($got, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
            }
        }
        $failures += $doiFailures;
        if ($doiFailures === 0) {
            echo '  PASS  all ' . (count($doiCases['dois']) + count($doiCases['links']) + count($doiCases['bareDois'] ?? [])) . " shared DOI fixtures\n";
        }
    }
}

echo "container formatting (shared enhance.json)\n";
$enhancePath = $extractPath === null ? null : dirname($extractPath) . '/enhance.json';
$enhanceCases = $enhancePath !== null && is_file($enhancePath) ? json_decode((string) file_get_contents($enhancePath), true) : ['containers' => []];
if ($enhanceCases['containers'] === []) {
    echo "  FAIL  enhance.json not found\n";
    $failures++;
}
$enhanceFailures = 0;
foreach ($enhanceCases['containers'] as $case) {
    $got = null;
    foreach (metcomponents_component_manifest::referenceEnhancements($case['body'], $case['record'], 'italic') as $e) {
        if ($e['kind'] === 'container') {
            $got = $e['text'];
        }
    }
    if ($got !== $case['container']) {
        $enhanceFailures++;
        echo '  FAIL  ' . $case['name'] . "\n        got: " . json_encode($got, JSON_UNESCAPED_UNICODE) . "\n";
    }
}
$failures += $enhanceFailures;
if ($enhanceFailures === 0) {
    echo '  PASS  all ' . count($enhanceCases['containers']) . " shared container fixtures\n";
}

echo "reference link target\n";
$linkRef = '<met reference id="lt" authors="Doe, J." year="2020" publication-title="A study" container-title="J. Atmos. Sci." doi="10.1175/x" type="article">' . "\n</met>";
assertRenders(
    'generated reference links open in a new tab by default',
    "<met bibliography>\n$linkRef\n</met>",
    'href="https://doi.org/10.1175/x" target="_blank" rel="noopener noreferrer"',
);
assertRenders(
    'link-target="same-tab" on the bibliography keeps links in the same tab',
    "<met bibliography link-target=\"same-tab\">\n$linkRef\n</met>",
    'href="https://doi.org/10.1175/x">',
    ['target="_blank"'],
);
assertRenders(
    'a reference\'s own link-target wins over its bibliography',
    "<met bibliography link-target=\"same-tab\">\n" . str_replace('type="article"', 'type="article" link-target="new-tab"', $linkRef) . "\n</met>",
    'target="_blank"',
);

echo "bibliography list ingestion\n";
$ingestSource = "<met bibliography>\n<met reference id=\"a\">\nDoe, J., 2020: A title. //J. Atmos. Sci.//, 77, 1-2.\n</met>\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n  * Parent\n    * child\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n</met>";
$ingestHash = metcomponents_bibextract::textHash('Roe, J., 2021: B title. Mon. Wea. Rev., 7, 1-2.');
assertRenders(
    'a plain list item inside a bibliography becomes an anonymous reference anchored on its text',
    $ingestSource,
    '<met-reference id="ref-' . $ingestHash . '" data-met-reference-display="generated"',
);
assertRenders(
    'the same text twice gets a second, distinct anchor',
    $ingestSource,
    'id="ref-' . $ingestHash . '-2"',
);
$reserved = "<met figure id=\"ref-$ingestHash\">\n</met>\n<met bibliography>\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n</met>";
assertRenders(
    'an anonymous anchor never reuses an id another component already holds',
    $reserved,
    'id="ref-' . $ingestHash . '-2"',
);
$triple = "<met bibliography>\n" . str_repeat("  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n", 3) . "</met>";
assertRenders(
    'repeats take base, -2, -3 in order',
    $triple,
    'id="ref-' . $ingestHash . '-3"',
);
$bigStart = microtime(true);
renderWiki("<met bibliography>\n" . str_repeat("  * Roe, J., 2021: B title.\n", 1500) . "</met>");
$bigSeconds = microtime(true) - $bigStart;
if ($bigSeconds < 10) {
    echo "  PASS  1500 identical items are ingested in " . round($bigSeconds, 2) . "s\n";
} else {
    $failures++;
    echo "  FAIL  1500 identical items took " . round($bigSeconds, 2) . "s\n";
}
assertRenders(
    'an item with a nested list is kept as authored, in place',
    $ingestSource,
    '<li class="level1 node"><div class="li"> Parent</div>',
);
assertRenders(
    'ingested items keep their authored inline markup as the body',
    $ingestSource,
    '<em>Mon. Wea. Rev.</em>',
);
assertRenders(
    'ingest="off" keeps the list as authored',
    "<met bibliography ingest=\"off\">\n  * Roe, J., 2021: B title.\n</met>",
    '<li class="level1"><div class="li"> Roe, J., 2021: B title.</div>',
    ['<met-reference'],
);
assertRenders(
    'an ordered list is ingested too',
    "<met bibliography>\n  - Roe, J., 2021: B title.\n</met>",
    '<met-reference id="ref-',
    ['<ol'],
);
assertRenders(
    'an ordered list mixing plain and nested items stays as authored, numbered in order',
    "<met bibliography>\n  - Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n  - Parent\n    - child\n  - Poe, J., 2022: C title. //Mon. Wea. Rev.//, 8, 1-2.\n</met>",
    '<li class="level1"><div class="li"> Roe, J., 2021: B title.',
    ['<met-reference id="ref-', '</ol>' . "\n" . '<ol'],
);
assertRenders(
    'a list inside any other container is still dropped',
    "<met figure-grid>\n  * stray\n</met>",
    '<met-figure-grid></met-figure-grid>',
    ['stray'],
);

echo "\n<met project preset=\"report\"> writes the structure authors used to write by hand (inc/project.php)\n";

/** Rendered HTML with each tag's attributes in one order. */
function sortedHtml(string $wikitext): string
{
    return normHtml(preg_replace_callback('/<([a-z][a-z0-9-]*)((?:\s+[a-z][a-z0-9-]*(?:="[^"]*")?)+)>/', static function (array $m): string {
        preg_match_all('/[a-z][a-z0-9-]*(?:="[^"]*")?/', $m[2], $attrs);
        sort($attrs[0]);
        return '<' . $m[1] . ' ' . implode(' ', $attrs[0]) . '>';
    }, renderWiki($wikitext)));
}

function assertSameRendering(string $label, string $short, string $long): void
{
    global $failures;
    $a = sortedHtml($short);
    $b = sortedHtml($long);
    if ($a === $b) {
        echo "  PASS  $label\n";
        return;
    }
    $failures++;
    $at = strspn($a ^ $b, "\0");
    echo "  FAIL  $label\n        short: ..." . substr($a, max(0, $at - 80), 240) . "\n        long:  ..." . substr($b, max(0, $at - 80), 240) . "\n";
}

$reportList = "  * Doe, J., and A. Roe, 2020: A title. //J. Test//, 1, 1-2.\n";
$reportBody = "Intro.\n\n=== Methods ===\nText.\n\n  * one\n  * two\n\n";
$reportPage = static fn(string $attrs, string $header, string $tabs): string =>
    "<met project $attrs>\n<met project-header>\n$header</met>\n$tabs</met>";
$byHandList = '<met project-references><met bibliography label="References" variant="legacy" heading-level="4" density="comfortable">' . "\n$reportList</met>\n</met>\n";
$byHandAttrs = 'preset="report" layout="box" width="wide" padding="md" border="none" background="surface"';
assertSameRendering(
    'a report page renders exactly as the same page with every section and attribute written out',
    $reportPage(
        'preset="report"',
        "<met text as=\"h2\">Title</met>\nBased at \\\\ **DWD**\n",
        "<met tabs>\n<met tab id=\"a\" label=\"A\">\n$reportBody<met bibliography>\n$reportList</met>\n== After ==\nMore.\n<met bibliography>\n$reportList</met>\n</met>\n<met tab id=\"b\" label=\"B\">\nOnly prose.\n</met>\n</met>\n",
    ),
    $reportPage(
        $byHandAttrs,
        "<met text as=\"h2\">Title</met>\n<met project-section label=\"Byline\">\nBased at \\\\ **DWD**\n</met>\n",
        "<met tabs variant=\"legacy\">\n<met tab id=\"a\" label=\"A\">\n<met project-body justify>\n$reportBody</met>\n$byHandList<met project-body justify>\n== After ==\nMore.\n</met>\n$byHandList</met>\n<met tab id=\"b\" label=\"B\">\n<met project-body justify>\nOnly prose.\n</met>\n</met>\n</met>\n",
    ),
);
assertSameRendering(
    'what the author writes wins: own attributes, and a tab or header with a section of its own',
    $reportPage(
        'preset="report" width="full"',
        "<met text as=\"h2\">Title</met>\n<met project-section label=\"People\">\nDoe\n</met>\n",
        "<met tabs variant=\"soft\">\n<met tab id=\"a\" label=\"A\">\nBare.\n<met project-section kind=\"summary\">\nFindings.\n</met>\n</met>\n</met>\n",
    ),
    $reportPage(
        'preset="report" width="full" layout="box" padding="md" border="none" background="surface"',
        "<met text as=\"h2\">Title</met>\n<met project-section label=\"People\">\nDoe\n</met>\n",
        "<met tabs variant=\"soft\">\n<met tab id=\"a\" label=\"A\">\nBare.\n<met project-section kind=\"summary\">\nFindings.\n</met>\n</met>\n</met>\n",
    ),
);
assertSameRendering(
    'a report justifies its captions; the page, grid and figure still decide for themselves',
    '<met project preset="report">' . "\n<met figure src=\"a.png\" caption=\"A\">\n<met figure src=\"b.png\" caption=\"B\" caption-align=\"center\">\n<met figure-grid caption=\"G\">\n<met figure src=\"c.png\" caption=\"C\">\n</met>\n</met>",
    '<met project preset="report" layout="box" width="wide" padding="md" border="none" background="surface">' . "\n<met project-body justify>\n<met figure src=\"a.png\" caption=\"A\" caption-align=\"justify\">\n<met figure src=\"b.png\" caption=\"B\" caption-align=\"center\">\n<met figure-grid caption=\"G\" caption-align=\"justify\" figure-defaults='{\"captionAlign\":\"justify\"}'>\n<met figure src=\"c.png\" caption=\"C\">\n</met>\n</met>\n</met>",
);
assertRenders(
    'preset="page" still adds no sections',
    "<met project preset=\"page\">\n<met tabs>\n<met tab id=\"a\" label=\"A\">\nText.\n<met bibliography>\n$reportList</met>\n</met>\n</met>\n</met>",
    '<met-bibliography>',
    ['met-project-body', 'met-project-references', 'variant="legacy"'],
);
assertRenders(
    'an unclosed report tab still renders its text',
    "Before.\n\n<met project preset=\"report\">\n<met tabs>\n<met tab id=\"a\" label=\"A\">\nUnclosed text.",
    'Unclosed text.',
    [],
);
assertRenders(
    'a report without tabs is one body, tables and all',
    "<met project preset=\"report\">\nText.\n\n| cell | cell |\n\nMore.\n</met>",
    '<met-project-body justify="true">',
    ['</met-project-body><met-project-body'],
);

echo "\nCross-references named on the server (nameXrefs())\n";
assertRenders(
    'a cross-reference shows its figure\'s title, in full or short, before any script runs',
    "<met xref target=\"fig-1\">, <met xref target=\"fig-1\" format=\"short\">, <met xref target=\"fig-1\" text=\"Fig. 1a\">\n\n<met figure id=\"fig-1\" src=\"a.png\" title=\"Figure 1\">",
    '<met-xref target="fig-1"><a slot="met-fallback" href="#fig-1">Figure 1</a></met-xref>, <met-xref target="fig-1" format="short"><a slot="met-fallback" href="#fig-1">Fig. 1</a></met-xref>, <met-xref target="fig-1" text="Fig. 1a"><a slot="met-fallback" href="#fig-1">Fig. 1a</a></met-xref>',
    [],
);
assertRenders(
    'a table\'s name drops the full stop of its caption, markup in a title is not shown, and a figure with a body caption is named too',
    "<met xref target=\"tab-1\"> <met xref target=\"grid-1\"> <met xref target=\"fig-2\">\n\n<met table id=\"tab-1\" title=\"Table 1.\">\n^ A ^\n| b |\n</met>\n\n<met figure-grid id=\"grid-1\" title=\"<b>Figure 3</b>\">\n<met figure src=\"a.png\">\n</met>\n\n<met figure id=\"fig-2\" src=\"a.png\" title=\"Figure 2\">\nCaption.\n</met>",
    '>Table 1</a></met-xref> <met-xref target="grid-1"><a slot="met-fallback" href="#grid-1">Figure 3</a></met-xref> <met-xref target="fig-2"><a slot="met-fallback" href="#fig-2">Figure 2</a></met-xref>',
    [],
);
assertRenders(
    'a heading gives its text, and a target without a name keeps its id',
    "<met xref target=\"field_methods\"> <met xref target=\"nowhere\">\n\n===== Field methods =====",
    '>Field methods</a></met-xref> <met-xref target="nowhere"><a slot="met-fallback" href="#nowhere">nowhere</a></met-xref>',
    [],
);

echo "\nCitations by author and year (inc/citation.php)\n";
$twoFrech = "<met bibliography>\n  * Frech, M., 2017: One title. //J. Test//, 1, 1-2.\n  * Frech, M., and T. Seltmann, 2017: Two title. //J. Test//, 2, 3-4.\n</met>";
assertRenders(
    'two different works for one key: the key stays, with a comment naming the remedy',
    "<met cite ref=\"frech-2017\">.\n\n$twoFrech",
    '<met-cite ref="frech-2017"><a slot="met-fallback" href="#frech-2017">frech-2017</a></met-cite><!-- met-components: "met cite": the author and year match more than one reference',
    [],
);
assertRenders(
    'the second author settles it',
    "<met cite ref=\"frech-seltmann-2017\">.\n\n$twoFrech",
    '>(Frech and Seltmann, 2017)</a></met-cite>',
    ['met-components:'],
);
assertRenders(
    'a key is found from inside a footnote',
    "Text((<met cite ref=\"frech-seltmann-2017\">)).\n\n$twoFrech",
    '(Frech and Seltmann, 2017)',
    ['ref="frech-seltmann-2017"'],
);
assertRenders(
    'an authored label keeps its words and still reaches the entry',
    "<met cite ref=\"frech-seltmann-2017\" text=\"their study\">.\n\n$twoFrech",
    '>their study</a></met-cite>',
    ['#frech-seltmann-2017'],
);
assertRenders(
    'an umlaut or either transliteration names the same author',
    "<met cite ref=\"Kötsche-2025\"> <met cite ref=\"koetsche-2025\"> <met cite ref=\"kotsche-2025\">\n\n<met bibliography>\n  * Kötsche, A., 2025: A title. //J. Test//, 1, 1-2.\n</met>",
    '(Kötsche, 2025)',
    ['ref="Kötsche', 'ref="koetsche', 'ref="kotsche'],
);

$slip = "<met bibliography>\n  * Maier, P. Huber, and U. Wolf, 2016a: A title. //J. Test//, 1, 1-2.\n  * Maier, B. N., N. B., Huber, C. Lang, 2020: Another. //J. Test//, 2, 1-2.\n  * Campaign Second Winter (15.11.2022 - 05.06.2023), 2023b, artwork.\n</met>";
assertHtml('an entry with a slip in its authors or year is cited by the name it opens with, and stays as written', renderWiki(
    "<met cite ref=\"maier-2016a\"> <met cite ref=\"maier-2020\"> <met cite ref=\"campaign-2023b\"> <met cite ref=\"campaign-second-winter-2023b\" mode=\"narrative\">\n\n$slip",
), ['>(Maier et al., 2016a)</a>', '>(Maier et al., 2020)</a>', '>(Campaign Second Winter, 2023b)</a>', '>Campaign Second Winter (2023b)</a>', 'Maier, P. Huber, and U. Wolf, 2016a: A title.'], ['met-components:', 'data-met-reference-display="generated"']);

$repeated = "<met tabs>\n<met tab id=\"new\" label=\"2025\">\nNew <met cite ref=\"ori-2020\">.\n\n<met bibliography>\n<met reference id=\"ori-2020\">Ori, D., 2020: One title. J. Test, 1, 1-2.</met>\n</met>\n</met>\n"
    . "<met tab id=\"old\" label=\"2021\">\nOld <met cite ref=\"ori-2020\"> <met cite ref=\"ori-2020-2\">.\n\n<met figure src=\"a.png\" caption=\"After <met cite ref='ori-2020'>.\">\n\n<met bibliography>\n<met reference id='ori-2020'>Ori, D., 2020: One title. J. Test, 1, 1-2.</met>\n<met reference id=\"ori-2020-2\">Ori, D., 2020: Two title. J. Test, 2, 1-2.</met>\n</met>\n</met>\n</met>";
$html = renderWiki($repeated);
assertHtml('an id used in two tabs is unique on the page, and a citation goes to its own tab', $html, [
    'New<met-cite ref="ori-2020">', 'Old<met-cite ref="ori-2020-3">', '<met-cite ref="ori-2020-2">', '<met-reference id="ori-2020"', '<met-reference id="ori-2020-3"', '<met-reference id="ori-2020-2"',
], ['met-components:']);
assertHtml('... in a caption as well', $html, ['ref=&quot;ori-2020-3&quot;']);

$missing = "Text <met cite ref=\"weber-1999\"> and <met cite ref=\"frech-2017\">.\n\n<met figure src=\"a.png\" caption=\"After <met cite ref='gone-2001'>.\">\n\n$twoFrech";
assertHtml('a citation of no reference leaves a comment on the saved page, and no visible note', renderWiki($missing), [
    '<!-- met-components: "met cite": no reference here is called "weber-1999". -->',
], ['met-preview-note']);
$GLOBALS['ACT'] = 'preview';
assertHtml('the edit preview tells the author what to cite instead', renderWiki($missing), [
    'Citation &quot;weber-1999&quot; matches no reference. You can cite: frech-seltmann-2017.',
    'Citation &quot;frech-2017&quot; matches more than one reference (frech-seltmann-2017). Give each its own id: &lt;met reference id=&quot;...&quot;&gt;.',
    'Citation &quot;gone-2001&quot; in a caption matches no reference.',
], ['<!-- met-components: "met cite"']);
$GLOBALS['PRE'] = 'The page above the edited section.';
assertHtml('a section preview does not call references of other sections missing', renderWiki($missing), [], ['weber-1999&quot; matches no', 'gone-2001&quot; in a caption']);
unset($GLOBALS['ACT'], $GLOBALS['PRE']);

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
