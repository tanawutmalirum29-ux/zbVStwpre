import { access, readFile, readdir } from "node:fs/promises";
import { dirname, resolve, relative, sep, posix } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const imagePattern = /\.(?:png|jpe?g|webp|gif|svg|avif)$/i;
const cleanUrl = value => value.split(/[?#]/)[0];
const external = value => /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(value);
const slash = value => value.split(sep).join("/");

export async function walkFiles(directory, prefix = "") {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error(`Snapshot may not contain symlinks: ${prefix}${entry.name}`);
    if (entry.isDirectory()) output.push(...await walkFiles(resolve(directory, entry.name), `${prefix}${entry.name}/`));
    else if (entry.isFile()) output.push(prefix + entry.name);
  }
  return output.sort();
}

export function localPath(root, from, specifier) {
  const path = resolve(root, dirname(from), cleanUrl(specifier));
  const rel = slash(relative(root, path));
  if (rel === ".." || rel.startsWith("../") || rel.startsWith("/")) {
    throw new Error(`Runtime dependency escapes snapshot: ${from} -> ${specifier}`);
  }
  return rel;
}

export function moduleSpecifiers(source) {
  const specifiers = new Set();
  // Static declarations and literal lazy imports are the browser module contract.
  const declarations = /\b(?:import|export)\s+(?:(?:[\w$*{},\s]+)\s+from\s+)?(["'])([^"'\n]+)\1/g;
  for (const match of source.matchAll(declarations)) specifiers.add(match[2]);
  for (const match of source.matchAll(/\bimport\s*\(\s*(["'`])([^"'`]+)\1\s*\)/g)) {
    if (match[2].includes("${")) throw new Error("Computed module imports need a preview adapter contract");
    specifiers.add(match[2]);
  }
  for (const match of source.matchAll(/\bimport\s*\(\s*([^\s])/g)) {
    if (!["\"", "'", "`"].includes(match[1])) throw new Error("Computed module imports need a preview adapter contract");
  }
  return [...specifiers];
}

export async function moduleGraph(root, entries) {
  const sources = new Map(), pending = [...entries];
  while (pending.length) {
    const path = pending.pop();
    if (sources.has(path)) continue;
    let source;
    try { source = await readFile(resolve(root, path), "utf8"); }
    catch { throw new Error(`Preview compatibility check: missing runtime module ${path}`); }
    sources.set(path, source);
    for (const specifier of moduleSpecifiers(source)) {
      if (external(specifier)) throw new Error(`External runtime module requires an explicit adapter: ${path} -> ${specifier}`);
      if (!specifier.startsWith(".")) throw new Error(`Unsupported browser module: ${path} -> ${specifier}`);
      const dependency = localPath(root, path, specifier);
      try { await access(resolve(root, dependency)); }
      catch { throw new Error(`Preview compatibility check: ${path} imports missing ${dependency}`); }
      pending.push(dependency);
    }
  }
  return sources;
}

function jsonStrings(value) {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(jsonStrings);
  return [];
}

export async function discoverAssets(root, entry, modules) {
  const allImages = (await walkFiles(resolve(root, "assets"))).filter(path => imagePattern.test(path));
  const known = new Set(allImages), references = new Map(), stylesheets = [], manifests = new Map();
  const addImage = (path, from) => {
    const clean = posix.normalize(cleanUrl(path));
    if (!known.has(clean)) throw new Error(`Current game asset is missing: ${clean} (${from})`);
    if (!references.has(clean)) references.set(clean, new Set());
    references.get(clean).add(from);
  };
  const assetFrom = (from, value) => {
    if (external(value)) return;
    const path = localPath(root, from, value);
    if (path.startsWith("assets/") && imagePattern.test(cleanUrl(path))) addImage(path.slice(7), from);
  };
  const loadManifest = async path => {
    if (manifests.has(path)) return;
    const text = await readFile(resolve(root, path), "utf8");
    const data = JSON.parse(text); manifests.set(path, data);
    for (const value of jsonStrings(data)) {
      if (!external(value) && imagePattern.test(cleanUrl(value))) assetFrom(path, value);
    }
  };
  const loadStyle = async path => {
    if (stylesheets.includes(path)) return;
    const text = await readFile(resolve(root, path), "utf8");
    for (const match of text.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)) {
      if (!external(match[1])) await loadStyle(localPath(root, path, match[1]));
    }
    stylesheets.push(path);
    for (const match of text.matchAll(/url\(\s*["']?([^\s)'"?#]+(?:[?#][^\s)'"\n]*)?)["']?\s*\)/g)) {
      assetFrom(path, match[1]);
    }
  };
  for (const match of entry.matchAll(/(?:href|src)=["']([^"']+)["']/g)) {
    const value = match[1];
    if (external(value)) continue;
    if (/\.css(?:[?#]|$)/.test(value)) await loadStyle(localPath(root, "index.html", value));
    else assetFrom("index.html", value);
  }
  for (const [path, source] of modules) {
    // Resolve URL bases used by manifests instead of treating their images as old artwork.
    const bases = new Map();
    for (const match of source.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*new URL\(\s*["']([^"']+)["']\s*,\s*import\.meta\.url\s*\)/g)) {
      bases.set(match[1], localPath(root, path, match[2]));
    }
    for (const match of source.matchAll(/new URL\(\s*["']([^"']+)["']\s*,\s*(import\.meta\.url|\w+)\s*\)/g)) {
      const base = match[2] === "import.meta.url" ? path : bases.has(match[2]) ? `${bases.get(match[2])}/__url_base__` : null;
      if (!base || external(match[1])) continue;
      const resolved = localPath(root, base, match[1]);
      if (imagePattern.test(resolved)) assetFrom(base, match[1]);
      if (/^assets\/.*\.json$/.test(resolved)) await loadManifest(resolved);
    }
    // Literal atlas filenames are registry values; resolve only unique existing assets.
    for (const match of source.matchAll(/["']([^"'\n]+\.(?:png|jpe?g|webp|gif|svg|avif))["']/gi)) {
      const value = match[1];
      if (external(value)) continue;
      const candidates = new Set([
        localPath(root, path, value).replace(/^assets\//, ""),
        value.replace(/^(?:\.\/)?assets\//, ""),
        posix.join("art", value),
      ].filter(candidate => known.has(candidate)));
      if (candidates.size > 1) throw new Error(`Ambiguous current artwork reference: ${path} -> ${value}`);
      for (const candidate of candidates) addImage(candidate, path);
    }
  }
  return { allImages, references, stylesheets, manifests, addImage };
}

// When a source loader computes the filename from a tower or zombie type,
// trace its actual image request. Do not duplicate the game's filename maps.
export async function traceRuntimeImages(root, invoke) {
  const original = globalThis.Image;
  const requested = new Set();
  globalThis.Image = class {
    set src(value) { requested.add(String(value)); }
    async decode() { throw new Error("Image tracing does not decode files"); }
  };
  try { await invoke(); }
  finally {
    if (original === undefined) delete globalThis.Image;
    else globalThis.Image = original;
  }
  const assets = resolve(root, "assets");
  const paths = [];
  for (const url of requested) {
    let path;
    try { path = slash(relative(assets, fileURLToPath(url))); }
    catch { throw new Error("Game requested an image outside its local assets: " + url); }
    if (!path || path === ".." || path.startsWith("../") || path.startsWith("/") || !imagePattern.test(path))
      throw new Error("Game requested an unsupported image path: " + url);
    paths.push(path);
  }
  return [...new Set(paths)].sort();
}

// Small balanced CSS reader: braces inside comments and strings do not delimit rules.
export function cssBlocks(css) {
  const blocks = []; let start = 0, opening = -1, depth = 0, quote = "", comment = false, commentStart = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i], next = css[i + 1];
    if (comment) { if (ch === "*" && next === "/") { comment = false; i++; if (!depth && !css.slice(start, commentStart).trim()) start = i + 1; } continue; }
    if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
    if (ch === "/" && next === "*") { comment = true; commentStart = i; i++; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "{" && depth++ === 0) opening = i;
    else if (ch === "}" && --depth === 0) { blocks.push({ selector: css.slice(start, opening).replace(/\/\*[\s\S]*?\*\//g, "").trim(), body: css.slice(opening + 1, i) }); start = i + 1; }
    else if (ch === ";" && depth === 0) start = i + 1;
  }
  return blocks;
}

export async function visualStyles(root, stylesheets) {
  const variables = new Map(), rootRules = [], sources = new Set(), animationRules = [], selected = [];
  const targeted = /\.(?:rank-stars(?:--[\w-]+)?|rank-art|rank-badge(?:--[\w-]+)?|rank-star-bar|field-pickup(?:-[\w-]+)?)(?![\w-])/;
  const variablesIn = text => [...text.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1]);
  const rewrite = (body, path) => body.replace(/url\(\s*(["']?)([^\s)'"\n]+)\1\s*\)/g, (all, quote, value) => {
    if (external(value)) return all;
    return `url("./game/${localPath(root, path, value)}")`;
  });
  for (const path of stylesheets) {
    const css = await readFile(resolve(root, path), "utf8");
    function select(blocks, wrappers = []) {
      const output = [];
      for (const { selector, body } of blocks) {
        if (selector === ":root") {
          const declarations = [];
          for (const match of body.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);?/g)) {
            const item = { name: match[1], value: match[2].trim(), path };
            if (!variables.has(item.name)) variables.set(item.name, []);
            variables.get(item.name).push(item); declarations.push(item);
          }
          rootRules.push({ declarations, wrappers });
        } else if (/^@(?:media|supports|layer|container)\b/.test(selector)) {
          const inner = select(cssBlocks(body), [...wrappers, selector]); if (inner) output.push(`${selector}{\n${inner}\n}`);
        } else if (/^@(?:-webkit-)?keyframes\s/.test(selector)) animationRules.push({ selector, body, path });
        else if (targeted.test(selector)) { output.push(`${selector}{${rewrite(body, path)}}`); sources.add(path); }
      }
      return output.join("\n");
    }
    selected.push(select(cssBlocks(css)));
  }
  let rules = selected.filter(Boolean).join("\n");
  for (const frame of animationRules) {
    const name = frame.selector.split(/\s+/).at(-1);
    if (rules.includes(name)) { rules += `\n${frame.selector}{${frame.body}}`; sources.add(frame.path); }
  }
  const tokenClosure = names => {
    const output = new Set();
    function collect(name) {
      if (output.has(name) || !variables.has(name)) return;
      output.add(name);
      for (const variable of variables.get(name)) variablesIn(variable.value).forEach(collect);
    }
    names.forEach(collect); return output;
  };
  const globalTokens = tokenClosure(["--coin-color", "--gem-color"]);
  const scopedTokens = tokenClosure(variablesIn(rules));
  const tokens = [];
  for (const { declarations, wrappers } of rootRules) for (const [selector, wanted] of [[":root", globalTokens], [".portrait,#fieldLoot", scopedTokens]]) {
    const matching = declarations.filter(item => wanted.has(item.name));
    if (!matching.length) continue;
    matching.forEach(item => sources.add(item.path));
    let block = `${selector}{\n${matching.map(item => `  ${item.name}: ${item.value};`).join("\n")}\n}`;
    for (const wrapper of [...wrappers].reverse()) block = `${wrapper}{\n${block}\n}`;
    tokens.push(block);
  }
  const css = `/* Generated from the current game's loaded stylesheets. Do not edit. */\n${tokens.join("\n")}\n${rules}\n`;
  if (!rules.includes(".rank-stars") || !rules.includes(".field-pickup")) throw new Error("Game visual CSS contract changed: rank stars or field pickups missing");
  return { css, sources: stylesheets.filter(path => sources.has(path)), sha256: sha256(css) };
}

export async function visualAdapter(root) {
  const path = "scr/systems/zombieRuntime.js";
  const source = await readFile(resolve(root, path), "utf8");
  // This is an adapter for the game's local death effect, without invoking its
  // save/reward handlers. A changed upstream expression requires a new contract.
  const calls = [...source.matchAll(/spawnDeathBurst\(\s*z\.x\s*,\s*z\.y\s*,\s*z\.defeatColor\s*\?\?\s*\(\s*z\.isBoss\s*\?\s*(["'])([^"'\\\r\n]+)\1\s*:\s*(["'])([^"'\\\r\n]+)\3\s*\)\s*,\s*!!z\.isBoss\s*\)/g)];
  if (calls.length !== 1) throw new Error(`Game death-color contract changed in ${path}; update the preview adapter before publishing`);
  const colors = { boss: calls[0][2], normal: calls[0][4] };
  const code = `// Generated from ${path}; source colors must not be duplicated in the preview.\nexport const DEATH_COLORS = Object.freeze(${JSON.stringify(colors)});\n`;
  return { code, sources: [path], sha256: sha256(code) };
}
