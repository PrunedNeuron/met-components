/**
 * Generated, dependency-free placeholder imagery for the documentation
 * site only - never imported by the real library or shipped in its
 * bundle (see vite.config.ts / the build's own chunk-isolation checks,
 * which only ever look at src/components/*.tsx and shared/, not this
 * docs/ subdirectory). Illustrative stand-ins for the kind of imagery
 * this library actually renders in production (synoptic charts, satellite
 * composites, radiosonde soundings, radar reflectivity) - not real
 * observational or model data, and deliberately not fetched from an
 * external host: every prop-variant demo on the docs site needs one of
 * these, and a network dependency for that many inline images would make
 * the reference itself flaky (slow to load, broken offline, broken in a
 * sandboxed CI runner) for no real benefit over a small generated SVG.
 */

function svgDataUri(svg: string): string {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** A simplified surface-analysis-style chart: pressure gradient + isobars. */
export function sampleSynopticChart(width = 900, height = 560): string {
  return svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="p" cx="30%" cy="35%" r="75%">
      <stop offset="0%" stop-color="#dbe9ff"/>
      <stop offset="45%" stop-color="#7fa8e8"/>
      <stop offset="100%" stop-color="#2f4f8f"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#p)"/>
  ${[0, 1, 2, 3, 4]
    .map((i) => {
      const r = 70 + i * 62;
      return `<ellipse cx="${width * 0.3}" cy="${height * 0.38}" rx="${r}" ry="${r * 0.62}" fill="none" stroke="white" stroke-opacity="0.55" stroke-width="1.6"/>`;
    })
    .join("")}
  <circle cx="${width * 0.3}" cy="${height * 0.38}" r="3" fill="white"/>
  <text x="${width * 0.3}" y="${height * 0.38 - 12}" text-anchor="middle" fill="white" font-family="system-ui" font-size="22" font-weight="700">L</text>
  ${[0, 1, 2]
    .map((i) => {
      const r = 55 + i * 48;
      return `<ellipse cx="${width * 0.78}" cy="${height * 0.72}" rx="${r}" ry="${r * 0.55}" fill="none" stroke="#1a2b4a" stroke-opacity="0.35" stroke-width="1.6"/>`;
    })
    .join("")}
  <text x="${width * 0.78}" y="${height * 0.72 + 8}" text-anchor="middle" fill="#1a2b4a" font-family="system-ui" font-size="22" font-weight="700">H</text>
</svg>`);
}

/** An abstract satellite-composite-style cloud field. */
export function sampleSatelliteView(width = 900, height = 560): string {
  const blobs = (
    [
      [0.22, 0.3, 130],
      [0.55, 0.22, 90],
      [0.68, 0.55, 150],
      [0.35, 0.68, 100],
      [0.85, 0.75, 70],
    ] as const
  )
    .map(
      ([x, y, r]) =>
        `<circle cx="${width * x}" cy="${height * y}" r="${r}" fill="white" fill-opacity="0.85"/>`,
    )
    .join("");
  return svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="s" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1e3d"/>
      <stop offset="100%" stop-color="#123a63"/>
    </linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#s)"/>
  <g filter="url(#b)" opacity="0.9">${blobs}</g>
</svg>`);
}

/** A tall, skew-T-style abstract sounding profile (for portrait/narrow demos). */
export function sampleSoundingProfile(width = 500, height = 900): string {
  const lines = Array.from(
    { length: 6 },
    (_, i) =>
      `<line x1="${-100 + i * 130}" y1="${height}" x2="${200 + i * 130}" y2="0" stroke="#c0392b" stroke-opacity="0.35" stroke-width="1.5"/>`,
  ).join("");
  const isotherms = Array.from(
    { length: 7 },
    (_, i) =>
      `<line x1="0" y1="${(i * height) / 6}" x2="${width}" y2="${(i * height) / 6}" stroke="#1a2b4a" stroke-opacity="0.15" stroke-width="1"/>`,
  ).join("");
  return svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#dbe9ff"/>
      <stop offset="100%" stop-color="#f5ede1"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  <g clip-path="url(#c)">${lines}${isotherms}</g>
  <path d="M ${width * 0.75} 20 C ${width * 0.55} ${height * 0.3}, ${width * 0.4} ${height * 0.5}, ${width * 0.3} ${height * 0.8} S ${width * 0.15} ${height * 0.95}, ${width * 0.1} ${height}" fill="none" stroke="#c0392b" stroke-width="3"/>
  <path d="M ${width * 0.55} 20 C ${width * 0.42} ${height * 0.35}, ${width * 0.3} ${height * 0.55}, ${width * 0.22} ${height * 0.85} S ${width * 0.1} ${height * 0.97}, ${width * 0.05} ${height}" fill="none" stroke="#2563eb" stroke-width="3"/>
</svg>`);
}

/** A radar-reflectivity-style tile, hue-shifted per index for a gallery. */
export function sampleRadarTile(
  index: number,
  width = 320,
  height = 320,
): string {
  const hue = (index * 47) % 360;
  return svgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="r${index}" cx="${30 + (index % 3) * 20}%" cy="${30 + ((index * 7) % 3) * 20}%" r="70%">
      <stop offset="0%" stop-color="hsl(${hue}, 85%, 65%)"/>
      <stop offset="55%" stop-color="hsl(${hue + 25}, 70%, 45%)"/>
      <stop offset="100%" stop-color="hsl(${hue + 200}, 55%, 18%)"/>
    </radialGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#r${index})"/>
</svg>`);
}
