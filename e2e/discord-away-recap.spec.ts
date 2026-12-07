import { expect, test } from "@playwright/test";

import { DM, PLAYER1, PLAYER2, campaignId, resetDatabase, sql, userId } from "./support";
import { CHANNEL, interact, listChange, slashCommand, startFakeDiscord, type CommandOption } from "./discord";

/** /away (add and remove your away dates) and /recap (the latest recap).
 * Discord is faked as in discord-bot.spec.ts. */
test.describe.configure({ mode: "serial" });

const P1_DISCORD = "400000000000000002";
const RIN_DISCORD = "400000000000000003";
const STRANGER = "400000000000000099";

let cid: string, sessionId: string, sessionDay: string;
let discord: Awaited<ReturnType<typeof startFakeDiscord>>;

type Reply = {
  type: number;
  data: {
    content?: string;
    flags?: number;
    embeds?: { author?: { name: string }; title?: string; url?: string; description?: string; footer?: { text: string } }[];
    components?: { components: { custom_id?: string; label?: string; options?: { label: string; value: string; description?: string }[] }[] }[];
  };
};
const run = async (request: Parameters<typeof interact>[0], discordId: string, name: string, options: CommandOption[] = []) =>
  (await interact(request, slashCommand(discordId, name, options))).json as Reply;
const awayAdd = (values: Record<string, string>): CommandOption[] => [
  { name: "add", type: 1, options: Object.entries(values).map(([name, value]) => ({ name, type: 3, value })) },
];
const AWAY_LIST: CommandOption[] = [{ name: "list", type: 1 }];
/** "5.12.2027" for a "2027-12-05" day, typed as people would. */
const typed = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return `${d}.${m}.${y}`;
};
const edits = () => discord.requests.filter((r) => r.method === "PATCH" && r.path.startsWith(`/channels/${CHANNEL}/messages/`));

test.beforeAll(async () => {
  resetDatabase();
  cid = campaignId();
  sessionId = sql(`SELECT id FROM "SessionProposal" LIMIT 1`); // next week; Percy Yes, Rin hasn't answered
  sessionDay = sql(`SELECT to_char("startsAt" AT TIME ZONE 'Europe/Oslo', 'YYYY-MM-DD') FROM "SessionProposal" WHERE id = '${sessionId}'`);
  discord = await startFakeDiscord();
  sql(`UPDATE "Campaign" SET "discordChannelId" = '${CHANNEL}'`);
  for (const [email, id] of [[PLAYER1, P1_DISCORD], [PLAYER2, RIN_DISCORD]]) {
    sql(`INSERT INTO "Account" (id, "userId", type, provider, "providerAccountId") VALUES ('acct_${id}', '${userId(email)}', 'oauth', 'discord', '${id}')`);
  }
});

test.afterAll(async () => {
  await discord?.close();
});

test.describe("/away", () => {
  test("needs a planner account linked to Discord", async ({ request }) => {
    const reply = await run(request, STRANGER, "away", awayAdd({ from: "today" }));
    expect(reply.data.flags).toBe(64);
    expect(reply.data.content).toContain("Your Discord account isn't linked to the planner yet.");
    expect(sql(`SELECT count(*) FROM "AwayPeriod"`)).toBe("0");
  });

  test("says what it couldn't read", async ({ request }) => {
    expect((await run(request, RIN_DISCORD, "away", awayAdd({ from: "someday" }))).data.content)
      .toBe('I couldn\'t read "someday" as a date. Try 26.12 or 26.12.2027.');
    expect((await run(request, RIN_DISCORD, "away", awayAdd({ from: "31.02.2030" }))).data.content)
      .toBe("31.02.2030 doesn't exist. Check the day and month.");
    expect((await run(request, RIN_DISCORD, "away", awayAdd({ from: "10.1.2030", to: "5.1.2030" }))).data.content)
      .toBe("The last day can't be before the first.");
    expect(sql(`SELECT count(*) FROM "AwayPeriod"`)).toBe("0");
  });

  test("adds away dates, points out the sessions on those days, and updates the bot's posts", async ({ request }) => {
    // A live post about the session, so there's something to update.
    await run(request, P1_DISCORD, "next", [{ name: "share", type: 5, value: true }]);
    await expect.poll(() => sql(`SELECT count(*) FROM "DiscordSessionMessage"`)).toBe("1");
    const editsBefore = edits().length;

    const reply = await run(request, RIN_DISCORD, "away", awayAdd({ from: typed(sessionDay), note: "holiday" }));
    expect(reply.data.flags).toBe(64);
    expect(reply.data.content).toContain("Got it: you're away **");
    expect(reply.data.content).toContain("(holiday)**. Everyone in your campaigns sees it on the planner.");
    expect(reply.data.content).toContain("- **Session 1: Into the Dungeon** (Curse of the Crimson Throne), <t:");
    expect(reply.data.content).toContain(": you haven't answered");
    expect(reply.data.components![0].components[0].custom_id).toBe(`rsvp:${sessionId}:NO`);
    expect(sql(`SELECT "startsOn"::text || ' ' || "endsOn"::text || ' ' || note FROM "AwayPeriod"`)).toBe(`${sessionDay} ${sessionDay} holiday`);

    // The session's post now shows Rin as away rather than not answered.
    await expect.poll(() => edits().length).toBeGreaterThan(editsBefore);
    expect(JSON.stringify(edits().at(-1)!.body)).toContain('"name":"Away (1)","value":"Rin Rogue"');
  });

  test("a range with no sessions in it, and the last day without a year", async ({ request }) => {
    const reply = await run(request, RIN_DISCORD, "away", awayAdd({ from: "20.6.2031", to: "2.7" }));
    expect(reply.data.content).toBe("Got it: you're away **20 June – 2 July 2031**. Everyone in your campaigns sees it on the planner.");
    expect(reply.data.components).toBeUndefined();
  });

  test("/away list shows them and removes the ones picked", async ({ request }) => {
    const list = await run(request, RIN_DISCORD, "away", AWAY_LIST);
    expect(list.data.flags).toBe(64);
    expect(list.data.content).toContain("**Your away dates**");
    expect(list.data.content).toContain("(holiday)");
    expect(list.data.content).toContain("- 20 June – 2 July 2031");
    const options = list.data.components![0].components[0].options!;
    expect(options).toHaveLength(2);
    expect(options[0].description).toBe("holiday");

    // Someone else can't remove Rin's dates, even with the ids.
    await interact(request, listChange(P1_DISCORD, "awayremove", options.map((o) => o.value)));
    expect(sql(`SELECT count(*) FROM "AwayPeriod"`)).toBe("2");

    const editsBefore = edits().length;
    const removed = (await interact(request, listChange(RIN_DISCORD, "awayremove", [options[0].value]))).json as Reply;
    expect(removed.type).toBe(7); // the list updates in place
    expect(removed.data.content).toContain("Removed those dates.");
    expect(removed.data.content).not.toContain("holiday");
    expect(sql(`SELECT count(*) FROM "AwayPeriod"`)).toBe("1");
    await expect.poll(() => edits().length).toBeGreaterThan(editsBefore);
    expect(JSON.stringify(edits().at(-1)!.body)).toContain('"name":"No reply yet (1)","value":"Rin Rogue"');

    const last = (await interact(request, listChange(RIN_DISCORD, "awayremove", [options[1].value]))).json as Reply;
    expect(last.data.content).toBe("Removed those dates.\n\nYou have no away dates coming up. Add some with `/away add`.");
    expect(last.data.components).toEqual([]);
  });
});

