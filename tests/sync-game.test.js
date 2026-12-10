import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  GAME_REPOSITORY, catalogUrl, sameSnapshot, validateSnapshot, hasValidatedDeployment,
  readDeployedSnapshot, verifyDeployment, publishValidatedSnapshot, requestOptionalHook,
} from "../scripts/sync-game.mjs";

const expected = { repository: GAME_REPOSITORY, sha: "a".repeat(40), buildId: "b".repeat(64) };
const response = value => ({ ok: true, json: async () => value });

test("deployment identity requires both exact game revision and preview content", () => {
  assert.equal(sameSnapshot(expected, { ...expected }), true);
  assert.equal(sameSnapshot(expected, { ...expected, buildId: "c".repeat(64) }), false);
  assert.equal(sameSnapshot(expected, { ...expected, sha: "d".repeat(40) }), false);
  assert.equal(sameSnapshot(expected, { repository: GAME_REPOSITORY, sha: expected.sha }), false);
  assert.equal(sameSnapshot(expected, { ...expected, repository: "another/repo" }), false);
  assert.throws(() => validateSnapshot({ ...expected, sha: "main" }), /exact commit/);
});

test("a matching live deployment cannot skip browser checks without its exact validated marker", () => {
  const lock = {...expected, ref: "main"};
  assert.equal(hasValidatedDeployment(expected, {...expected}, lock), true);
  for (const unvalidated of [undefined,
    {repository: GAME_REPOSITORY, ref: "main", sha: expected.sha},
    {...lock, buildId: "c".repeat(64)},
    {...lock, sha: "d".repeat(40)},
    {...lock, repository: "another/repo"},
    {...lock, ref: "preview"},
  ]) {
    assert.equal(hasValidatedDeployment(expected, {...expected}, unvalidated), false);
  }
  assert.equal(hasValidatedDeployment(expected, {...expected, buildId: "c".repeat(64)}, lock), false);
});

test("catalog requests preserve a deployment base path and bypass intermediary caches", async () => {
  const seen = [];
  await readDeployedSnapshot("https://example.com/preview/", expected.buildId, async (...args) => { seen.push(args); return response(expected); });
  const [url, options] = seen[0];
  assert.equal(new URL(url).pathname, "/preview/catalog.json");
  assert.equal(new URL(url).searchParams.get("check"), expected.buildId);
  assert.equal(options.cache, "no-store");
  assert.equal(options.headers["Cache-Control"], "no-cache");
  for (const site of ["http://example.com", "https://user:password@example.com", "https://example.com/?token=secret", "https://example.com/#preview"]) {
    assert.throws(() => catalogUrl(site, expected.buildId));
  }
});

test("a successful redeploy request is not confused with live publication", async () => {
  const old = { ...expected, sha: "c".repeat(40), buildId: "d".repeat(64) };
  let calls = 0, waits = 0;
  const actual = await verifyDeployment(expected, "https://example.com", {
    attempts: 3, report() {},
    fetcher: async () => response(++calls < 3 ? old : expected),
    wait: async () => { waits++; },
  });
  assert.equal(actual.buildId, expected.buildId);
  assert.equal(calls, 3);
  assert.equal(waits, 2);
});

test("stale or unavailable production remains a failed synchronization", async () => {
  const options = { attempts: 2, intervalMs: 0, report() {}, wait: async () => {} };
  await assert.rejects(verifyDeployment(expected, "https://example.com", {
    ...options, fetcher: async () => response({ ...expected, buildId: undefined }),
  }), /did not publish/);
  await assert.rejects(verifyDeployment(expected, "https://example.com", {
    ...options, fetcher: async () => ({ ok: false, status: 503 }),
  }), /HTTP 503/);
  await assert.rejects(verifyDeployment(expected, "", options), /cannot be verified/);
});

test("an unavailable optional hook still proceeds to mandatory live verification without leaking secrets", async () => {
  const secret = "private-deploy-token", warnings = [];
  for (const [hook, fetcher] of [
    [`invalid-${secret}`, async () => assert.fail("invalid URLs must not be called")],
    [`http://example.com/${secret}`, async () => assert.fail("insecure URLs must not be called")],
    [`https://example.com/${secret}`, async () => { throw new Error(secret); }],
    [`https://example.com/${secret}`, async () => ({ok: false, status: 503})],
  ]) {
    assert.equal(await requestOptionalHook(hook, {fetcher, warn: message => warnings.push(message)}), false);
  }
  assert.equal(warnings.length, 4);
  assert.ok(warnings.every(message => !message.includes(secret)));
  assert.ok(warnings.every(message => message.includes("must still be verified")));
  let verified = false;
  await verifyDeployment(expected, "https://example.com", {
    attempts: 1, report() {}, fetcher: async () => { verified = true; return response(expected); },
  });
  assert.equal(verified, true);
  await assert.rejects(verifyDeployment(expected, "https://example.com", {
    attempts: 1, report() {}, fetcher: async () => response({...expected, buildId: undefined}),
  }), /did not publish/);
});

