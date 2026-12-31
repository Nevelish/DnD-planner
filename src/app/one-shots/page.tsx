import Link from "next/link";

import { requireUserId } from "@/lib/permissions";
import { loadOneShots } from "@/features/one-shots/board";
import { getDateTimePrefs } from "@/lib/sessionDateFormat";
import { Button } from "@/components/ui/button";
import { OneShotCard } from "@/features/one-shots/components/one-shot-card";

const PAST_SHOWN = 10;

/** Every one-shot anyone is running: claim a seat in the open ones. */
export default async function OneShotsPage() {
  const userId = await requireUserId();
  const [all, prefs] = await Promise.all([loadOneShots(userId), getDateTimePrefs(userId)]);
  const time = (o: (typeof all)[number]) => o.session?.startsAt.getTime() ?? 0;
  const open = all.filter((o) => o.upcoming).sort((a, b) => time(a) - time(b));
  const past = all
    .filter((o) => !o.upcoming && o.session?.status !== "CANCELLED")
    .sort((a, b) => time(b) - time(a))
    .slice(0, PAST_SHOWN);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">One-shots</h1>
          <p className="text-sm text-muted-foreground">
            Single games anyone can run. Claim a seat; when they&apos;re gone, the waitlist gets the next one that frees up.
          </p>
        </div>
        <Button asChild>
          <Link href="/one-shots/new">Run a one-shot</Link>
        </Button>
      </div>

      <section aria-label="Open one-shots" className="flex flex-col gap-4">
        {open.length === 0 ? (
          <p className="text-muted-foreground">No one-shots coming up. Why not run one?</p>
        ) : (
          open.map((o) => <OneShotCard key={o.id} oneShot={o} prefs={prefs} />)
        )}
      </section>

      {past.length > 0 && (
        <section aria-label="Past one-shots" className="mt-10 flex flex-col gap-4">
          <h2 className="text-sm font-medium text-muted-foreground">Past one-shots</h2>
          {past.map((o) => (
            <OneShotCard key={o.id} oneShot={o} prefs={prefs} />
          ))}
        </section>
      )}
    </div>
  );
}
