"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/prisma";
import { requireDM, requireMember } from "@/lib/permissions";
import { createNotification } from "@/features/notifications/notifications";
import { formatSessionDateTime } from "@/lib/sessionDateFormat";
import { UserError } from "@/lib/userError";
import { campaignTerms } from "@/features/campaigns/terms";

/**
 * Downtime and questions: a player sends the DM something private between
 * sessions, and the DM answers it, saves it for the next session, or marks
 * it done once it's been dealt with at the table. Only that player and the
 * DM ever see it, and it's never posted to Discord.
 */

const KIND_WORD = { DOWNTIME: "downtime", QUESTION: "question" } as const;

const bodyField = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(2000, "Keep it to 2000 characters or fewer.")
  .transform((v) => v.replace(/\r\n?/g, "\n"));

const answerField = z
  .string()
  .trim()
  .min(1, "Write an answer first.")
  .max(4000, "Keep the answer to 4000 characters or fewer.")
  .transform((v) => v.replace(/\r\n?/g, "\n"));

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid input.");
  return parsed.data;
}

const excerpt = (text: string) => (text.length > 140 ? `${text.slice(0, 139).trimEnd()}…` : text);
const linkTo = (campaignId: string, id: string) => `/campaigns/${campaignId}/requests#${id}`;

function revalidate(campaignId: string, sessionIds: (string | null)[] = []) {
  revalidatePath(`/campaigns/${campaignId}/requests`);
  revalidatePath(`/campaigns/${campaignId}`, "layout");
  for (const id of sessionIds) if (id) revalidatePath(`/campaigns/${campaignId}/sessions/${id}`);
}

/** A player sends the DM downtime or a question. */
export async function sendDmRequest(campaignId: string, input: { kind: string; body: string }) {
  const member = await requireMember(campaignId);
  if (member.role === "DM") throw new UserError("You're the DM: this is for your players to reach you.");
  const kind = parse(z.enum(["DOWNTIME", "QUESTION"], { message: "Pick downtime or a question." }), input.kind);
  const body = parse(bodyField, input.body);

  const [request, author, dms] = await Promise.all([
    prisma.dmRequest.create({ data: { campaignId, authorId: member.userId, kind, body } }),
    prisma.user.findUniqueOrThrow({ where: { id: member.userId }, select: { name: true, email: true } }),
    prisma.campaignMember.findMany({ where: { campaignId, role: "DM" }, select: { userId: true } }),
  ]);
  const who = author.name ?? author.email ?? "A player";
  for (const dm of dms) {
    await createNotification({
      recipientId: dm.userId,
      campaignId,
      type: "DM_REQUEST_SENT",
      title: kind === "DOWNTIME" ? `${who} sent you a downtime request` : `${who} asked you a question`,
      body: excerpt(body),
      link: linkTo(campaignId, request.id),
    });
  }
  revalidate(campaignId);
  return { id: request.id };
}

/** The player's own request, while the DM hasn't picked it up yet. */
async function ownOpenRequest(campaignId: string, id: string) {
  const member = await requireMember(campaignId);
  const request = await prisma.dmRequest.findFirst({ where: { id, campaignId, authorId: member.userId } });
  if (!request) throw new UserError("That request doesn't exist any more.");
  if (request.status !== "OPEN") throw new UserError(`The ${(await campaignTerms(campaignId)).gm} has already picked this one up, so it can't be changed.`);
  return request;
}

/** The player changes their request before the DM has picked it up. */
export async function editDmRequest(campaignId: string, id: string, input: { body: string }) {
  await ownOpenRequest(campaignId, id);
  await prisma.dmRequest.update({ where: { id }, data: { body: parse(bodyField, input.body) } });
  revalidate(campaignId);
}

/** The player takes their request back before the DM has picked it up. */
export async function withdrawDmRequest(campaignId: string, id: string) {
  await ownOpenRequest(campaignId, id);
  await prisma.dmRequest.delete({ where: { id } });
  revalidate(campaignId);
}

async function requestForDM(campaignId: string, id: string) {
  await requireDM(campaignId);
  const request = await prisma.dmRequest.findFirst({ where: { id, campaignId } });
  if (!request) throw new UserError("That request doesn't exist any more.");
  return request;
}

async function tellAuthor(request: { id: string; campaignId: string; authorId: string; kind: keyof typeof KIND_WORD }, title: string, body?: string) {
  const stillIn = await prisma.campaignMember.count({ where: { campaignId: request.campaignId, userId: request.authorId } });
  if (!stillIn) return;
  await createNotification({
    recipientId: request.authorId,
    campaignId: request.campaignId,
    type: "DM_REQUEST_ANSWERED",
    title,
    body,
    link: linkTo(request.campaignId, request.id),
  });
}

/** The DM answers (or changes their answer). The player is told the first time. */
export async function answerDmRequest(campaignId: string, id: string, input: { answer: string }) {
  const request = await requestForDM(campaignId, id);
  const answer = parse(answerField, input.answer);
  await prisma.dmRequest.update({
    where: { id },
    data: { answer, status: "RESOLVED", answeredAt: request.answeredAt ?? new Date() },
  });
  if (!request.answer) {
    await tellAuthor(request, `The ${(await campaignTerms(campaignId)).gm} answered your ${KIND_WORD[request.kind]}`, excerpt(answer));
  }
  revalidate(campaignId, [request.sessionProposalId]);
}

/** The DM saves it for the next session, where it shows with their prep. */
export async function saveDmRequestForNextSession(campaignId: string, id: string) {
  const request = await requestForDM(campaignId, id);
  const next = await prisma.sessionProposal.findFirst({
    where: { campaignId, status: { in: ["PROPOSED", "CONFIRMED"] }, startsAt: { gt: new Date() } },
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true },
  });
  if (!next) throw new UserError("There's no upcoming session yet. Propose one first, or answer it now.");
  await prisma.dmRequest.update({ where: { id }, data: { status: "NEXT_SESSION", sessionProposalId: next.id } });
  await tellAuthor(
    request,
    `The ${(await campaignTerms(campaignId)).gm} will pick up your ${KIND_WORD[request.kind]} at the next session`,
    await formatSessionDateTime(next.startsAt),
  );
  revalidate(campaignId, [request.sessionProposalId, next.id]);
}

/** The DM marks it done, e.g. once it's been played out at the table. */
export async function resolveDmRequest(campaignId: string, id: string) {
  const request = await requestForDM(campaignId, id);
  if (request.status === "RESOLVED") return;
  await prisma.dmRequest.update({ where: { id }, data: { status: "RESOLVED" } });
  await tellAuthor(request, `The ${(await campaignTerms(campaignId)).gm} has dealt with your ${KIND_WORD[request.kind]}`);
  revalidate(campaignId, [request.sessionProposalId]);
}

/** The DM opens a done request again, e.g. if it was marked done by mistake. */
export async function reopenDmRequest(campaignId: string, id: string) {
  const request = await requestForDM(campaignId, id);
  await prisma.dmRequest.update({
    where: { id },
    data: { status: request.sessionProposalId ? "NEXT_SESSION" : "OPEN" },
  });
  revalidate(campaignId, [request.sessionProposalId]);
}
