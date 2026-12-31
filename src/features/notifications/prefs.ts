import type { NotificationType } from "@prisma/client";

// Event types worth @mentioning players for on Discord — the "this affects
// your plans, go look" events. Deliberately excludes RSVP_CHANGED and
// SESSION_CONFIRMED: pinging on every RSVP, or on a session merely being
// locked in, would be exactly the noise the event filter exists to avoid.
export const MENTION_EVENT_TYPES: readonly NotificationType[] = [
  "SESSION_PROPOSED",
  "SESSION_RESCHEDULED",
  "SESSION_CANCELLED",
  "SESSION_REMINDER",
  "DATE_POLL_OPENED",
  "ONE_SHOT_SEAT", // a ping in the one-shot's post when a seat comes free for them
];

type PrefItem = { type: NotificationType; label: string };

/** What each person can switch on/off in Account → Notifications, grouped
 * the way they'll think about it. CAMPAIGN_INVITE isn't listed — nothing in
 * the app sends it yet. */
export const NOTIFICATION_PREF_GROUPS: { heading: string; items: PrefItem[] }[] = [
  {
    heading: "Sessions & party",
    items: [
      { type: "SESSION_PROPOSED", label: "New session proposed" },
      { type: "DATE_POLL_OPENED", label: "Date poll opened or new date added" },
      { type: "SESSION_RESCHEDULED", label: "Time or location changed" },
      { type: "SESSION_CONFIRMED", label: "Session confirmed" },
      { type: "SESSION_CANCELLED", label: "Session cancelled" },
      { type: "SESSION_REMINDER", label: "Reminder the day before" },
      { type: "RECAP_POSTED", label: "Session recap posted" },
      { type: "PAGE_REVEALED", label: "The DM or GM reveals a page to the party" },
      { type: "RSVP_CHANGED", label: "Someone's RSVP changes" },
      { type: "SAFETY_TOOL_ADDED", label: "A line or veil is added" },
      { type: "DM_REQUEST_ANSWERED", label: "The DM or GM answers your downtime or question" },
      { type: "XP_AWARDED", label: "The GM awards your character XP (Pathfinder)" },
    ],
  },
  {
    heading: "One-shots",
    items: [
      { type: "ONE_SHOT_POSTED", label: "Someone posts a one-shot" },
      { type: "ONE_SHOT_SEAT", label: "You get a seat from the waitlist" },
    ],
  },
  {
    heading: "Campaigns you run",
    items: [
      { type: "MEMBER_JOINED", label: "A player joins" },
      { type: "MEMBER_LEFT", label: "A player leaves" },
      { type: "DM_REQUEST_SENT", label: "A player sends you downtime or a question" },
      { type: "RECURRING_DRAFT_READY", label: "Recurring draft ready to review" },
    ],
  },
];

export const NOTIFICATION_PREF_TYPES: NotificationType[] = NOTIFICATION_PREF_GROUPS.flatMap(
  (g) => g.items.map((i) => i.type),
);
