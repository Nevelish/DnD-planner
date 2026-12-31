import "server-only";
import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { recapExcerpt } from "@/features/sessions/recap";

// Forgiving search: typos ("Embrfall"), other word forms ("goblins" for
// "goblin", "rumor" for "rumours") and accents ("motley" for "Mötley").
// Postgres scores each word typed against the text with pg_trgm's
// word_similarity, after lowercasing and dropping accents (unaccent).

const MAX_TERMS = 6;

/** Up to six words; every one has to match somewhere in a result. */
export function searchTerms(q: string) {
  return [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))].slice(0, MAX_TERMS);
}

/** How close a word has to be. Short words are only matched as typed, since
 * with so few letters almost anything looks alike; long ones are allowed a
 * little more, so a typo in a long name still finds it. */
const thresholdOf = (term: string) => (term.length <= 3 ? 1 : term.length >= 7 ? 0.5 : 0.6);

/** 1 when the term is in the text as typed, else how closely some word there matches it. */
function scoreOf(term: string) {
  const t = Prisma.sql`unaccent(lower(${term}))`;
  const exact = Prisma.sql`(CASE WHEN strpos(d.doc, ${t}) > 0 THEN 1.0 ELSE 0.0 END)`;
  return term.length <= 3 ? exact : Prisma.sql`GREATEST(${exact}, word_similarity(${t}, d.doc))`;
}

const TABLES = {
  page: { table: "DmPage", columns: ["title", "content"] },
  recap: { table: "SessionProposal", columns: ["recap"] },
  session: { table: "SessionProposal", columns: ["title", "inWorldDate", "description", "location"] },
  character: { table: "Character", columns: ["name", "class", "race", "notes"] },
} as const;

/**
 * Of the rows with these ids, the ones where every term matches, best
 * matches first, as id → score. Only ever looks at `ids`, which the caller
 * has already limited to what the person may see.
 */
export async function rankMatches(
  kind: keyof typeof TABLES,
  ids: string[],
  terms: string[],
  limit: number,
): Promise<Map<string, number>> {
  if (ids.length === 0 || terms.length === 0) return new Map();
  const { table, columns } = TABLES[kind];
  // Table and column names come from the constant above, never from input.
  const doc = Prisma.raw(`unaccent(lower(${columns.map((c) => `coalesce("${c}", '')`).join(` || ' ' || `)}))`);
  const scores = terms.map(scoreOf);
  const rows = await prisma.$queryRaw<{ id: string; score: number }[]>`
    WITH d AS (SELECT id, ${doc} AS doc FROM ${Prisma.raw(`"${table}"`)} WHERE id = ANY(${ids}))
    SELECT d.id, (${Prisma.join(scores, " + ")})::float8 AS score
    FROM d
    WHERE ${Prisma.join(terms.map((term, i) => Prisma.sql`${scores[i]} >= ${thresholdOf(term)}`), " AND ")}
    ORDER BY score DESC
    LIMIT ${limit}`;
  return new Map(rows.map((r) => [r.id, Number(r.score)]));
}

// ---------- Snippets ----------

const SPECIAL: Record<string, string> = { æ: "ae", ø: "o", œ: "oe", ß: "ss", ð: "d", þ: "th", ł: "l" };

/** Lowercase, without accents, as unaccent(lower(…)) does in Postgres. */
export function plain(text: string) {
  return text
    .toLowerCase()
    .replace(/[æøœßðþł]/g, (c) => SPECIAL[c])
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

function trigrams(word: string) {
  const padded = `  ${word} `;
  const set = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  return set;
}

/** pg_trgm's similarity of two single words. */
function similarity(a: string, b: string) {
  const ta = trigrams(a);
  const tb = trigrams(b);
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

export type SearchSnippet = { before: string; match: string; after: string };

/**
 * A line of plain text around the word that best matches one of the terms,
 * with that word split out so the page can highlight it (whatever its
 * spelling in the text). Null if nothing there matches.
 */
export function snippetOf(markdownOrText: string | null | undefined, terms: string[]): SearchSnippet | null {
  if (!markdownOrText) return null;
  const text = recapExcerpt(markdownOrText, Number.MAX_SAFE_INTEGER);
  const wanted = terms.map(plain);

  let best: { start: number; end: number; score: number } | null = null;
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = plain(m[0]);
    for (const term of wanted) {
      const score = word.includes(term) ? 1 + term.length / 100 : term.length <= 3 ? 0 : similarity(term, word);
      if (score >= 0.3 && (!best || score > best.score)) best = { start: m.index, end: m.index + m[0].length, score };
    }
  }
  if (!best) return null;
  const from = Math.max(0, best.start - 60);
  const to = Math.min(text.length, best.end + 100);
  return {
    before: `${from > 0 ? "…" : ""}${text.slice(from, best.start)}`,
    match: text.slice(best.start, best.end),
    after: `${text.slice(best.end, to)}${to < text.length ? "…" : ""}`,
  };
}

/** The start of a text, for results that matched on something else (a title). */
export function openingOf(markdownOrText: string | null | undefined): SearchSnippet | null {
  const text = markdownOrText ? recapExcerpt(markdownOrText, 160) : "";
  return text ? { before: text, match: "", after: "" } : null;
}
