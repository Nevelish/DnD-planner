![DnD Planner](.github/banner.svg)

# DnD Planner

A self-hosted campaign planner for D&D 5e and Pathfinder 2e: DMs and GMs run campaigns with private notes and
session prep, propose the next session date, and players RSVP (or back out
with a reason the group can see). Includes a cross-campaign calendar,
recurring session scheduling, a party roster with best-effort D&D Beyond
and Pathbuilder import, and in-app notifications.

## Features

- **D&D or Pathfinder**: each campaign (and one-shot) is for **D&D 5e** or
  **Pathfinder 2e**, picked when you create it and changeable in its
  settings. A Pathfinder campaign says **GM** instead of DM everywhere,
  including its Discord posts, and **ancestry** instead of race on the
  roster, which also gets **heritage** and **background**. Players link
  their characters to **Pathbuilder** instead of D&D Beyond. Pages that aren't about one
  campaign say "DM or GM".
- **Sign in** with email/password, Discord, or a passkey.
- **Passkeys**: under Account → Passkeys, add one on your phone or computer,
  then sign in with your fingerprint, face or screen lock instead of a
  password (no email to type: the device offers its passkeys, also in the
  email field's suggestions). Add as many as you like, rename or remove
  them, and you get a notification whenever one is added. Passkeys belong
  to the planner's public address (the admin's public URL setting, else
  `NEXTAUTH_URL`), so they only work there, over HTTPS; if that address
  ever changes, sign in with your password or Discord and add new ones.
  Lost or stolen phone: the person signs in another way and removes it, or
  an admin uses **Remove passkeys** on the admin page, which deletes all of
  their passkeys and signs them out everywhere (a password reset alone
  wouldn't stop a passkey).
- **Per-campaign roles** — the same account can DM one campaign and play in
  another.
- **Campaigns**: create, invite players via a shareable link or invite code
  (paste either into "Join campaign"), join/leave. Someone the DM removes
  stays out (no rejoining with the invite link or from Discord) until the
  DM allows them back from the Members page.
- **Sessions & RSVP**: the DM proposes a date, players respond Yes/Maybe/No.
  Backing out after saying Yes asks for a quick reason, visible to the whole
  party.
- **Double-booking heads-up**: if a session overlaps another one you've said
  Yes or Maybe to, or are running as DM, in any of your campaigns, its page
  (and the Discord RSVP reply) says which. DMs get the same warning in the
  propose and edit dialog as they pick a time, and date polls flag the dates
  that clash: while the DM sets the poll up, next to each date on the poll
  (for whoever is looking), when suggesting a date, and in the Discord voting
  panel. It's only a warning, shown only to you; your answer or session is
  saved either way.
- **Where & what**: mark a session as in person or online, with an address
  or a Discord/VTT link (links are clickable), plus optional notes for the
  players. New sessions start from the last session's place, and moving a
  session (or taking it online) notifies the party. Both show up in the
  .ics feed, so they land in everyone's calendar app.
- **Downtime and questions to the DM**: on a campaign's **Requests** tab,
  players send the DM what their character does between sessions, or a
  question ("Would I know who the masked woman was?"). Only that player and
  the DM ever see it, and it's never posted to Discord. The DM gets a
  notification and a count on the tab, then answers it, saves it for the
  next session (where it shows up on that session's page, next to their
  prep), or marks it done once it's been played out. The player is told
  each time, and can change or withdraw it until the DM picks it up.
- **Campaign stats**: the **Stats** tab shows everyone sessions played,
  hours at the table, the average and longest session, the usual game day,
  recaps written, how far the story has come (from the in-world dates), and
  each player's sessions and attendance streaks. A **year in review** sums
  up each year (busiest month, who never missed one, who joined, the top
  recap writer), and the DM can post it to the campaign's Discord channel.
- **One-shots**: anyone can run one from **One-shots → Run a one-shot**:
  a name, a pitch, when and where, how many seats, and what to bring for
  characters (e.g. "Level 5, bring your own on D&D Beyond" or "pregens
  provided"), with an optional time for sign-ups to close. Everyone on the
  planner is told (in the app, and on their phone if they've turned that
  on), and can claim a seat on the One-shots page; once they're gone, they
  join a waitlist instead. When a seat frees up (someone gives theirs up,
  the DM removes someone or adds seats), the first person waiting gets it
  straight away and is told, including a ping on Discord. The DM can move
  people up the waitlist or take them off it from the one-shot's page, and
  change the seats on its Settings tab. A seat is the RSVP, so there's no
  Yes/Maybe/No; otherwise a one-shot works like a small campaign (session
  page, recap, notes, D&D Beyond roster), and once it's played it moves to
  **Past one-shots**. If the DM runs a campaign the Discord bot posts in,
  the bot can announce it in that channel, with **Claim a seat** (or **Join
  the waitlist**) and **Can't make it anymore** buttons and the seats and
  waitlist kept up to date on the post. Those buttons work for anyone whose
  planner account is linked to their Discord (by signing in with Discord
  once); anyone else gets a link to do that first.
- **Date polls**: not sure which day works? The DM offers a few dates,
  players mark each Yes/Maybe/No, and the best one is highlighted. If none
  work, anyone can suggest another date (they're counted as a Yes, and
  everyone who already voted is asked about it). Picking a date proposes
  the session with everyone's RSVP pre-filled from their vote.
- **Usual availability and suggested dates**: on the Calendar page, each
  person ticks the weekdays they can usually play and from when to when. When
  the DM makes a date poll, **Suggest dates** lists the evenings in the next
  four weeks that suit the most players (at the campaign's usual start time),
  leaving out evenings the DM can't do and counting away dates and other
  booked sessions. One click adds a suggestion to the poll.
- **Away dates**: on the Calendar page, mark days you can't play (a holiday,
  exams), with an optional note. Everyone in your campaigns sees them on
  their calendar. The DM is warned when proposing a session or offering a
  poll date that clashes, and polls and RSVP lists show who's away instead
  of "no reply". Nothing is declined automatically.
- **Session recaps**: once a session has been played, anyone in the party
  can write up what happened (markdown). The latest one shows as "Previously
  on…" on the campaign overview, and the campaign log collects them all, so
  whoever missed a night can catch up.
- **In-world calendar**: each session can say when it happens in the story
  ("3rd of Mirtul, 1492 DR", "Day 14": free text, so any setting's calendar
  works). The DM can set it on any session, players once it's been played.
  It shows under the session's title, on the campaign log (which then reads
  as the story's timeline), on "Previously on…", in `/recap` and in search,
  and the box hints the session before's date so the timeline stays straight.
- **Safety tools**: a Safety tab with lines & veils that anyone can add to,
  anonymously (nobody, not even the DM, sees who added what), and the DM's
  Session Zero answers: tone, character death, PvP, how to stop a scene,
  and so on.
- **Recurring sessions**: set a cadence (e.g. every other Saturday) and the
  app drafts the next date ahead of time for the DM to review and send.
- **Calendar**: a month view of every proposed/confirmed session across your
  campaigns, plus a private .ics subscription feed (Outlook/Google/Apple
  Calendar) that stays in sync as sessions change.
- **Roster**: each player's character (name/class/level/race, plus heritage
  and background in Pathfinder), with an optional best-effort import from a
  public D&D Beyond sheet or a Pathbuilder build.
- **Pathfinder extras**: Hero Points on the roster (the GM gives them, up to 3,
  and resets everyone to 1 at the start of a session; players spend their
  own), and a GM-only party overview worked out from the linked Pathbuilder
  builds: HP, AC, Perception, saves, class DC and speed side by side, every
  skill with who's best and which nobody is trained in, Lores and languages.
  The GM also awards XP there (for a played session, to everyone or some),
  with Undo for mistakes. Players see their XP on their card and are told;
  at 1000 they're ready to level up, and levelling up (by Pathbuilder Sync or
  by hand) spends the 1000.
