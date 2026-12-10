import "server-only";

// Pathbuilder 2e has no official API. Its "Export JSON" gives a build a
// numeric ID, and this public endpoint returns { success, build } for it:
// the same one Foundry's and Fantasy Grounds' Pathbuilder importers use. It
// is best-effort like the D&D Beyond import: it can change without notice,
// and the hand-entered roster fields are always kept if it fails.
// PATHBUILDER_API_URL is only for the tests, which run a fake Pathbuilder.
const BUILD_URL = process.env.PATHBUILDER_API_URL || "https://pathbuilder2e.com/json.php";
// Some hosts turn away requests with no browser-like User-Agent.
const USER_AGENT = "Mozilla/5.0 (compatible; DnD-planner; +https://github.com/Nevelish/DnD-planner)";

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** A build ID on its own ("123456") or in any link with "id=123456" in it. */
export function parseBuildId(input: string): string | null {
  const text = input.trim();
  if (/^\d{1,10}$/.test(text)) return text;
  const match = text.match(/[?&#]id=(\d{1,10})\b/i);
  return match ? match[1] : null;
}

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
    let json: { success?: unknown; build?: unknown } | null = null;
    try {
      json = JSON.parse(body.replace(/^\uFEFF/, ""));
    } catch {
      console.warn(`[pathbuilder] build ${buildId}: not JSON: ${body.slice(0, 120).replace(/\s+/g, " ")}`);
      return { status: "FAILED" };
    }
    if (!json || typeof json !== "object" || json.success === false) return { status: "PRIVATE" };
    // Like Pathmuncher: the build is under "build", or the reply is the build.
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
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}${error.cause ? ` (${String((error.cause as Error).message ?? error.cause)})` : ""}` : String(error);
    console.warn(`[pathbuilder] build ${buildId}: request failed: ${reason}`);
    return { status: "FAILED" };
  } finally {
    clearTimeout(timeout);
  }
}
