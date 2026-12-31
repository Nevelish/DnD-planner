import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/permissions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ChangePasswordForm } from "@/features/account/components/change-password-form";
import { DateTimeFormatForm } from "@/features/account/components/date-time-format-form";
import { DiscordIdForm } from "@/features/account/components/discord-id-form";
import { ConnectDiscordButton } from "@/features/account/components/connect-discord-button";
import { NotificationPrefsForm } from "@/features/account/components/notification-prefs-form";
import { AvatarUploader } from "@/features/account/components/avatar-uploader";
import { PushNotificationsCard } from "@/features/account/components/push-notifications-card";
import { PasskeysCard } from "@/features/account/components/passkeys-card";
import { vapidKeys } from "@/features/notifications/push";
import { formatDateOnlyForUser, getDateTimePrefs } from "@/lib/sessionDateFormat";

export default async function AccountPage() {
  const userId = await requireUserId();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const discordAccount = await prisma.account.findFirst({
    where: { userId, provider: "discord" },
    select: { id: true },
  });
  const discordEnabled = !!process.env.DISCORD_CLIENT_ID;
  const [{ publicKey }, devices, prefs, passkeys] = await Promise.all([
    vapidKeys(),
    prisma.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { id: true, endpoint: true, label: true, createdAt: true },
    }),
    getDateTimePrefs(userId),
    prisma.passkey.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, createdAt: true, lastUsedAt: true, backedUp: true },
    }),
  ]);

  return (
    <div className="mx-auto w-full max-w-lg flex-1 px-4 py-6">
      <h1 className="mb-6 font-display text-2xl font-semibold tracking-tight">Account</h1>

      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pb-6 text-sm">
            <div className="flex flex-col gap-1">
              <p>{user.name}</p>
              <p className="text-muted-foreground">{user.email}</p>
            </div>
            <AvatarUploader
              // Only what the picture needs: client props reach the browser.
              user={{
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image,
                avatarUpdatedAt: user.avatarUpdatedAt,
              }}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Date & time format</CardTitle>
            <CardDescription>
              How dates and times are shown to you across the app.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <DateTimeFormatForm timeFormat={user.timeFormat} dateFormat={user.dateFormat} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Discord</CardTitle>
            <CardDescription>
              Used to @mention you in Discord notifications for your campaigns.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pb-6">
            {discordEnabled && !discordAccount && <ConnectDiscordButton />}
            <DiscordIdForm
              discordUserId={user.discordUserId}
              discordLinked={!!discordAccount}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Phone and browser notifications</CardTitle>
            <CardDescription>
              Get notified on this phone or computer, even with the planner closed. Turn it on on each device you
              want them on.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <PushNotificationsCard
              publicKey={publicKey}
              devices={devices.map((d) => ({
                id: d.id,
                endpoint: d.endpoint,
                label: d.label,
                addedOn: formatDateOnlyForUser(d.createdAt, prefs),
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>
              What you want to hear about, across all your campaigns.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <NotificationPrefsForm
              mutedNotificationTypes={user.mutedNotificationTypes}
              mutedMentionTypes={user.mutedMentionTypes}
              mutedPushTypes={user.mutedPushTypes}
              hasDiscordId={!!user.discordUserId}
            />
          </CardContent>
        </Card>

        <Card id="passkeys" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>Passkeys</CardTitle>
            <CardDescription>
              Sign in with your fingerprint, face or screen lock instead of a password. A passkey can&apos;t be
              guessed or phished, and your password and Discord sign-in keep working too.
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-6">
            <PasskeysCard
              passkeys={passkeys.map((p) => ({
                id: p.id,
                name: p.name,
                addedOn: formatDateOnlyForUser(p.createdAt, prefs),
                lastUsedOn: p.lastUsedAt ? formatDateOnlyForUser(p.lastUsedAt, prefs) : null,
                backedUp: p.backedUp,
              }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className={user.passwordHash ? undefined : "pb-6"}>
            <CardTitle>Password</CardTitle>
            {!user.passwordHash && (
              <CardDescription>
                This account signs in with Discord and has no password to
                change.
              </CardDescription>
            )}
          </CardHeader>
          {user.passwordHash && (
            <CardContent className="pb-6">
              <ChangePasswordForm />
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