test.describe("/recap", () => {
  test("says when there's no recap yet", async ({ request }) => {
    expect((await run(request, P1_DISCORD, "recap")).data.content).toBe(
      "Nobody has written a recap for **Curse of the Crimson Throne** yet. Anyone in the campaign can, on a session's page once it's been played.",
    );
  });

  test("shows the latest recap privately, as Discord markdown", async ({ request }) => {
    const dmId = userId(DM);
    const recap = (text: string) => `'${text.replace(/'/g, "''")}'`;
    sql(`INSERT INTO "SessionProposal" (id, "campaignId", "proposedById", title, "startsAt", status, recap, "recapAuthorId", "updatedAt") VALUES
         ('old', '${cid}', '${dmId}', 'Session 0', now() - interval '20 days', 'COMPLETED', 'Old news.', '${dmId}', now()),
         ('heist', '${cid}', '${dmId}', 'The Heist', now() - interval '3 days', 'COMPLETED', ${recap(
           "## The heist\n\nWe robbed [[Baron Vex|the baron]] at the [[Docks]].\n\n![map](/api/notebook-images/abc)\n\n" +
             "- [x] Steal the crown\n- [ ] Get paid\n\nSee [the map](/campaigns/x/notes/y).",
         )}, '${dmId}', now())`);

    const reply = await run(request, P1_DISCORD, "recap");
    expect(reply.data.flags).toBe(64);
    const embed = reply.data.embeds![0];
    expect(embed.author?.name).toBe("Previously on…");
    expect(embed.title).toBe("The Heist");
    expect(embed.url).toMatch(new RegExp(`/campaigns/${cid}/sessions/heist$`));
    expect(embed.footer?.text).toBe("Curse of the Crimson Throne · written by Dana the DM");
    expect(embed.description).toMatch(
      /^Played <t:\d+:F>\n\n\*\*The heist\*\*\n\nWe robbed the baron at the Docks\.\n\n☑ Steal the crown\n☐ Get paid\n\nSee \[the map\]\(http:\/\/localhost:\d+\/campaigns\/x\/notes\/y\)\.$/,
    );
    expect(reply.data.components![0].components[0].label).toBe("Open in planner");

    // With an in-world date, it leads.
    sql(`UPDATE "SessionProposal" SET "inWorldDate" = 'Day 14' WHERE id = 'heist'`);
    expect((await run(request, P1_DISCORD, "recap")).data.embeds![0].description).toMatch(/^\*Day 14\* · Played <t:\d+:F>\n\n/);
    sql(`UPDATE "SessionProposal" SET "inWorldDate" = NULL WHERE id = 'heist'`);
  });

  test("share posts it in the channel; a long recap is cut with a link to the rest", async ({ request }) => {
    const paragraph = "The party argued about the loot for a very long time. ".repeat(20);
    sql(`UPDATE "SessionProposal" SET recap = '${Array(6).fill(paragraph.trim()).join("\n\n")}' WHERE id = 'heist'`);
    const reply = await run(request, P1_DISCORD, "recap", [{ name: "share", type: 5, value: true }]);
    expect(reply.type).toBe(4);
    expect(reply.data.flags).toBeUndefined();
    const description = reply.data.embeds![0].description!;
    expect(description.length).toBeLessThan(4096);
    expect(description).toMatch(/…\n\n\[Read the rest on the planner\]\(http:\/\/localhost:\d+\/campaigns\/\w+\/sessions\/heist\)$/);
  });
});
