import "server-only";
import type { CharacterSheetSource } from "@prisma/client";

import { fetchDndBeyondCharacter, parseCharacterId } from "@/features/characters/dndbeyond";
import { fetchPathbuilderBuild, parseBuildId, readPathbuilderReply } from "@/features/characters/pathbuilder";

/** What a sheet fills in on the roster. Missing fields keep what's there. */
export type SheetFields = {
  name?: string;
  className?: string;
  level?: number;
  race?: string;
  heritage?: string;
  background?: string;
  portraitUrl?: string;
};

export type SheetFetchResult = ({ status: "SUCCESS"; snapshot: unknown } & SheetFields) | { status: "PRIVATE" | "FAILED" };

type Site = {
  parseId: (input: string) => string | null;
  fetch: (id: string) => Promise<SheetFetchResult>;
  /** Reads a reply the player's browser fetched, for sites that turn servers away. */
  fromBrowser?: (reply: unknown) => SheetFetchResult;
  /** Shown when what was pasted isn't a link or ID for this site. */
  badLink: string;
  /** Shown for "PRIVATE" and "FAILED". */
  private: string;
  failed: string;
};

export const SHEET_SITES: Record<CharacterSheetSource, Site> = {
  DNDBEYOND: {
    parseId: parseCharacterId,
    fetch: async (id) => {
      const r = await fetchDndBeyondCharacter(id);
      return r.status === "SUCCESS" ? { ...r, portraitUrl: r.avatarUrl } : r;
    },
    badLink: "That doesn't look like a D&D Beyond character URL.",
    private: "That character sheet is private. Make it public on D&D Beyond, or keep editing it manually here.",
    failed: "Couldn't reach D&D Beyond right now. Your manual details are unchanged.",
  },
  PATHBUILDER: {
    parseId: parseBuildId,
    fetch: async (id) => {
      const r = await fetchPathbuilderBuild(id);
      return r.status === "SUCCESS" ? { ...r, race: r.ancestry } : r;
    },
    fromBrowser: (reply) => {
      const r = readPathbuilderReply(reply);
      return r.status === "SUCCESS" ? { ...r, race: r.ancestry } : r;
    },
    badLink:
      "That doesn't look like a Pathbuilder build ID. In Pathbuilder, export your character as JSON and paste the number it gives you.",
    private: "Pathbuilder doesn't have a build with that ID. Export it as JSON again and paste the new ID.",
    failed: "Couldn't reach Pathbuilder right now. Your manual details are unchanged.",
  },
};
