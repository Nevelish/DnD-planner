import "server-only";

// Pathbuilder 2e has no official API. Its "Export JSON" gives a build a
// numeric ID, and this public endpoint returns { success, build } for it:
// the same one Foundry's and Fantasy Grounds' Pathbuilder importers use. It
// is best-effort like the D&D Beyond import: it can change without notice,
// and the hand-entered roster fields are always kept if it fails.
// PATHBUILDER_API_URL is only for the tests, which run a fake Pathbuilder.
const BUILD_URL = process.env.PATHBUILDER_API_URL || "https://pathbuilder2e.com/json.php";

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
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${BUILD_URL}?id=${encodeURIComponent(buildId)}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { status: "FAILED" };
    const json = (await res.json().catch(() => null)) as { success?: unknown; build?: PathbuilderBuild } | null;
    if (!json || typeof json !== "object") return { status: "FAILED" };
    const build = json.build;
    if (json.success !== true || !build || typeof build !== "object") return { status: "PRIVATE" };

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
  } catch {
    return { status: "FAILED" };
  } finally {
    clearTimeout(timeout);
  }
}
