import { prisma } from "@/lib/prisma";
import { PUBLIC_USER_SELECT } from "@/lib/publicUser";
import { requireMembershipForPage } from "@/lib/permissions";
import { CharacterCard } from "@/features/characters/components/character-card";
import { CharacterForm } from "@/features/characters/components/character-form";
import { PartyOverview } from "@/features/characters/components/party-overview";
import { campaignTerms } from "@/features/campaigns/terms";
import { PATHBUILDER_BUILD_URL } from "@/features/characters/pathbuilder";
import { cameTo } from "@/features/sessions/attendance";
import { formatDateOnlyForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";

export default async function RosterPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);

  const terms = await campaignTerms(campaignId);
  const characters = await prisma.character.findMany({
    where: { campaignId },
    include: { member: { include: { user: { select: PUBLIC_USER_SELECT } } } },
    orderBy: { createdAt: "asc" },
  });

  // The GM's party overview (Pathfinder): sessions to award XP for, and the latest awards.
  const overviewXp = terms.partyOverview && membership.role === "DM" ? terms.xp : null;
  const showOverview = overviewXp !== null;
  const [prefs, played, awards] = showOverview
    ? await Promise.all([
        getDateTimePrefs(userId),
        prisma.sessionProposal.findMany({
          where: { campaignId, status: "COMPLETED" },
          orderBy: { startsAt: "desc" },
          take: 6,
          select: {
            id: true,
            title: true,
            startsAt: true,
            attendanceTakenAt: true,
            attendance: { select: { memberId: true } },
            rsvps: { select: { memberId: true, status: true } },
          },
        }),
        prisma.xpAward.findMany({
          where: { campaignId },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: {
            id: true,
            amount: true,
            reason: true,
            createdAt: true,
            session: { select: { title: true, startsAt: true } },
            characters: { select: { character: { select: { name: true } } } },
          },
        }),
      ])
    : [null, [], []];
  const sessionLabel = (s: { title: string | null; startsAt: Date }) =>
    [s.title, prefs && formatDateOnlyForUser(s.startsAt, prefs)].filter(Boolean).join(" · ");
  const xpSessions = played.map((s) => {
    const came = cameTo(s);
    return {
      id: s.id,
      label: sessionLabel(s),
      cameCharacterIds: characters.filter((c) => came.has(c.memberId)).map((c) => c.id),
    };
  });
  const xpAwards = awards.map((a) => ({
    id: a.id,
    amount: a.amount,
    reason: a.reason,
    when: prefs ? formatDateOnlyForUser(a.createdAt, prefs) : "",
    session: a.session ? sessionLabel(a.session) : null,
    names: a.characters.map((c) => c.character.name),
  }));

  const ownCharacter = characters.find((c) => c.memberId === membership.id);
  const canAddCharacter = membership.role === "PLAYER" && !ownCharacter;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Party roster</h2>
        {canAddCharacter && <CharacterForm campaignId={campaignId} terms={terms} />}
      </div>

      {overviewXp && (
        <PartyOverview
          campaignId={campaignId}
          characters={characters}
          xp={overviewXp}
          xpSessions={xpSessions}
          xpAwards={xpAwards}
        />
      )}

      {characters.length === 0 ? (
        <p className="text-muted-foreground">No characters yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {characters.map((character) => (
            <CharacterCard
              key={character.id}
              campaignId={campaignId}
              character={character}
              ownerName={character.member.user.name ?? character.member.user.email ?? "Unknown"}
              isOwn={character.memberId === membership.id}
              isGM={membership.role === "DM"}
              terms={terms}
              browserFetchUrl={terms.sheet.source === "PATHBUILDER" ? PATHBUILDER_BUILD_URL : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
