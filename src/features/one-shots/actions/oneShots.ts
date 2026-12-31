"use server";

import { revalidatePath } from "next/cache";
import { nanoid } from "nanoid";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { getCurrentUserId, requireDM } from "@/lib/permissions";
import { createNotification } from "@/features/notifications/notifications";
import { discordBotConfig } from "@/features/discord/api";
import { postSessionMessage } from "@/features/discord/sessionPosts";
import { getRequestOrigin } from "@/lib/requestOrigin";
import { formatSessionDateTime } from "@/lib/sessionDateFormat";
import { reminderSentAtFor } from "@/features/sessions/reminders";
import {
  ONE_SHOT_DISCORD_EVENTS,
  afterSeatFreed,
  giveUpSeat,
  leaveWaitlist,
  refreshOneShotPost,
  signUp,
} from "@/features/one-shots/oneShots";
import { UserError } from "@/lib/userError";
import { gameSystemField } from "@/features/campaigns/validations/campaign";

async function signedIn() {
  const userId = await getCurrentUserId();
  if (!userId) throw new UserError("Sign in first.");
  return userId;
}

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`)
    .nullish()
    .transform((v) => (v ? v.replace(/\r\n?/g, "\n") : null));

const seatsField = z.coerce
  .number({ message: "Say how many seats there are." })
  .int("Say how many seats there are.")
  .min(1, "A one-shot needs at least one seat.")
  .max(12, "Twelve seats is the most.");

const closesField = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const date = new Date(v);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Pick a valid time for sign-ups to close." });
      return z.NEVER;
    }
    return date;
  });

const oneShotSchema = z
  .object({
    name: z.string().trim().min(1, "Give the one-shot a name.").max(100, "The name must be 100 characters or fewer."),
    pitch: text("The pitch", 4000),
    startsAt: z.coerce.date({ message: "Pick a valid start date and time." }),
    endsAt: z.coerce.date({ message: "Pick a valid end date and time." }).optional(),
    format: z.enum(["IN_PERSON", "ONLINE"]).nullable().catch(null),
    location: text("Location", 200),
    seats: seatsField,
    characterNote: text("The note about characters", 300),
    signupClosesAt: closesField,
    postTo: z.string().nullish(),
    gameSystem: gameSystemField,
  })
  .superRefine((d, ctx) => {
    if (d.startsAt <= new Date()) ctx.addIssue({ code: "custom", message: "Pick a time in the future." });
    if (d.endsAt && d.endsAt <= d.startsAt) ctx.addIssue({ code: "custom", message: "End time must be after the start time." });
    if (d.signupClosesAt && d.signupClosesAt > d.startsAt) {
      ctx.addIssue({ code: "custom", message: "Sign-ups have to close before the game starts." });
    }
  });

const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" && value !== "" ? value : undefined;
};

/** The DM's campaigns the bot posts in, which a one-shot can be announced in. */
async function postableCampaign(userId: string, campaignId: string) {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, kind: "CAMPAIGN", discordChannelId: { not: null }, members: { some: { userId, role: "DM" } } },
    select: { discordChannelId: true, discordGuildId: true, foundryUrl: true },
  });
  if (!campaign) throw new UserError("Pick one of your campaigns that the Discord bot posts in.");
  return campaign;
}

/**
 * Anyone can run a one-shot: a campaign of one game, confirmed straight
 * away, with seats for anyone with an account to claim. Everyone is told,
 * and the bot announces it in the channel of the DM's campaign they picked.
 */
export async function createOneShot(formData: FormData) {
  const userId = await signedIn();
  const parsed = oneShotSchema.safeParse({
    name: field(formData, "name"),
    pitch: field(formData, "pitch"),
    startsAt: field(formData, "startsAt"),
    endsAt: field(formData, "endsAt"),
    format: field(formData, "format") ?? null,
    location: field(formData, "location"),
    seats: field(formData, "seats"),
    characterNote: field(formData, "characterNote"),
    signupClosesAt: field(formData, "signupClosesAt"),
    postTo: field(formData, "postTo"),
    gameSystem: field(formData, "gameSystem"),
  });
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  const d = parsed.data;
  const channel = d.postTo ? await postableCampaign(userId, d.postTo) : null;

  const { oneShot, session } = await prisma.$transaction(async (tx) => {
    const oneShot = await tx.campaign.create({
      data: {
        kind: "ONE_SHOT",
        name: d.name,
        description: d.pitch,
        ownerId: userId,
        inviteCode: nanoid(10),
        seats: d.seats,
        signupClosesAt: d.signupClosesAt,
        characterNote: d.characterNote,
        gameSystem: d.gameSystem,
        discordChannelId: channel?.discordChannelId ?? null,
        discordGuildId: channel?.discordGuildId ?? null,
        foundryUrl: channel?.foundryUrl ?? null,
        discordWebhookEvents: [...ONE_SHOT_DISCORD_EVENTS],
        members: { create: { userId, role: "DM" } },
      },
    });
    const session = await tx.sessionProposal.create({
      data: {
        campaignId: oneShot.id,
        proposedById: userId,
        title: d.name,
        startsAt: d.startsAt,
        durationMinutes: d.endsAt ? Math.round((d.endsAt.getTime() - d.startsAt.getTime()) / 60_000) : null,
        format: d.format,
        location: d.location,
        status: "CONFIRMED",
        reminderSentAt: reminderSentAtFor(d.startsAt),
      },
    });
    return { oneShot, session };
  });

  if (channel?.discordChannelId && discordBotConfig()) {
    void postSessionMessage({
      channelId: channel.discordChannelId,
      sessionId: session.id,
      embed: { title: "New one-shot", url: `${await getRequestOrigin()}/one-shots#${oneShot.id}` },
    }).catch(() => {});
  }

  const [dm, everyone] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true } }),
    prisma.user.findMany({ where: { id: { not: userId }, disabled: false }, select: { id: true } }),
  ]);
  const when = await formatSessionDateTime(d.startsAt);
  for (const { id } of everyone) {
    await createNotification({
      recipientId: id,
      type: "ONE_SHOT_POSTED",
      title: `${dm.name ?? dm.email} is running a one-shot: ${d.name}`,
      body: `${when} · ${d.seats} ${d.seats === 1 ? "seat" : "seats"}. Claim one on the One-shots page.`,
      link: `/one-shots#${oneShot.id}`,
    });
  }

  revalidatePath("/one-shots");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  return { campaignId: oneShot.id };
}

