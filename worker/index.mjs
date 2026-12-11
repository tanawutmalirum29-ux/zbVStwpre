const repository = "tanawutmalirum29-ux/ZombiesVsTowers";
const github = "https://github.com/" + repository;
export const shaPattern = /^[0-9a-f]{40}$/;
export const mime = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  svg: "image/svg+xml",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  woff: "font/woff",
  woff2: "font/woff2",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  flac: "audio/flac",
  ico: "image/x-icon",
};

export function sourcePath(path) {
  const match =
    /^\/upstream\/([0-9a-f]{40})\/(index\.html|(?:scr|assets)\/[\w./-]+)$/.exec(
      path,
    );
  if (
    !match ||
    match[2].split("/").some((part) => !part || part.startsWith("."))
  )
    return null;
  const type = mime[match[2].split(".").pop()];
  return type ? { sha: match[1], file: match[2], type } : null;
}

export async function resolveMain(fetcher) {
  const headers = {
    "User-Agent": "ZVT-field-guide",
    Accept: "application/vnd.github+json",
  };
  try {
    const res = await fetcher(
      "https://api.github.com/repos/" + repository + "/commits/main",
      { headers },
    );
    if (res.ok) {
      const head = await res.json();
      if (shaPattern.test(head.sha))
        return { sha: head.sha, committedAt: head.commit?.committer?.date };
    }
  } catch {
    /* The public Git transport provides an independent fallback. */
  }
  // An anonymous REST rate limit does not prevent reading the public Git ref.
  const refs = await fetcher(
    github + ".git/info/refs?service=git-upload-pack",
    {
      headers: { "User-Agent": "ZVT-field-guide" },
    },
  );
  const found =
    refs.ok &&
    /([a-f0-9]{40}) refs\/heads\/main(?:\0|\r?\n)/.exec(await refs.text());
  if (!found) throw new Error("Game main is unavailable");
  return { sha: found[1] };
}

const failure = (status, message) =>
  new Response(message, { status, headers: { "Cache-Control": "no-store" } });

export async function relay(request, { fetcher = fetch, cache, defer } = {}) {
  const url = new URL(request.url);
  const head = url.pathname === "/api/game-version";
  if (!head && !url.pathname.startsWith("/upstream/")) return null;
  if (!["GET", "HEAD"].includes(request.method))
    return failure(405, "Method not allowed");
  const source = !head && sourcePath(url.pathname);
  if (!head && !source) return failure(404, "Unknown game file");
  const cacheKey = new Request(url.origin + url.pathname);
  try {
    let response = await cache?.match(cacheKey);
    if (!response) {
      if (head) {
        response = Response.json(await resolveMain(fetcher), {
          headers: { "Cache-Control": "public, max-age=60" },
        });
      } else {
        const raw = await fetcher(
          "https://raw.githubusercontent.com/" +
            repository +
            "/" +
            source.sha +
            "/" +
            source.file,
        );
        if (!raw.ok)
          return failure(
            raw.status === 404 ? 404 : 502,
            "Game file unavailable",
          );
        response = new Response(raw.body, {
          headers: {
            "Content-Type": source.type,
            "Cache-Control": "public, max-age=31536000, immutable",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      if (cache && defer) defer(cache.put(cacheKey, response.clone()));
    }
    return request.method === "HEAD"
      ? new Response(null, { headers: response.headers })
      : response;
  } catch {
    return failure(503, "Unable to load the game source");
  }
}

export default {
  async fetch(request, env, ctx) {
    const result = await relay(request, {
      cache: globalThis.caches?.default,
      defer: (operation) => ctx.waitUntil(operation),
    });
    return result || env.ASSETS.fetch(request);
  },
};
