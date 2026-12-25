import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prismaBase: PrismaClient | undefined;
  prisma: ReturnType<typeof hideDeletedCampaigns> | undefined;
};

/** Prisma talks to Postgres through node-postgres (Prisma 7 has no
 * built-in query engine any more). One client per server process. */
function createPrismaClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
}

const live = { campaign: { deletedAt: null } };

/**
 * What a read of each model leaves out so that a campaign in the Trash (and
 * everything in it) is gone for everyone: its pages, sessions, RSVPs,
 * notifications, reminders, Discord commands, calendar feed, one-shot board
 * and so on. Done here, once, rather than in each of the many queries, so a
 * new query can't forget it. A read that includes a parent (a campaign's
 * members, a session's RSVPs) starts from one of these, so it's covered too.
 */
const HIDE_DELETED: Record<string, object> = {
  Campaign: { deletedAt: null },
  CampaignMember: live,
  CampaignNote: live,
  CampaignRemoval: live,
  Character: live,
  DatePoll: live,
  DmRequest: live,
  NotebookImage: live,
  NotebookPage: live,
  NotebookTrash: live,
  OneShotWaitlist: live,
  PlayerNote: live,
  RecurringRule: live,
  SafetyEntry: live,
  SessionProposal: live,
  XpAward: live,
  Notification: { OR: [{ campaignId: null }, live] },
  Rsvp: { sessionProposal: live },
  SessionAttendance: { sessionProposal: live },
  // Reached straight from outside (a Discord button, a picture's address),
  // so they're checked through their parent too.
  DiscordSessionMessage: { sessionProposal: live },
  DiscordPollMessage: { poll: live },
  DatePollOption: { poll: live },
  DatePollVote: { member: live },
  XpAwardCharacter: { award: live },
  CharacterPortrait: { character: live },
};

const READS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

function hideDeletedCampaigns(client: PrismaClient) {
  return client.$extends({
    name: "hide-deleted-campaigns",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const filter = HIDE_DELETED[model];
          if (!filter || !READS.has(operation)) return query(args);
          const a = (args ?? {}) as { where?: Record<string, unknown> };
          const and = a.where?.AND;
          a.where = { ...a.where, AND: [...(Array.isArray(and) ? and : and ? [and] : []), filter] };
          return query(a);
        },
      },
    },
  });
}

/** Sees campaigns in the Trash too. Only for the Trash itself: listing,
 * putting back, and deleting for good. */
export const prismaIncludingDeleted = globalForPrisma.prismaBase ?? createPrismaClient();

/** The client everything else uses: campaigns in the Trash don't exist. */
export const prisma = globalForPrisma.prisma ?? hideDeletedCampaigns(prismaIncludingDeleted);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaBase = prismaIncludingDeleted;
  globalForPrisma.prisma = prisma;
}

/** The client inside `prisma.$transaction(async (tx) => …)`. */
export type PrismaTx = Parameters<Extract<Parameters<typeof prisma.$transaction>[0], (...args: never[]) => unknown>>[0];
