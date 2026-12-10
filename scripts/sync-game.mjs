import { appendFile, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const GAME_REPOSITORY = "tanawutmalirum29-ux/ZombiesVsTowers";
const upstream = `https://github.com/${GAME_REPOSITORY}.git`;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shaPattern = /^[a-f0-9]{40}$/;
const buildPattern = /^[a-f0-9]{64}$/;
const git = (args, cwd = root) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

export function validateSnapshot(value) {
  if (!value || value.repository !== GAME_REPOSITORY || !shaPattern.test(value.sha) || !buildPattern.test(value.buildId)) {
    throw new Error("The preview catalog must identify the expected game repository, exact commit and build fingerprint.");
  }
  return value;
}

export function sameSnapshot(expected, actual) {
  return actual?.repository === GAME_REPOSITORY && actual.sha === expected.sha && actual.buildId === expected.buildId;
}

export function hasValidatedDeployment(expected, deployed, lock) {
  // A platform build can finish before the synchronization job reaches its
  // browser gate. Only a marker for this exact tested preview may skip it.
  return sameSnapshot(expected, deployed) && lock?.ref === "main" && sameSnapshot(expected, lock);
}

export function catalogUrl(site, fingerprint) {
  const base = new URL(site);
  if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
    throw new Error("PREVIEW_URL must be a public HTTPS base URL without credentials, query or fragment.");
  }
  base.pathname = `${base.pathname.replace(/\/$/, "")}/catalog.json`;
  base.searchParams.set("check", fingerprint);
  return base.href;
}

