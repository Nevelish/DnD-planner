import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import { discordBotConfig } from "@/features/discord/api";
import { OneShotForm } from "@/features/one-shots/components/one-shot-form";

export default async function NewOneShotPage() {
  const userId = await requireUserId();
  // The bot can announce it in the channel of one of their own campaigns.
  const channels = discordBotConfig()
    ? await prisma.campaign.findMany({
        where: { kind: "CAMPAIGN", discordChannelId: { not: null }, members: { some: { userId, role: "DM" } } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <h1 className="mb-1 font-display text-2xl font-semibold tracking-tight">Run a one-shot</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Everyone on the planner is told, and can claim a seat. You&apos;re running it, so you don&apos;t take one.
      </p>
      <OneShotForm channels={channels} />
    </div>
  );
}