- **DM notebook**: as many private pages as you like (NPCs, locations, plot
  threads), with pinning, search, and templates (NPC, location, session
  prep). Each session also gets its own DM-only prep, started from the
  "Lazy DM" outline, so old prep stays next to that session's recap.
  Link pages wiki-style with `[[Page title]]` (or `[[Page title|other
  text]]`): typing `[[` suggests pages right at the cursor, naming a page
  in plain text offers to link it, links to pages that don't exist yet
  create them when clicked, each page lists what links to it (and what
  mentions it without a link), and renaming a page updates the links. Players never see any of it.
- **Notifications**: in-app bell + full history for invites, proposals,
  reschedules, confirmations, cancellations, and RSVP changes.
- **Reminders**: an in-app (and optional Discord) reminder 24 hours before
  each session, to the DM and everyone who hasn't said No, with a "previously
  on…" teaser from the latest recap (on Discord, linked to the full recap),
  plus a calendar-app alert an hour before via the .ics feed. Set `TZ` (e.g.
  `Europe/Oslo`) so reminder times read in your group's timezone.
- **RSVP and vote from Discord** (optional bot): session posts in your
  Discord channel get **I'm in / Maybe / Can't make it** buttons, and the
  answers on the post stay up to date. Date polls get a **Vote** button that
  opens a private panel with two lists, "dates that work for me" and "dates
  that might work"; the poll's post shows everyone's votes and the best date
  so far, and says which date was picked. If none of the dates work,
  "Suggest another date" in the panel opens a pop-up for a date (like
  `26.12`) and a time. Backing out after a Yes asks for a reason in a
  pop-up. Someone who isn't in the campaign yet gets a link to join once
  with their Discord account; or the DM can let anyone in the channel join
  just by answering (their account takes their Discord name and picture).
  See [Discord bot](#discord-bot) below to set it up.
- **Campaign search**: a search box on every campaign page looks through
  your notebook (the DM's includes session prep), the party notebook, recaps,
  sessions and characters, with the matching words highlighted. It's
  forgiving: typos ("Embrfall"), other word forms ("goblins", "rumor" for
  "rumours") and missing accents ("motley" for "Mötley") still match, with
  exact matches first; words of three letters or fewer match as typed. It only
  finds what you can already see: never another player's private notebook,
  and for players, never the DM's notebook, prep or draft sessions.
- **Phone and browser notifications**: on the Account page, turn
  notifications on for each phone or computer, and they arrive like any
  app's, even with the planner closed (Web Push; on iPhone and iPad, add the
  planner to the Home Screen first). A **Phone** column next to "In app" and
  "Discord ping" picks which events go to devices; RSVP changes and
  players joining or leaving start off. Needs the site on https (it is,
  behind the Cloudflare tunnel); the key pair is made automatically.
- **On a phone**: nothing scrolls sideways. A campaign's tabs wrap onto
  extra rows so none are hidden past the edge, and its search is an icon
  that opens the search page. The Overview puts the next session and
  "Previously on…" first, with three big RSVP buttons. The Calendar opens on
  a **Coming up** list of sessions and away dates, with the month grid a tap
  away.
- **Foundry VTT link**: put the campaign's Foundry address in its settings
  and upcoming sessions that aren't in person get a **Join on Foundry**
  button (on the site and on the bot's Discord posts), with whether a world
  is running and how many players are in, from Foundry's own `/api/status`.
  The status is only checked for public https addresses, never ones on a
  private network.
- **Who came** (DM only): once a session has started, its page has a
  **Who came?** list, ticked from who said "I'm in". Untick anyone who didn't
  make it, tick anyone who turned up anyway, and save.
- **Attendance overview** (DM only): on the Members page, a grid of the
  last ten played sessions and who came to each, with a count per player
  and a note on anyone who's missed three or more in a row. Sessions where
  you've ticked who came show who was there, and who said they'd come but
  didn't; the rest go by how each player answered (in, maybe, couldn't,
  away, no answer). The stats count the same way.
- **Notification settings**: each person picks which events show up in
  their bell and which ones @mention them on Discord (e.g. keep reminders,
  skip every RSVP change). Everything is on until you switch it off.
- **Player and party notebooks**: next to the DM's, every player gets a
  private notebook in each campaign (hidden from other players and the
  DM), and the party shares a notebook everyone can add to and edit. Both
  have pages, search, links, suggestions and a "Session notes" template.
  In the party notebook only a page's author or the DM can delete it.
- **Checklists and pictures in notebooks**: tick `- [ ]` items straight
  from a page or the session prep, without opening the editor. Add maps,
  handouts and NPC portraits with the picture button, or by pasting or
  dropping them into the editor. Pictures are shrunk to at most 2400 px and
  stripped of hidden metadata such as phone GPS location. They're only
  visible to whoever can see the notebook they were added to: DM-notebook
  maps stay with the DM, and party handouts go to everyone in the campaign.
  The DM's **Notes → Pictures** tab lists every picture in the DM's and party
  notebooks with the pages that use it, shows how much of the campaign's
  500 MB is used, and can delete pictures one at a time or all unused ones
  at once. Players' private pictures only show there as a total.
- **Trash**: a deleted notebook page or picture goes to **Notes → Trash**
  for 30 days, then it's deleted for good by the app's background job (no
  cron needed). Deleting shows an **Undo** button, and **Put back** in the
  Trash restores it under its old address, so links to the page and
  pictures on pages work again. Session prep goes back to its session and
  a revealed page is linked to the party's copy again, unless something has
  taken its place in the meantime. Everyone sees their own notebook's
  Trash and the party notebook's; players never see the DM's, and nobody
  sees another player's. Anyone can put a party page back, but only its
  author or the DM can delete it for good or empty that part of the Trash.
  Pictures in the Trash still count toward the 500 MB until they're gone.
  **Campaigns** have a Trash too: deleting one (Settings → Delete campaign)
  hides it from everyone at once, everywhere (pages, dashboard, calendar
  and its feed, reminders, Discord, the invite link). Its owner can put it
  back, as it was, from the Trash on the Campaigns page for 30 days; then
  it's deleted for good with its sessions, notes and roster.
- **Reveal to party**: when the players discover something, the DM can
  reveal a page from the DM notebook. A copy goes into the party notebook,
  and the DM's page stays as it is. The DM reviews the text first and can
  take secrets out. Links to pages the party can't see become plain text,
  so those titles don't leak, and pictures on the page are shared with the
  party while the DM's own stay private. Everyone is notified (and it's
  posted to Discord). Revealing again later updates the party's copy, with
  a warning if the players have edited it since.
