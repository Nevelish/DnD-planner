import "server-only";

// Pathbuilder 2e has no official API. Its "Export JSON" gives a build a
// numeric ID, and this public endpoint returns { success, build } for it:
// the same one Foundry's and Fantasy Grounds' Pathbuilder importers use. It
// is best-effort like the D&D Beyond import: it can change without notice,
// and the hand-entered roster fields are always kept if it fails.
//
// Pathbuilder sits behind Cloudflare's bot check, which turns away requests
// from servers ("Just a moment..."). So the player's browser fetches the build,
// as Pathmuncher does in Foundry, and hands the reply to the server, which
// reads it with readPathbuilderReply. Fetching from the server is only the
// fallback, for if Pathbuilder ever lets it through.
// PATHBUILDER_API_URL is only for the tests, which run a fake Pathbuilder.
export const PATHBUILDER_BUILD_URL = process.env.PATHBUILDER_API_URL || "https://pathbuilder2e.com/json.php";
const BUILD_URL = PATHBUILDER_BUILD_URL;
// Some hosts turn away requests with no browser-like User-Agent.
const USER_AGENT = "Mozilla/5.0 (compatible; DnD-planner; +https://github.com/Nevelish/DnD-planner)";

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

export { parseBuildId } from "@/features/characters/pathbuilderId";

type PathbuilderBuild = {
  name?: unknown;
  class?: unknown;
  level?: unknown;
  ancestry?: unknown;
  heritage?: unknown;
  background?: unknown;
};

export type PathbuilderFetchResult =
  | {
      status: "SUCCESS";
      snapshot: unknown;
      name?: string;
      className?: string;
      level?: number;
      ancestry?: string;
      heritage?: string;
      background?: string;
    }
  /** "PRIVATE": Pathbuilder has no build with that ID. */
  | { status: "PRIVATE" | "FAILED" };

/** A non-empty string from the build, cut to what the roster field holds. */
const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;

export async function fetchPathbuilderBuild(buildId: string): Promise<PathbuilderFetchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${BUILD_URL}?id=${encodeURIComponent(buildId)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    });
    if (!res.ok) {
      console.warn(`[pathbuilder] build ${buildId}: HTTP ${res.status} ${res.statusText}`);
      return { status: "FAILED" };
    }
    const body = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(body.replace(/^\uFEFF/, ""));
    } catch {
      console.warn(`[pathbuilder] build ${buildId}: not JSON: ${body.slice(0, 120).replace(/\s+/g, " ")}`);
      return { status: "FAILED" };
    }
    return readPathbuilderReply(json);
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}${error.cause ? ` (${String((error.cause as Error).message ?? error.cause)})` : ""}` : String(error);
    console.warn(`[pathbuilder] build ${buildId}: request failed: ${reason}`);
    return { status: "FAILED" };
  } finally {
    clearTimeout(timeout);
  }
}

/** Reads json.php's reply: { success, build }, or (like Pathmuncher) a bare build. */
export function readPathbuilderReply(json: unknown): PathbuilderFetchResult {
  if (!isObject(json) || json.success === false) return { status: "PRIVATE" };
  const build = (isObject(json.build) ? json.build : json) as PathbuilderBuild;
  if (typeof build.name !== "string" && typeof build.class !== "string") return { status: "PRIVATE" };

  const level = Number(build.level);
  return {
    status: "SUCCESS",
    snapshot: build,
    name: text(build.name, 80),
    className: text(build.class, 60),
    level: Number.isInteger(level) && level >= 1 && level <= 20 ? level : undefined,
    ancestry: text(build.ancestry, 60),
    heritage: text(build.heritage, 60),
    background: text(build.background, 60),
  };
}
