import "server-only";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { formatDateOnlyForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";
import { openingOf, rankMatches, searchTerms, snippetOf, type SearchSnippet } from "@/lib/fuzzySearch";
import { campaignTerms } from "@/lib/campaignTerms";

const MAX_PER_GROUP = 20;

export type { SearchSnippet };

export type SearchHit = {
  id: string;
  title: string;
  /** Where it is: "Party notebook", "Session prep", a session's date… */
  where: string;
  href: string;
  snippet: SearchSnippet | null;
};

export type SearchResults = {
  q: string;
  pages: SearchHit[];
  recaps: SearchHit[];
  sessions: SearchHit[];
  characters: SearchHit[];
};

/** `rows` in the order of `scores` (best match first). */
function byScore<T extends { id: string }>(rows: T[], scores: Map<string, number>) {
  return rows.filter((r) => scores.has(r.id)).sort((a, b) => scores.get(b.id)! - scores.get(a.id)!);
}

/**
 * Searches one campaign for whoever is looking, through only what they can
 * already see elsewhere:
 * - notebook pages: their own notebook (the DM notebook, including session
 *   prep, for the DM; their private one for a player) and the party notebook.
 *   Never another player's private notebook, for the DM either.
 * - recaps of played sessions, which everyone in the campaign can read.
 * - sessions: title, in-world date, notes for players and place. Drafts only for the DM.
 * - characters on the roster.
 *
 * Which rows each person may see is decided here, with Prisma; the fuzzy
 * matching (lib/fuzzySearch.ts) only ever scores those rows.
 */
export async function searchCampaign(input: {
  campaignId: string;
  viewer: { userId: string; isDM: boolean };
  query: string;
  prefs: DateTimePrefs;
}): Promise<SearchResults | null> {
  const q = input.query.trim().slice(0, 100);
  const terms = searchTerms(q);
  if (terms.length === 0) return null;
  const { campaignId, viewer, prefs } = input;
  const base = `/campaigns/${campaignId}`;

  const visible = {
    pages: {
      campaignId,
      OR: [viewer.isDM ? { kind: "DM", ownerId: null } : { kind: "PERSONAL", ownerId: viewer.userId }, { kind: "PARTY" }],
    } satisfies Prisma.NotebookPageWhereInput,
    recaps: { campaignId, status: "COMPLETED", recap: { not: null } } satisfies Prisma.SessionProposalWhereInput,
    sessions: {
      campaignId,
      ...(viewer.isDM ? {} : { status: { not: "DRAFT" } }),
    } satisfies Prisma.SessionProposalWhereInput,
    characters: { campaignId } satisfies Prisma.CharacterWhereInput,
  };
  const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);

  const [pageIds, recapIds, sessionIds, characterIds] = await Promise.all([
    prisma.notebookPage.findMany({ where: visible.pages, select: { id: true } }).then(idsOf),
    prisma.sessionProposal.findMany({ where: visible.recaps, select: { id: true } }).then(idsOf),
    prisma.sessionProposal.findMany({ where: visible.sessions, select: { id: true } }).then(idsOf),
    prisma.character.findMany({ where: visible.characters, select: { id: true } }).then(idsOf),
  ]);
  const [pageScores, recapScores, sessionScores, characterScores] = await Promise.all([
    rankMatches("page", pageIds, terms, MAX_PER_GROUP),
    rankMatches("recap", recapIds, terms, MAX_PER_GROUP),
    rankMatches("session", sessionIds, terms, MAX_PER_GROUP),
    rankMatches("character", characterIds, terms, MAX_PER_GROUP),
  ]);
  const matched = (scores: Map<string, number>) => ({ in: [...scores.keys()] });

  // Loaded with the same visibility filters again, so nothing else can slip in.
  const [pages, recaps, sessions, characters] = await Promise.all([
    prisma.notebookPage.findMany({
      where: { ...visible.pages, id: matched(pageScores) },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        kind: true,
        title: true,
        content: true,
        sessionProposal: { select: { title: true, startsAt: true } },
      },
    }),
    prisma.sessionProposal.findMany({
      where: { ...visible.recaps, id: matched(recapScores) },
      orderBy: { startsAt: "desc" },
      select: { id: true, title: true, startsAt: true, recap: true },
    }),
    prisma.sessionProposal.findMany({
      where: { ...visible.sessions, id: matched(sessionScores) },
      orderBy: { startsAt: "desc" },
      select: { id: true, title: true, startsAt: true, status: true, description: true, location: true, inWorldDate: true },
    }),
    prisma.character.findMany({
      where: { ...visible.characters, id: matched(characterScores) },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        class: true,
        level: true,
        race: true,
        notes: true,
        member: { select: { user: { select: { name: true } } } },
      },
    }),
  ]);

  const day = (date: Date) => formatDateOnlyForUser(date, prefs);
  const { gm } = await campaignTerms(campaignId);
  const notebookName = { DM: `${gm} notebook`, PERSONAL: "My notebook", PARTY: "Party notebook" } as const;

  return {
    q,
    pages: byScore(pages, pageScores).map((p) => ({
      id: p.id,
      title: p.sessionProposal ? (p.sessionProposal.title ?? day(p.sessionProposal.startsAt)) : p.title,
      where: p.sessionProposal ? `Session prep · ${day(p.sessionProposal.startsAt)}` : notebookName[p.kind],
      href: `${base}/notes${p.kind === "PARTY" ? "/party" : ""}?page=${p.id}`,
      snippet: snippetOf(p.content, terms) ?? openingOf(p.content),
    })),
    recaps: byScore(recaps, recapScores).map((s) => ({
      id: s.id,
      title: s.title || "Session",
      where: `Recap · ${day(s.startsAt)}`,
      href: `${base}/sessions/${s.id}`,
      snippet: snippetOf(s.recap, terms),
    })),
    sessions: byScore(sessions, sessionScores).map((s) => ({
      id: s.id,
      title: s.title || "Session",
      where: `${s.status === "DRAFT" ? "Draft · " : s.status === "CANCELLED" ? "Cancelled · " : ""}${day(s.startsAt)}${s.inWorldDate ? ` · ${s.inWorldDate}` : ""}`,
      href: `${base}/sessions/${s.id}`,
      snippet: snippetOf(s.description, terms) ?? snippetOf(s.location, terms) ?? openingOf(s.description),
    })),
    characters: byScore(characters, characterScores).map((c) => ({
      id: c.id,
      title: c.name,
      where: [`Level ${c.level}`, c.race, c.class, c.member.user.name ? `played by ${c.member.user.name}` : null]
        .filter(Boolean)
        .join(" · "),
      href: `${base}/roster`,
      snippet: snippetOf(c.notes, terms),
    })),
  };
}