- **Profile pictures**: optional; upload one under Account and it shows next
  to your name in the nav, member lists and RSVPs. Discord sign-ins use
  the Discord picture until you upload your own; otherwise initials. Photos
  are cropped, shrunk and re-encoded on upload, which also strips hidden
  data like phone GPS tags, and they're stored in Postgres (no extra
  volume needed).
- **Character pictures**: players can upload a picture for their own
  character on the roster (Pathbuilder has none to sync), cleaned up the
  same way. It's shown only to people in the campaign, and it replaces
  a picture synced from D&D Beyond until it's removed.
- **Account settings**: change your password (email/password accounts only)
  and manage your passkeys.
- **Dark mode**: light/dark/system, toggle in the nav.
- **Admin panel**: the first person to ever sign in becomes admin
  automatically — no setup step or env var needed. Admins can set the
  server's public URL (so invite/calendar links don't show `localhost`
  behind a reverse proxy or tunnel), create accounts, promote/demote other
  admins, disable/re-enable accounts, reset a forgotten password for
  any email/password account, and remove someone's passkeys after a lost
  phone — all without needing an email server.
- **Background jobs**: Discord posts, phone notifications, reminders,
  backups and the Trash clean-up run in the background, from a queue kept
  in Postgres. If Discord or a push service is down, a job is tried again
  (after about 10 s, 20 s, 40 s…) for about an hour, and goes out once, not
  twice. **Admin → Jobs** shows what's waiting and anything that gave up,
  with **Try again**.

