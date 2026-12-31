import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Foundry VTT: the "Join on Foundry" link, and whether a world is running.
// Foundry answers GET <its address>/api/status with
// {"active": true, "world": "…", "users": 3, …} while a world is launched,
// and {"active": false} on its setup screen.

export type FoundryStatus =
  | { state: "running"; world: string | null; players: number | null }
  | { state: "idle" } // up, but no world launched
  | { state: "down" } // didn't answer
  | { state: "unknown" }; // answered, but not like Foundry (a login page in front of it, say)

/** The address as the DM typed it, tidied: http(s) only. Null if it isn't one. */
export function normalizeFoundryUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

/** Where Foundry's status is: its address without a /join, /game or /setup page. */
function statusUrl(foundryUrl: string) {
  const url = new URL(foundryUrl);
  url.search = "";
  url.pathname = url.pathname.replace(/\/(join|game|setup|auth|players)\/?$/, "").replace(/\/$/, "") + "/api/status";
  return url;
}

function isPrivateAddress(address: string) {
  if (isIP(address) === 6) {
    const a = address.toLowerCase();
    if (a === "::1" || a === "::") return true;
    if (a.startsWith("::ffff:")) return isPrivateAddress(a.slice(7));
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(a);
  }
  const [a, b] = address.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

/**
 * Whether the server may ask this address for its status: https, a name
 * rather than an IP, and only ever on the public internet. The address is
 * set by a campaign's DM, so it mustn't be a way to probe the home network
 * the planner runs on. FOUNDRY_STATUS_ALLOW adds a host:port, for the tests.
 */
async function mayCheck(url: URL) {
  const extra = process.env.FOUNDRY_STATUS_ALLOW;
  if (extra && url.protocol === "http:" && url.host === extra) return true;
  if (url.protocol !== "https:" || isIP(url.hostname)) return false;
  try {
    const addresses = await lookup(url.hostname, { all: true });
    return addresses.length > 0 && !addresses.some((a) => isPrivateAddress(a.address));
  } catch {
    return false;
  }
}

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; status: FoundryStatus }>();

/** Asks Foundry whether a world is running. Remembered for 30 seconds, so
 * a busy page doesn't ask it over and over. Never throws. */
export async function foundryStatus(foundryUrl: string): Promise<FoundryStatus> {
  let url: URL;
  try {
    url = statusUrl(foundryUrl);
  } catch {
    return { state: "unknown" };
  }
  const key = url.toString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.status;

  let status: FoundryStatus;
  if (!(await mayCheck(url))) {
    status = { state: "unknown" };
  } else {
    try {
      const res = await fetch(url, {
        redirect: "manual",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(4000),
        cache: "no-store",
      });
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (!data || typeof data !== "object" || typeof data.active !== "boolean") {
        status = { state: "unknown" };
      } else if (data.active) {
        status = {
          state: "running",
          world: typeof data.world === "string" ? data.world.slice(0, 100) : null,
          players: Number.isInteger(data.users) ? data.users : null,
        };
      } else {
        status = { state: "idle" };
      }
    } catch {
      status = { state: "down" };
    }
  }
  cache.set(key, { at: Date.now(), status });
  return status;
}