export async function readDeployedSnapshot(site, fingerprint, fetcher = fetch) {
  const response = await fetcher(catalogUrl(site, fingerprint), {
    headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Live catalog request failed with HTTP ${response.status}.`);
  const value = await response.json();
  if (value.repository !== GAME_REPOSITORY || !shaPattern.test(value.sha)) throw new Error("The live URL does not serve this game's catalog.");
  // Old deployments have no buildId. They are stale, not a successful verification.
  return value;
}

export async function verifyDeployment(expected, site, {
  attempts = 40,
  intervalMs = 15000,
  timeoutMs = 600000,
  fetcher = fetch,
  wait = ms => new Promise(done => setTimeout(done, ms)),
  report = message => console.log(message),
} = {}) {
  validateSnapshot(expected);
  if (!site) throw new Error("Deployment was requested but cannot be verified: configure PREVIEW_URL or preview-config.json.");
  catalogUrl(site, expected.buildId);
  const deadline = Date.now() + timeoutMs;
  let last = "No live catalog was received.";
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const current = await readDeployedSnapshot(site, `${expected.buildId}-${Date.now()}`, fetcher);
      if (sameSnapshot(expected, current)) return current;
      last = `Live game ${current.sha.slice(0, 12)}, build ${current.buildId?.slice(0, 12) || "unversioned"}.`;
    } catch (error) {
      last = error.message;
    }
    report(`Waiting for verified publication (${attempt + 1}/${attempts}): ${last}`);
    if (Date.now() >= deadline) break;
    if (attempt + 1 < attempts) await wait(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
  }
  throw new Error(`Cloudflare did not publish game ${expected.sha.slice(0, 12)} and build ${expected.buildId.slice(0, 12)} before the deadline. ${last}`);
}

async function output(name, value) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function summary(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
}

async function siteUrl() {
  if (process.env.PREVIEW_URL?.trim()) return process.env.PREVIEW_URL.trim();
  try {
    return JSON.parse(await readFile(resolve(root, "preview-config.json"), "utf8")).url || "";
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
}

async function localSnapshot() {
  const catalog = validateSnapshot(JSON.parse(await readFile(resolve(root, "dist/catalog.json"), "utf8")));
  if (process.env.GAME_REF && catalog.sha !== process.env.GAME_REF) throw new Error("The tested catalog does not match the upstream commit selected by this workflow.");
  return catalog;
}

async function lockedGameSnapshot() {
  try {
    return JSON.parse(await readFile(resolve(root, "game-source.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

export async function publishValidatedSnapshot(catalog, {
  cwd = root,
  expectedHead,
  now = new Date(),
  runGit = args => git(args, cwd),
} = {}) {
  validateSnapshot(catalog);
  if (!shaPattern.test(expectedHead)) throw new Error("An exact tested preview commit is required before publishing.");
  if (runGit(["status", "--porcelain"])) throw new Error("Publish requires a clean preview checkout; refusing to include unrelated changes.");
  if (runGit(["rev-parse", "HEAD"]) !== expectedHead) throw new Error("The preview checkout changed after validation; rerun synchronization.");
  runGit(["fetch", "--no-tags", "origin", "refs/heads/main"]);
  if (runGit(["rev-parse", "FETCH_HEAD"]) !== expectedHead) throw new Error("Preview main changed during validation; rerun synchronization against the new version.");
  await writeFile(resolve(cwd, "game-source.json"), JSON.stringify({
    repository: GAME_REPOSITORY,
    ref: "main",
    sha: catalog.sha,
    buildId: catalog.buildId,
    validatedAt: now.toISOString(),
  }, null, 2) + "\n");
  runGit(["config", "user.name", "github-actions[bot]"]);
  runGit(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  runGit(["add", "--", "game-source.json"]);
  runGit(["commit", "-m", `Sync verified game ${catalog.sha.slice(0, 12)}`]);
  // A normal fast-forward push supplies the third-party Cloudflare Git integration
  // with a real deployment trigger. Never force-push over concurrent work.
  runGit(["push", "origin", "HEAD:refs/heads/main"]);
  return runGit(["rev-parse", "HEAD"]);
}

export async function requestOptionalHook(hook = process.env.CLOUDFLARE_DEPLOY_HOOK, {
  fetcher = fetch,
  warn = message => console.warn(`::warning::${message}`),
} = {}) {
  if (!hook) return false;
  // The committed marker already triggered Git integration. An optional hook
  // cannot prevent the following mandatory check of what actually went live.
  // Report only fixed messages: URLs and transport errors may contain secrets.
  let failure;
  try {
    if (new URL(hook).protocol !== "https:") failure = "The optional Cloudflare hook must use HTTPS.";
  } catch { failure = "The optional Cloudflare hook URL is invalid."; }
  if (!failure) {
    try {
      const response = await fetcher(hook, { method: "POST", signal: AbortSignal.timeout(30000) });
      if (response.ok) return true;
      failure = `The optional Cloudflare deploy hook returned HTTP ${response.status}.`;
    } catch { failure = "The optional Cloudflare deploy hook could not be reached."; }
  }
  warn(`${failure} Git integration was triggered; live publication must still be verified.`);
  return false;
}

async function main(command) {
  if (command === "resolve") {
    const match = git(["ls-remote", "--exit-code", upstream, "refs/heads/main"]).match(/^([a-f0-9]{40})\s+refs\/heads\/main$/);
    if (!match) throw new Error("Could not resolve the current game main commit.");
    await output("sha", match[1]);
    await summary(`Upstream game selected for validation: \`${match[1]}\`.`);
    return;
  }
  if (command === "preflight") {
    const selected = process.env.GAME_REF;
    if (!shaPattern.test(selected || "")) throw new Error("Preflight requires the exact upstream main commit.");
    // Only a scheduled poll can skip expensive checks, and only when the
    // validated marker and PUBLIC deployment match this exact upstream SHA.
    // Preview-code pushes and manual dispatches always validate everything.
    let needsBuild = true;
    if (process.env.GITHUB_EVENT_NAME === "schedule") {
      const locked = await lockedGameSnapshot();
      if (locked?.ref === "main" && locked.sha === selected && buildPattern.test(locked.buildId || "")) {
        try {
          const site = await siteUrl();
          if (site) {
            const live = await readDeployedSnapshot(site, locked.buildId + "-" + Date.now());
            needsBuild = !hasValidatedDeployment(
              { repository: GAME_REPOSITORY, sha: selected, buildId: locked.buildId }, live, locked
            );
          }
        } catch (error) {
          console.log("Published snapshot could not be verified: " + error.message);
        }
      }
    }
    await output("needs_build", String(needsBuild));
    await summary(needsBuild
      ? "Validating latest source " + selected + " before publication."
      : "Already deployed and verified source " + selected + "; skipping this scheduled build.");
    return;
  }
  const catalog = await localSnapshot();
  if (command === "probe") {
    let deployed;
    const site = await siteUrl();
    if (!site) throw new Error("Automatic synchronization needs PREVIEW_URL or preview-config.json to verify publication.");
    catalogUrl(site, catalog.buildId);
    try { deployed = await readDeployedSnapshot(site, `${catalog.buildId}-${Date.now()}`); }
    catch (error) { console.log(`Live catalog has not been verified: ${error.message}`); }
    // A manual/platform deployment may be current before browser validation.
    // Require its exact tested marker, including runtime changes at the same SHA.
    const current = hasValidatedDeployment(catalog, deployed, await lockedGameSnapshot());
    await output("needs_deploy", String(!current));
    await summary(current ? `Live preview already matches game \`${catalog.sha}\` and build \`${catalog.buildId}\`.` : `A verified deployment is needed for game \`${catalog.sha}\` and build \`${catalog.buildId}\`.`);
    return;
  }
  if (command === "publish") {
    if (process.env.GITHUB_REF !== "refs/heads/main") throw new Error("Automatic publication is allowed only from preview main.");
    const revision = await publishValidatedSnapshot(catalog, { expectedHead: process.env.GITHUB_SHA });
    await output("commit", revision);
    await summary(`Committed validated source as \`${revision}\`. Cloudflare Git integration has been triggered; publication is still being verified.`);
    await requestOptionalHook();
    return;
  }
  if (command === "verify") {
    await verifyDeployment(catalog, await siteUrl());
    await summary(`Verified live publication: game \`${catalog.sha}\`, build \`${catalog.buildId}\`. Images, styles and code share this snapshot.`);
    return;
  }
  throw new Error("Usage: node scripts/sync-game.mjs resolve|preflight|probe|publish|verify");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv[2]).catch(error => {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  });
}
