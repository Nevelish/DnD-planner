import { prisma } from "@/lib/prisma";
import { requireDMForPage } from "@/lib/permissions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EditCampaignForm } from "@/features/campaigns/components/edit-campaign-form";
import { DeleteCampaignButton } from "@/features/campaigns/components/delete-campaign-button";
import { DiscordWebhookForm } from "@/features/campaigns/components/discord-webhook-form";
import { RecurringRuleForm } from "@/features/sessions/components/recurring-rule-form";
import { DiscordBotCard } from "@/features/campaigns/components/discord-bot-card";
import { DiscordRoleForm } from "@/features/campaigns/components/discord-role-form";
import { FoundryForm } from "@/features/campaigns/components/foundry-form";
import { discordApi, discordBotConfig } from "@/features/discord/api";
import { linkedDiscordId } from "@/features/discord/accounts";
import { OneShotSettingsForm } from "@/features/one-shots/components/one-shot-settings-form";

// Read Messages, Send Messages, Embed Links, Read Message History, and
// Manage Roles (to give players the campaign's role, if the DM wants that).
const BOT_PERMISSIONS = 1024 + 2048 + 16384 + 65536 + 268435456;

export default async function CampaignSettingsPage({
  params,
}: {
  params: Promise<{ campaignId: string }>;
}) {
  const { campaignId } = await params;
  const { userId } = await requireDMForPage(campaignId);

  const [campaign, recurringRule] = await Promise.all([
    prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } }),
    prisma.recurringRule.findFirst({
      where: { campaignId, isActive: true },
    }),
  ]);

  const bot = discordBotConfig();
  const channel =
    bot && campaign.discordChannelId
      ? await discordApi<{ name?: string }>("GET", `/channels/${campaign.discordChannelId}`)
      : null;
  const channelLabel = campaign.discordChannelId
    ? channel?.name
      ? `#${channel.name}`
      : `channel ${campaign.discordChannelId}`
    : null;
  const botConnected = !!bot && !!campaign.discordChannelId;
  const dmDiscordLinked = bot ? (await linkedDiscordId(userId)) !== null : false;
  const oneShot = campaign.kind === "ONE_SHOT";

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{oneShot ? "Name and pitch" : "Campaign details"}</CardTitle>
        </CardHeader>
        <CardContent className="pb-6">
          <EditCampaignForm
            campaignId={campaignId}
            name={campaign.name}
            description={campaign.description}
            gameSystem={campaign.gameSystem}
          />
        </CardContent>
      </Card>

      {oneShot && (
        <Card>
          <CardHeader>
            <CardTitle>Seats and sign-ups</CardTitle>
            <CardDescription>
              More seats go to the waitlist straight away. To take someone&apos;s seat away, remove them on the
              Members tab.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <OneShotSettingsForm
              campaignId={campaignId}
              seats={campaign.seats ?? 1}
              characterNote={campaign.characterNote}
              signupClosesAt={campaign.signupClosesAt}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Foundry VTT</CardTitle>
        </CardHeader>
        <CardContent className="pb-6">
          <FoundryForm campaignId={campaignId} foundryUrl={campaign.foundryUrl} />
        </CardContent>
      </Card>

      {!oneShot && (
        <Card>
          <CardHeader>
            <CardTitle>Recurring sessions</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            <RecurringRuleForm campaignId={campaignId} rule={recurringRule} />
          </CardContent>
        </Card>
      )}

      {bot && !oneShot && (
        <Card>
          <CardHeader>
            <CardTitle>Discord bot</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            <DiscordBotCard
              campaignId={campaignId}
              channelLabel={channelLabel}
              autoJoin={campaign.discordAutoJoin}
              dmDiscordLinked={dmDiscordLinked}
              inviteUrl={`https://discord.com/oauth2/authorize?client_id=${bot.applicationId}&scope=bot+applications.commands&permissions=${BOT_PERMISSIONS}`}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Discord notifications</CardTitle>
          {botConnected && (
            <CardDescription>
              The Discord bot is posting for this campaign, so the webhook URL isn&apos;t used. The
              events you pick here still decide what gets posted. Session posts show everyone&apos;s
              answers themselves, and updates to a session are posted as replies to it.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="pb-6">
          <DiscordWebhookForm
            campaignId={campaignId}
            discordWebhookUrl={campaign.discordWebhookUrl}
            discordWebhookEvents={campaign.discordWebhookEvents}
          />
        </CardContent>
      </Card>

      {!oneShot && (
        <Card>
          <CardHeader>
            <CardTitle>Discord mentions</CardTitle>
          </CardHeader>
          <CardContent className="pb-6">
            <DiscordRoleForm
              campaignId={campaignId}
              roleId={campaign.discordRoleId}
              roleName={campaign.discordRoleName}
              botConnected={botConnected}
              assignRole={campaign.discordAssignRole}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Danger zone</CardTitle>
        </CardHeader>
        <CardContent className="pb-6">
          <DeleteCampaignButton campaignId={campaignId} />
        </CardContent>
      </Card>
    </div>
  );
}
