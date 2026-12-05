/**
 * TeX packages that load only when an expression on the page uses them.
 *
 * Each package lists the control sequences it defines (and, for physics,
 * the base macros it redefines). Before an expression is converted its
 * source is checked against those names; only on a match is the package
 * module imported (a lazy chunk in the browser build) and registered on
 * the already-running TeX input jax, the same way MathJax's own `\require`
 * does it. A page with no chemistry never downloads mhchem.
 *
 * Shared by mathjax/engine.ts and scripts/prerender-math.mjs so the
 * browser and the build-time pre-render make the same decisions.
 * optionalPackages.test.ts checks every list against the package's own
 * macro tables, so a MathJax upgrade that adds a macro fails loudly.
 */
import { ConfigurationHandler } from "@mathjax/src/mjs/input/tex/Configuration.js";

const PHYSICS_MACROS = [
  // automatic bracing
  "quantity qty pqty bqty vqty Bqty absolutevalue abs norm evaluated eval order commutator comm anticommutator acomm poissonbracket pb",
  // vectors
  "vnabla vectorbold vb vectorarrow va vectorunit vu gradient grad divergence div curl laplacian dotproduct vdot crossproduct cross cp gradientnabla divsymbol divisionsymbol real imaginary",
  // derivatives
  "diffd flatfrac differential dd variation var derivative dv partialderivative pderivative pdv functionalderivative fderivative fdv",
  // operators (several redefine base: \sin \log \Re \Im \det \Pr ...)
  "sin sinh arcsin asin cos cosh arccos acos tan tanh arctan atan csc csch arccsc acsc sec sech arcsec asec cot coth arccot acot exp log ln det Pr tr trace Tr Trace rank erf Residue Res principalvalue pv PV Re Im sine hypsine arcsine asine cosine hypcosine arccosine acosine tangent hyptangent arctangent atangent cosecant hypcosecant arccosecant acosecant secant hypsecant arcsecant asecant cotangent hypcotangent arccotangent acotangent exponential logarithm naturallogarithm determinant Probability",
  // quick quad
  "qqtext qq qcomma qc qcc qif qthen qelse qotherwise qunless qgiven qusing qassume qsince qlet qfor qall qeven qodd qinteger qand qor qas qin",
  // bra-ket
  "bra ket innerproduct ip braket outerproduct dyad ketbra op expectationvalue expval ev matrixelement matrixel mel",
  // matrices
  "matrixquantity mqty pmqty Pmqty bmqty vmqty smallmatrixquantity smqty spmqty sPmqty sbmqty svmqty matrixdeterminant mdet smdet identitymatrix imat xmatrix xmat zeromatrix zmat paulimatrix pmat diagonalmatrix dmat antidiagonalmatrix admat",
]
  .join(" ")
  .split(" ");

/**
 * @typedef {{
 *   macros: readonly string[],
 *   environments?: readonly string[],
 *   overridesBase?: boolean,
 *   options?: Record<string, unknown>,
 *   load: () => Promise<unknown>,
 * }} OptionalPackage
 */

/** @type {Readonly<Record<string, OptionalPackage>>} */
export const OPTIONAL_PACKAGES = Object.freeze({
  mhchem: {
    macros: [
      "ce",
      "pu",
      "mhchemxrightarrow",
      "mhchemxleftarrow",
      "mhchemxleftrightarrow",
      "mhchemxleftrightarrows",
      "mhchemxrightleftharpoons",
      "mhchemxRightleftharpoons",
      "mhchemxLeftrightharpoons",
      "tripledash",
      "mhchemBondTD",
      "mhchemBondTDD",
      "mhchemBondDTD",
      "mhchemlongleftarrow",
      "mhchemlongrightarrow",
      "mhchemlongleftrightarrow",
      "mhchemlongrightleftharpoons",
      "mhchemlongRightleftharpoons",
      "mhchemlongLeftrightharpoons",
      "mhchemlongleftrightarrows",
      "mhchemrightarrow",
      "mhchemleftarrow",
      "mhchemleftrightarrow",
    ],
    load: () =>
      import("@mathjax/src/mjs/input/tex/mhchem/MhchemConfiguration.js"),
  },
  physics: {
    macros: PHYSICS_MACROS,
    environments: ["smallmatrix"],
    // Redefines \div, \Re, \Im, \sin ... so it must take precedence over
    // base even though it registers after it.
    overridesBase: true,
    options: { physics: { italicdiff: false, arrowdel: false } },
    load: () =>
      import("@mathjax/src/mjs/input/tex/physics/PhysicsConfiguration.js"),
  },
  cancel: {
    macros: ["cancel", "bcancel", "xcancel", "cancelto"],
    load: () =>
      import("@mathjax/src/mjs/input/tex/cancel/CancelConfiguration.js"),
  },
  color: {
    macros: ["color", "textcolor", "definecolor", "colorbox", "fcolorbox"],
    load: () =>
      import("@mathjax/src/mjs/input/tex/color/ColorConfiguration.js"),
  },
  gensymb: {
    // Units the way KaTeX writes them (\degree is built into KaTeX).
    macros: ["degree", "celsius", "micro", "ohm", "perthousand"],
    load: () =>
      import("@mathjax/src/mjs/input/tex/gensymb/GensymbConfiguration.js"),
  },
  boldsymbol: {
    macros: ["boldsymbol"],
    load: () =>
      import(
        "@mathjax/src/mjs/input/tex/boldsymbol/BoldsymbolConfiguration.js"
      ),
  },
});