test("an optional hook uses POST, and an absent hook needs no request", async () => {
  const seen = [];
  assert.equal(await requestOptionalHook("", {fetcher: async () => assert.fail("no hook configured")}), false);
  assert.equal(await requestOptionalHook("https://example.com/deploy", {
    fetcher: async (...args) => { seen.push(args); return {ok: true}; },
    warn: () => assert.fail("a successful hook should not warn"),
  }), true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0][1].method, "POST");
  assert.ok(seen[0][1].signal instanceof AbortSignal);
});

const run = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function repositoryFixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "preview-sync-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bare = join(dir, "remote.git"), work = join(dir, "work");
  run(dir, ["init", "--bare", "--initial-branch=main", bare]);
  run(dir, ["clone", bare, work]);
  run(work, ["config", "user.name", "Preview test"]);
  run(work, ["config", "user.email", "preview-test@example.invalid"]);
  await writeFile(join(work, "base.txt"), "original\n");
  run(work, ["add", "base.txt"]);
  run(work, ["commit", "-m", "Initial preview"]);
  run(work, ["push", "origin", "main"]);
  return { dir, bare, work, head: run(work, ["rev-parse", "HEAD"]) };
}

test("validated content gets a real fast-forward Git integration trigger", async t => {
  const fixture = await repositoryFixture(t);
  const revision = await publishValidatedSnapshot(expected, {
    cwd: fixture.work, expectedHead: fixture.head, now: new Date("2026-12-10T03:30:00Z"),
  });
  const source = JSON.parse(await readFile(join(fixture.work, "game-source.json"), "utf8"));
  assert.equal(source.sha, expected.sha);
  assert.equal(source.buildId, expected.buildId);
  assert.equal(source.ref, "main");
  assert.equal(source.validatedAt, "2026-12-10T03:30:00.000Z");
  assert.equal(run(fixture.work, ["diff-tree", "--no-commit-id", "--name-only", "-r", revision]), "game-source.json");
  assert.equal(run(fixture.bare, ["rev-parse", "refs/heads/main"]), revision);
  assert.equal(run(fixture.work, ["rev-parse", "HEAD^"]), fixture.head);
});

test("a failed deployment can be retried without a new upstream commit", async t => {
  const fixture = await repositoryFixture(t);
  const revision = await publishValidatedSnapshot(expected, {
    cwd: fixture.work, expectedHead: fixture.head, now: new Date("2026-12-10T03:30:00Z"),
  });
  const retry = await publishValidatedSnapshot(expected, {
    cwd: fixture.work, expectedHead: revision, now: new Date("2026-12-10T03:45:00Z"),
  });
  assert.notEqual(retry, revision);
  const source = JSON.parse(await readFile(join(fixture.work, "game-source.json"), "utf8"));
  assert.equal(source.sha, expected.sha);
  assert.equal(source.buildId, expected.buildId);
});

test("synchronization refuses to publish over concurrent work on main", async t => {
  const fixture = await repositoryFixture(t), second = join(fixture.dir, "owner");
  run(fixture.dir, ["clone", fixture.bare, second]);
  run(second, ["config", "user.name", "Preview owner"]);
  run(second, ["config", "user.email", "preview-owner@example.invalid"]);
  await writeFile(join(second, "owner-change.txt"), "keep this work\n");
  run(second, ["add", "owner-change.txt"]);
  run(second, ["commit", "-m", "Concurrent owner update"]);
  run(second, ["push", "origin", "main"]);
  const newest = run(second, ["rev-parse", "HEAD"]);
  await assert.rejects(publishValidatedSnapshot(expected, { cwd: fixture.work, expectedHead: fixture.head }), /main changed during validation/);
  assert.equal(run(fixture.bare, ["rev-parse", "refs/heads/main"]), newest);
  await assert.rejects(readFile(join(fixture.work, "game-source.json")), { code: "ENOENT" });
});

test("publishing never stages unrelated or untested local edits", async t => {
  const fixture = await repositoryFixture(t);
  await writeFile(join(fixture.work, "base.txt"), "unfinished owner edit\n");
  await assert.rejects(publishValidatedSnapshot(expected, { cwd: fixture.work, expectedHead: fixture.head }), /clean preview checkout/);
  assert.equal(run(fixture.bare, ["rev-parse", "refs/heads/main"]), fixture.head);
  assert.equal(await readFile(join(fixture.work, "base.txt"), "utf8"), "unfinished owner edit\n");
});
