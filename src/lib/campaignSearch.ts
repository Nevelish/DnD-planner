import "server-only";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { recapExcerpt } from "@/lib/recap";
import { formatDateOnlyForUser, type DateTimePrefs } from "@/lib/sessionDateFormat";

const MAX_PER_GROUP = 20;
const MAX_TERMS = 6;

export type SearchSnippet = { before: string; match: string; after: string };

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

/** Up to six words; every one has to appear somewhere in a result. */
function termsOf(q: string) {
  return [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, MAX_TERMS);
}

/** Matches when every term is in at least one of `fields`. */
function allTermsIn<T extends string>(terms: string[], fields: T[]) {
  return {
    AND: terms.map((term) => ({
      OR: fields.map((field) => ({ [field]: { contains: term, mode: "insensitive" } })),
    })),
  };
}

/** A line of plain text around the first term found, with that term split
 * out so the page can highlight it. Null if no term is in the text. */
function snippetOf(markdownOrText: string | null | undefined, terms: string[]): SearchSnippet | null {
  if (!markdownOrText) return null;
  const text = recapExcerpt(markdownOrText, Number.MAX_SAFE_INTEGER);
  const lower = text.toLowerCase();
  let at = -1;
  let term = "";
  for (const t of terms) {
    const i = lower.indexOf(t);
    if (i >= 0 && (at < 0 || i < at)) [at, term] = [i, t];
  }
  if (at < 0) return null;
  const start = Math.max(0, at - 60);
  const end = Math.min(text.length, at + term.length + 100);
  return {
    before: `${start > 0 ? "…" : ""}${text.slice(start, at)}`,
    match: text.slice(at, at + term.length),
    after: `${text.slice(at + term.length, end)}${end < text.length ? "…" : ""}`,
  };
}

/** The start of a text, for results that matched on their title. */
function openingOf(markdownOrText: string | null | undefined): SearchSnippet | null {
  const text = markdownOrText ? recapExcerpt(markdownOrText, 160) : "";
  return text ? { before: text, match: "", after: "" } : null;
}

/**
 * Searches one campaign for whoever is looking, through only what they can
 * already see elsewhere:
 * - notebook pages: their own notebook (the DM notebook, including session
 *   prep, for the DM; their private one for a player) and the party notebook.
 *   Never another player's private notebook, for the DM either.
 * - recaps of played sessions, which everyone in the campaign can read.
 * - sessions: title, notes for players and place. Drafts only for the DM.
 * - characters on the roster.
 */
export async function searchCampaign(input: {
  campaignId: string;
  viewer: { userId: string; isDM: boolean };
  query: string;
  prefs: DateTimePrefs;
}): Promise<SearchResults | null> {
  const q = input.query.trim().slice(0, 100);
  const terms = termsOf(q);
  if (terms.length === 0) return null;
  const { campaignId, viewer, prefs } = input;
  const base = `/campaigns/${campaignId}`;

  const myNotebook: Prisma.NotebookPageWhereInput = viewer.isDM
    ? { kind: "DM", ownerId: null }
    : { kind: "PERSONAL", ownerId: viewer.userId };

  const [pages, recaps, sessions, characters] = await Promise.all([
    prisma.notebookPage.findMany({
      where: {
        campaignId,
        OR: [myNotebook, { kind: "PARTY" }],
        ...allTermsIn(terms, ["title", "content"]),
      },
      orderBy: { updatedAt: "desc" },
      take: MAX_PER_GROUP,
      select: {
        id: true,
        kind: true,
        title: true,
        content: true,
        sessionProposal: { select: { title: true, startsAt: true } },
      },
    }),
    prisma.sessionProposal.findMany({
      where: { campaignId, status: "COMPLETED", recap: { not: null }, ...allTermsIn(terms, ["recap"]) },
      orderBy: { startsAt: "desc" },
      take: MAX_PER_GROUP,
      select: { id: true, title: true, startsAt: true, recap: true },
    }),
    prisma.sessionProposal.findMany({
      where: {
        campaignId,
        ...(viewer.isDM ? {} : { status: { not: "DRAFT" } }),
        ...allTermsIn(terms, ["title", "description", "location"]),
      },
      orderBy: { startsAt: "desc" },
      take: MAX_PER_GROUP,
      select: { id: true, title: true, startsAt: true, status: true, description: true, location: true },
    }),
    prisma.character.findMany({
      where: { campaignId, ...allTermsIn(terms, ["name", "class", "race", "notes"]) },
      orderBy: { name: "asc" },
      take: MAX_PER_GROUP,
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
  const notebookName = { DM: "DM notebook", PERSONAL: "My notebook", PARTY: "Party notebook" } as const;

  return {
    q,
    pages: pages.map((p) => ({
      id: p.id,
      title: p.sessionProposal ? (p.sessionProposal.title ?? day(p.sessionProposal.startsAt)) : p.title,
      where: p.sessionProposal ? `Session prep · ${day(p.sessionProposal.startsAt)}` : notebookName[p.kind],
      href: `${base}/notes${p.kind === "PARTY" ? "/party" : ""}?page=${p.id}`,
      snippet: snippetOf(p.content, terms) ?? openingOf(p.content),
    })),
    recaps: recaps.map((s) => ({
      id: s.id,
      title: s.title || "Session",
      where: `Recap · ${day(s.startsAt)}`,
      href: `${base}/sessions/${s.id}`,
      snippet: snippetOf(s.recap, terms),
    })),
    sessions: sessions.map((s) => ({
      id: s.id,
      title: s.title || "Session",
      where: `${s.status === "DRAFT" ? "Draft · " : s.status === "CANCELLED" ? "Cancelled · " : ""}${day(s.startsAt)}`,
      href: `${base}/sessions/${s.id}`,
      snippet: snippetOf(s.description, terms) ?? snippetOf(s.location, terms) ?? openingOf(s.description),
    })),
    characters: characters.map((c) => ({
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