/** Packages that are on unless build.config.yaml turns them off. */
export const DEFAULT_PACKAGES = Object.freeze({
  mhchem: true,
  physics: false,
  cancel: true,
  color: true,
  gensymb: true,
  boldsymbol: true,
});

const escapeRegExp = (/** @type {string} */ name) =>
  name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @type {Map<string, RegExp>} */
const detectors = new Map();

/**
 * The regex matching any use of `name`'s macros or environments.
 * @param {string} name
 */
function detector(name) {
  let re = detectors.get(name);
  if (!re) {
    const pkg = OPTIONAL_PACKAGES[name];
    const parts = [
      `\\\\(?:${pkg.macros.map(escapeRegExp).join("|")})(?![a-zA-Z])`,
    ];
    if (pkg.environments?.length) {
      parts.push(
        `\\\\begin\\s*\\{(?:${pkg.environments.map(escapeRegExp).join("|")})\\}`,
      );
    }
    re = new RegExp(parts.join("|"));
    detectors.set(name, re);
  }
  return re;
}

/**
 * `tex` followed by the definitions of the site macros it uses, and of
 * the macros those use in turn, so a package needed only inside a macro
 * (`\\water` defined as `\\ce{H2O}`) is still found.
 *
 * @param {string} tex
 * @param {Readonly<Record<string, string | readonly [string, ...unknown[]]>>} macros
 */
export function withMacroDefinitions(tex, macros) {
  const names = Object.keys(macros);
  if (names.length === 0 || !tex.includes("\\")) return tex;
  const parts = [tex];
  const seen = new Set();
  for (let i = 0; i < parts.length; i++) {
    for (const [, name] of (parts[i] ?? "").matchAll(/\\([a-zA-Z]+)/g)) {
      if (!name || seen.has(name) || !Object.hasOwn(macros, name)) continue;
      seen.add(name);
      const value = macros[name];
      const body = Array.isArray(value) ? value[0] : value;
      if (typeof body === "string") parts.push(body);
    }
  }
  return parts.join("\n");
}

/**
 * The enabled optional packages `tex` uses, directly or through a site
 * macro's definition.
 * @param {string} tex
 * @param {Record<string, boolean>} enabled
 * @param {Readonly<Record<string, string | readonly [string, ...unknown[]]>>} [macros]
 * @returns {string[]}
 */
export function packagesUsedBy(tex, enabled, macros = {}) {
  if (!tex.includes("\\")) return [];
  const source = withMacroDefinitions(tex, macros);
  return Object.keys(OPTIONAL_PACKAGES).filter(
    (name) => enabled[name] && detector(name).test(source),
  );
}

/** @type {WeakMap<object, Map<string, Promise<void>>>} */
const registered = new WeakMap();

/**
 * Imports and registers each named package on `texJax` once. Concurrent
 * callers share the same promise.
 *
 * @param {any} texJax a MathJax TeX input jax
 * @param {string[]} names
 * @returns {Promise<void>}
 */
export function registerPackages(texJax, names) {
  let done = registered.get(texJax);
  if (!done) {
    done = new Map();
    registered.set(texJax, done);
  }
  const pending = [];
  for (const name of names) {
    let promise = done.get(name);
    if (!promise) {
      const pkg = OPTIONAL_PACKAGES[name];
      promise = pkg.load().then(() => {
        const config = ConfigurationHandler.get(name);
        if (pkg.overridesBase && config) {
          // ParserConfiguration.append() falls back to config.priority;
          // one step ahead of the default (5) puts these macro tables
          // before base's.
          Object.defineProperty(config, "priority", { value: 4 });
        }
        texJax.configuration.add(name, texJax, pkg.options ?? {});
      });
      done.set(name, promise);
    }
    pending.push(promise);
  }
  return Promise.all(pending).then(() => undefined);
}