## Security

- Disabling an account, resetting or changing a password, or removing
  admin rights takes effect on the person's next click, not when their
  sign-in would have expired. Changing your own password signs out your
  other devices.
- Sign-in is rate limited: 5 wrong passwords for an account, or 20 from one
  IP, lock that out for 15 minutes (the counters live in memory and reset
  when the app restarts). Failed passkey sign-ins count per IP only.
- Passkeys keep only the public key on the server. Each sign-in signs a
  one-time challenge that expires after 5 minutes, needs the person's
  fingerprint, face or PIN, and is refused if the key's signature counter
  goes backwards (a copied key). Disabled accounts can't sign in with one.
- Responses carry standard security headers (no framing by other sites,
  no MIME sniffing, a strict referrer policy).
- `GET /api/health` returns `{"status":"ok"}` while the app and database are
  up (503 otherwise), and the Docker image uses it as its health check, so
  TrueNAS shows the app as unhealthy if it hangs.

## Stack

Next.js (App Router, TypeScript) + Tailwind, Prisma + PostgreSQL, Auth.js
(NextAuth v5), Docker Compose for self-hosting.

## Running with Docker Compose (recommended)

1. Copy the example environment file and fill in `NEXTAUTH_SECRET` (any long
   random string — `openssl rand -base64 32` works) and, if you want Discord
   sign-in, `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET` from a
   [Discord application](https://discord.com/developers/applications):

   ```bash
   cp .env.example .env
   ```

2. Build and start the app + database:

   ```bash
   docker compose up --build
   ```

   The app runs database migrations automatically on startup and is then
   available at [http://localhost:3000](http://localhost:3000).

## Running on TrueNAS SCALE

On SCALE 24.10 ("Electric Eel") or newer, Apps runs on a native Docker
backend, so you can deploy via **Apps → Discover Apps → Custom App →
Install via YAML** using `docker-compose.truenas.yml` instead of
`docker-compose.yml`. The difference: it pulls a prebuilt image from GHCR
rather than building `docker/Dockerfile` locally, since the Apps YAML
importer deploys images, it doesn't build them.

1. Push to `main` (or run the "CI" workflow manually on `main`):
   `.github/workflows/ci.yml` runs the end-to-end tests and, only if they
   pass, builds and pushes the image to `ghcr.io/nevelish/dnd-planner`. A
   push whose tests fail publishes nothing. If the package ends up
   private (the default for a private repo), either make it public from the
   package's GitHub settings, or `docker login ghcr.io` on the TrueNAS host
   with a PAT that has `read:packages`.
2. Create a dataset for Postgres's data, e.g. `tank/apps/dnd-planner/pgdata`,
   so it's visible to TrueNAS's own snapshot/backup tooling instead of
   living in a Docker-managed volume.
   Create another for the nightly backups, e.g.
   `tank/apps/dnd-planner/backups`, that user ID 1001 can write to (see
   [Backups](#backups)).
3. Copy `docker-compose.truenas.yml`, fill in every `REPLACE_ME` (secrets,
   the dataset path, and `NEXTAUTH_URL` — your public domain, e.g. a
   Cloudflare Tunnel hostname), and paste it into the Custom App YAML editor.
4. Point your reverse proxy / tunnel at the TrueNAS host's IP on the port
   you mapped (`3000` by default).
5. Sign in once — since no admin exists yet, you become the admin
   automatically — then set the same public address in `/admin/settings` →
   Public URL, so invite and calendar links use it instead of `localhost`.

## Backups

The app backs up its own database. Every night (04:00 by default, in the
server's `TZ`) it saves a `pg_dump` of everything (notebooks, recaps,
pictures, settings and all) as one file, like
`dnd_planner-2026-12-08_040000.dump`, and keeps the newest 14. The first one
is made a few minutes after it starts.

All it needs is a folder, mounted into the `app` service at `/backups`:

- **TrueNAS:** create a dataset for them (e.g. `tank/apps/dnd-planner/backups`)
  and put its path in the `app` service's `volumes` in
  `docker-compose.truenas.yml`. The app runs as user ID 1001, so that user
  needs write access to the dataset: in **Datasets**, select it, **Edit**
  its permissions, and give it (or "other") read, write and execute.
  Backups on the same pool as the database don't survive the pool, so also
  copy that dataset elsewhere with a **Cloud Sync** or **Replication** task.
- **Docker Compose:** `docker-compose.yml` keeps them in the `backups` volume.

**Admin → Backups** shows how they're doing: when the last one was made, the
time they run and how many are kept (both can be changed there), and every
backup, with a **Download** button to keep a copy somewhere else. **Back up
now** makes one straight away, e.g. before an update. Admins get a
notification (in the app, and on their phone if they've turned that on) when
a backup fails, with pg_dump's reason, when none has been made for 36 hours,
and again once they're working. Files in the folder not named
`dnd_planner-…` are never cleaned up. The job queue's own tables (the
`pgboss` schema) are left out: restoring an old backup shouldn't send
reminders from back then again.

The commands below are run on the server (on TrueNAS: **System → Shell**).
Find the database container's name with `docker ps` (on TrueNAS it's
something like `ix-dnd-planner-postgres-1`) and use it in place of
`<postgres>`; the app's is `<app>`. Replace the backup's path with yours.

**Check a backup** by restoring it into a scratch database, without touching
the real one:

```bash
docker exec <postgres> createdb -U dnd dnd_planner_check
docker exec -i <postgres> pg_restore --no-owner -U dnd -d dnd_planner_check < /mnt/tank/apps/dnd-planner/backups/dnd_planner-2026-12-08_040000.dump
docker exec <postgres> psql -U dnd -d dnd_planner_check -c 'SELECT count(*) FROM "User"'
docker exec <postgres> dropdb -U dnd dnd_planner_check
```

**Restore one** (this replaces everything in the database):

1. Stop the app, so nothing changes mid-restore: `docker stop <app>`
2. Restore the backup:

   ```bash
   docker exec -i <postgres> pg_restore --clean --if-exists --no-owner -U dnd -d dnd_planner < /mnt/tank/apps/dnd-planner/backups/dnd_planner-2026-12-08_040000.dump
   ```

3. Start the app again: `docker start <app>`. It applies any newer
   migrations itself.

**Moving from the old `backup` service:** delete that service from your
YAML, keep the same folder mounted into `app` (without `:ro`), and give user
ID 1001 write access as above. The backups already there show up on Admin →
Backups and count towards how many are kept.

## Local development (without Docker for the app)

1. Start a local Postgres with Docker:

   ```bash
   cp .env.example .env
   docker compose -f docker-compose.dev.yml up -d
   ```

2. Install dependencies and apply migrations:

   ```bash
   npm install
   npx prisma migrate dev
   ```

3. (Optional) seed some demo data — a campaign with a DM and two players:

   ```bash
   npx prisma db seed
   ```

   This creates `dm@example.com` / `player1@example.com` / `player2@example.com`,
   all with password `password123`.

4. Run the dev server:

   ```bash
   npm run dev
   ```

### How the code is organised

- `src/app/` holds the pages and API routes only (Next.js routes by folder).
- `src/features/<feature>/` holds everything else for one part of the app:
  its logic at the top, its server actions in `actions/`, its form
  validation in `validations/`, and its screens in `components/`. The
  features: `sessions` (scheduling, RSVPs, recaps, repeating schedules,
  reminders), `polls`, `notebooks` (pages, pictures, the Trash, wiki links),
  `characters` (sheets, D&D Beyond and Pathbuilder, XP, Hero Points),
  `campaigns` (settings, members, game system, search, stats, Foundry),
  `one-shots`, `calendar` (away dates, availability, the calendar feed),
  `discord`, `notifications`, `safety`, `requests`, `account` and `admin`.
- Shared pieces stay shared: `src/components/ui` (buttons, dialogs…),
  `src/components/layout`, `src/components/markdown` (the editor and renderer
  used by notebooks, recaps and requests), and `src/lib` (database, sign-in,
  dates, `access.ts`, which decides who can see and change what, and
  `jobs/`, the background job queue).
- Two shared patterns for screens. A button or form that calls a server
  action uses `useServerAction()` (`src/hooks/use-server-action.ts`), which
  works like React's `useTransition` but shows the error ("Only the DM can
  do that.") in a toast if the action fails. Anything hard to undo asks
  first with `useConfirm()` (`src/components/confirm.tsx`), the app's own
  "Are you sure?" dialog, rather than the browser's `confirm()` box; in the
  browser tests, `confirmDialog(page, "Remove")` presses its button.
- Background work goes through the job queue (pg-boss, in the `pgboss`
  schema of the same database): a feature calls `enqueue("discord.notify",
  …)` instead of calling Discord itself. `src/lib/jobs/queue.ts` lists every
  job and its retry rules, `handlers.ts` what each one does, and
  `worker.ts` starts them, and the timers, when the server starts. A
  request to another service that fails because it's down or busy (a 5xx,
  429 or timeout) calls `retryLaterIfInJob()`, which inside a job makes the
  queue try again later; a failure that won't pass (a deleted message) just
  returns.
- What differs between games lives in one file per game in
  `src/features/campaigns/game-systems/` (`dnd5e.ts`, `pf2e.ts`): the words
  ("DM" or "GM", "Race" or "Ancestry"), where character sheets come from,
  whether the planner tracks XP (and how much a level takes), Hero Points,
  and the GM's party overview. The rest of the app asks the campaign's
  definition (`campaignTerms(campaignId)` on the server, `useGameTerms()` in
  the browser) instead of checking which game it is. Adding a game means a
  new value in the `GameSystem` enum in `prisma/schema.prisma`, a migration,
  and one file there; `gameSystem.test.ts` checks every game is complete.

## Tests

Fast unit tests run with `npm test` (about a second, no database needed).
They sit next to the code they test (`*.test.ts`) and cover the rules that
are easiest to get subtly wrong: who can see what (`src/lib/access.ts`),
repeating schedules across daylight saving time, session times and
overlaps, date suggestions, dates typed in Discord, date formats, away
dates, Pathfinder XP, and that every game definition is complete.

End-to-end tests in `e2e/` drive a production build of the app in a real
browser (Playwright) against a real Postgres database. They cover what would
hurt most if it broke: signing in and account security, who can see and
change what (including forged requests), the scan for leaked secrets,
scheduling and RSVPs, date polls, notebooks, recaps and the safety tools.

They run on GitHub for every pull request and every push to `main`
(`.github/workflows/ci.yml`), and a new Docker image is only published once
they pass on `main`. To run them locally:

1. Create a separate, throwaway database. **The tests wipe it** before each
   test file, so never point them at real data:

   ```bash
   docker compose -f docker-compose.dev.yml exec postgres createdb -U dnd dnd_planner_e2e
   ```

2. Install a browser for Playwright (once), then build the app and run the tests:

   ```bash
   npx playwright install chromium
   ```

   ```bash
   npm run build && npm run test:e2e
   ```

The tests start the app themselves on port 3100 and expect `psql` on your
`PATH`. Set `E2E_DATABASE_URL` to use a database other than
`postgresql://dnd:dnd@localhost:5432/dnd_planner_e2e`. After a failure,
`npx playwright show-trace test-results/<test>/trace.zip` replays what the
browser saw. To use a Chromium you already have instead of Playwright's own, set
`E2E_CHROMIUM_PATH` to it.

Dependencies are kept current by Dependabot (`.github/dependabot.yml`): a
weekly pull request each for npm packages, GitHub Actions and the Docker base
image, with patch and minor updates only, each tested by CI. Major upgrades
are done by hand.

## Environment variables

See `.env.example`. `DATABASE_URL`, `NEXTAUTH_SECRET`, and `NEXTAUTH_URL` are
required. `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET` are optional — leave
them blank to ship with email/password only; the "Continue with Discord"
button is hidden until both are set. `DISCORD_BOT_TOKEN` and
`DISCORD_PUBLIC_KEY` switch on the Discord bot (below).

## Discord bot

Optional. It uses the same Discord application as "Continue with Discord", so
set that up first. Discord sends button clicks to the planner over the
internet, so the planner must be reachable at a public `https://` address
(the same one Discord sign-in already redirects back to).

1. In the [Discord developer portal](https://discord.com/developers/applications),
   open your application.
   - **General Information**: copy the **Public Key** into
     `DISCORD_PUBLIC_KEY`.
   - **Bot**: click **Reset Token** and copy the token into
     `DISCORD_BOT_TOKEN`. Keep it secret: it lets anyone post as your bot.
     No privileged intents are needed.
2. Restart the app with the two new variables (on TrueNAS, add them to the
   app's environment). On start it registers the `/planner` command with
   Discord.
3. Back in the portal, under **General Information**, set **Interactions
   Endpoint URL** to `https://<your planner address>/api/discord/interactions`
   and save. Discord checks the address straight away, so the app must be
   running with the new variables first.
4. As the DM, open the campaign's **Settings** on the planner and use
   **Add the bot to your server**.
5. In the Discord channel you want, type `/planner connect` and pick the
   campaign. The bot needs to know you're the DM, so your planner account must
   be linked to Discord: either you sign in with Discord, or you click
   **Connect Discord** (on your Account page, or in the campaign's settings)
   and keep signing in with email. The two email addresses don't have to match.

From then on that campaign's posts come from the bot instead of the webhook,
and session posts get RSVP buttons. Each session has one post that keeps
itself up to date: its time (shown in each reader's own timezone), whether
it's confirmed, where it is, and who's answered what. When a session is
moved, confirmed, cancelled or coming up tomorrow, the bot replies to that
post rather than starting a new one. Date polls work the same way: one post
per poll with a Vote button and live counts, dates suggested later posted as
replies, and the post closed with a link to the session once a date is picked.
Players can suggest a new date from the voting panel too: a pop-up takes the
date as typed (`26.12`, `26.12.2027`, `26 dec`; without a year, the next time
it comes around) and a start time in the group's timezone, filled in with the
poll's usual one. Connecting also switches off posts for
each RSVP, members joining or leaving, and recurring drafts, since the
session post covers those; the DM can turn any back on in Settings. Players
whose planner account is linked to Discord can answer right away. Anyone else
gets a private link to join with their Discord account once, unless the DM
turns on **Let anyone in the channel join by answering** in Settings.

Commands, in a connected channel:

| Command | Who | What it does |
|---|---|---|
| `/next` | anyone | The next session (when, where, who's coming) with RSVP buttons, shown only to you. `share: True` posts it in the channel instead, as a post that keeps itself up to date. |
| `/poll` | anyone | The open date poll with its Vote button. `share: True` posts it in the channel. |
| `/recap` | anyone | The latest session recap ("previously on…"), shown only to you. `share: True` posts it in the channel. |
| `/away add` | anyone with a linked account | Adds days you can't play, typed like `20.12` (`to` and `note` are optional). Lists any sessions on those days, with a button to say you can't make each one. Works in any channel: away dates are yours, and every campaign you're in sees them. |
| `/away list` | anyone with a linked account | Your upcoming away dates, privately, with a list to remove them from. |
| `/planner nudge` | the DM | Posts a reminder that @mentions only the players who haven't answered the next session (leaving out anyone away that day) or haven't voted in the open poll, with buttons to answer right there. |
| `/planner connect` | the DM | Connects a campaign to the channel (see above). |
| `/planner role @Players` | the DM | Announcements to the whole group (new session, change of time or place, cancellation, new date poll) @mention that role instead of each player. Reminders and nudges still mention just the people they're for. Run it without a role to go back. The role must allow anyone to @mention it (Server Settings → Roles). In the campaign's settings, the DM can also have the bot **give the role to players who join from Discord** (by answering in the channel or through the bot's join link) and take it back when they leave or are removed. That needs the bot to have Manage Roles, with its own role above this one in Server Settings → Roles. |

New commands show up in Discord after the app restarts with the update.

## Notes on the D&D Beyond and Pathbuilder imports

Neither has an official public API, so both are best-effort, and the roster
fields can always be edited by hand whatever the sync status. **Sync**
fetches the sheet again (after levelling up, say), and **Unlink** stops
syncing but keeps what was filled in.

**Pathbuilder** (Pathfinder campaigns): in Pathbuilder, export the character
as JSON. It gives a build ID; paste that number, or a link with
`id=<number>` in it. The player's browser fetches
`pathbuilder2e.com/json.php?id=…`, the same endpoint Foundry's Pathbuilder
importers use, and the planner fills in name, class, level, ancestry, heritage
and background. It's the browser, not the server, because Pathbuilder is
behind Cloudflare's bot check, which turns servers away ("Just a moment...")
but lets browsers through. The whole build is kept
with the character, but only those are shown: the full sheet lives in
Pathbuilder and Foundry.

**D&D Beyond** (D&D campaigns): D&D Beyond has no official public API. Linking a character fetches from the
same undocumented endpoint public character sheets use in the browser
(`character-service.dndbeyond.com`). This only works for **public** sheets,
is explicitly best-effort, and can break if D&D Beyond changes that service.
Manual character fields always remain editable regardless of sync status.
