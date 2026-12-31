import { prisma } from "@/lib/prisma";
import { PUBLIC_USER_SELECT } from "@/lib/publicUser";
import { requireMembershipForPage } from "@/lib/permissions";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteCodeBox } from "@/features/campaigns/components/invite-code-box";
import { MemberList } from "@/features/campaigns/components/member-list";
import { RemovedPlayers } from "@/features/campaigns/components/removed-players";
import { formatDateOnlyForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";
import { formatInTimeZone } from "date-fns-tz";
import { attendanceOverview } from "@/features/sessions/attendance";
import { AttendanceCard } from "@/features/campaigns/components/attendance-card";

export default async function MembersPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { userId, membership } = await requireMembershipForPage(campaignId);
  const isDM = membership.role === "DM";

  const [campaign, members, origin, removals, prefs, attendance] = await Promise.all([
    prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } }),
    prisma.campaignMember.findMany({
      where: { campaignId },
      include: { user: { select: PUBLIC_USER_SELECT } },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    }),
    getRequestOrigin(),
    isDM
      ? prisma.campaignRemoval.findMany({
          where: { campaignId },
          select: { id: true, name: true, removedAt: true },
          orderBy: { removedAt: "desc" },
        })
      : [],
    getDateTimePrefs(userId),
    // DM only: who came to the last played sessions.
    isDM ? attendanceOverview(campaignId) : null,
  ]);

  return (
    <div className="flex flex-col gap-6">
      {isDM && (
        <Card>
          <CardHeader>
            <CardTitle>Invite players</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            <InviteCodeBox
              campaignId={campaignId}
              inviteCode={campaign.inviteCode}
              origin={origin}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        <CardContent className="pb-6">
          <MemberList
            campaignId={campaignId}
            members={members}
            currentUserId={userId}
            isDM={isDM}
          />
        </CardContent>
      </Card>

      {attendance && (
        <Card>
          <CardHeader>
            <CardTitle>Attendance</CardTitle>
            <CardDescription>
              The last {attendance.sessions.length || 10} played sessions: who you ticked as there on each session&apos;s
              page, or, where you haven&apos;t, how each player answered. Only you see this. Someone who&apos;s missed a
              few may want a catch-up, or the recaps.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <AttendanceCard
              campaignId={campaignId}
              overview={attendance}
              dayLabel={(date) => formatInTimeZone(date, prefs.timeZone, prefs.dateFormat === "DMY" ? "d MMM" : "MMM d")}
            />
          </CardContent>
        </Card>
      )}

      {removals.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Removed players</CardTitle>
            <CardDescription>
              They can&apos;t rejoin, with the invite link or from Discord, until you allow them back.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <RemovedPlayers
              campaignId={campaignId}
              removed={removals.map((r) => ({
                id: r.id,
                name: r.name,
                removedOn: formatDateOnlyForUser(r.removedAt, prefs),
              }))}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