function revalidateOneShot(campaignId: string) {
  revalidatePath("/one-shots");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  revalidatePath(`/campaigns/${campaignId}`, "layout");
}

/** Claims a seat, or a place on the waitlist when they're all taken. */
export async function claimSeat(campaignId: string) {
  const result = await signUp(campaignId, await signedIn());
  revalidateOneShot(campaignId);
  return result;
}

/** Gives up a seat (the next person on the waitlist gets it), or leaves the waitlist. */
export async function leaveOneShot(campaignId: string) {
  const userId = await signedIn();
  const hadSeat = await giveUpSeat(campaignId, userId);
  if (!hadSeat && !(await leaveWaitlist(campaignId, userId))) {
    throw new UserError("You don't have a seat in this one-shot.");
  }
  revalidateOneShot(campaignId);
  return { hadSeat };
}

/** The DM changes how many seats there are, what to bring, and when sign-ups close. */
export async function updateOneShot(campaignId: string, formData: FormData) {
  await requireDM(campaignId);
  const parsed = z
    .object({ seats: seatsField, characterNote: text("The note about characters", 300), signupClosesAt: closesField })
    .safeParse({
      seats: field(formData, "seats"),
      characterNote: field(formData, "characterNote"),
      signupClosesAt: field(formData, "signupClosesAt"),
    });
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  const seated = await prisma.campaignMember.count({ where: { campaignId, role: "PLAYER" } });
  if (parsed.data.seats < seated) {
    throw new UserError(`${seated} players already have seats. Remove someone first if there should be fewer.`);
  }
  await prisma.campaign.update({ where: { id: campaignId, kind: "ONE_SHOT" }, data: parsed.data });
  await afterSeatFreed(campaignId); // more seats: the waitlist moves up
  revalidateOneShot(campaignId);
}

/** The DM takes someone off the waitlist. */
export async function removeFromWaitlist(campaignId: string, userId: string) {
  await requireDM(campaignId);
  await leaveWaitlist(campaignId, userId);
  revalidateOneShot(campaignId);
}

/** The DM moves someone one place up the waitlist. */
export async function moveUpWaitlist(campaignId: string, userId: string) {
  await requireDM(campaignId);
  await prisma.$transaction(async (tx) => {
    const line = await tx.oneShotWaitlist.findMany({ where: { campaignId }, orderBy: { position: "asc" } });
    const i = line.findIndex((e) => e.userId === userId);
    if (i <= 0) return;
    const [above, me] = [line[i - 1], line[i]];
    // Positions are unique only by convention, so swapping needs no temporary value.
    await tx.oneShotWaitlist.update({ where: { id: me.id }, data: { position: above.position } });
    await tx.oneShotWaitlist.update({ where: { id: above.id }, data: { position: me.position } });
  });
  void refreshOneShotPost(campaignId);
  revalidateOneShot(campaignId);
}
