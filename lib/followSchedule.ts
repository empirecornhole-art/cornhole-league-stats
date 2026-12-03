// Pure helpers for the weekly follow-up posts (no server imports, so the admin panel can use them too).

export type FollowKind = "reminder" | "story" | "highlight" | "photo" | "standings";

/**
 * on:  whether this kind of post goes out
 * day: for reminder, how many days BEFORE the next event; for the rest, how many days AFTER
 *      the week's recap was posted
 */
export type KindConfig = { on: boolean; day: number };
export type FollowSchedule = Record<FollowKind, KindConfig>;

export const FOLLOW_KINDS: FollowKind[] = ["story", "highlight", "photo", "standings", "reminder"];

export const DEFAULT_SCHEDULE: FollowSchedule = {
  story: { on: true, day: 0 },
  highlight: { on: true, day: 1 },
  photo: { on: true, day: 2 },
  standings: { on: true, day: 3 },
  reminder: { on: true, day: 2 },
};

export const KIND_INFO: Record<FollowKind, { label: string; what: string }> = {
  story: { label: "Champions Story", what: "The champions card as an Instagram and Facebook Story" },
  highlight: { label: "Highlight clip", what: "A short Reel from the best video of the week" },
  photo: { label: "Photo of the week", what: "One photo from the week with a link to the recap" },
  standings: { label: "Standings card", what: "Top of the season board, by placing only" },
  reminder: { label: "Next game night reminder", what: "Date, time and place of the next event, with sign-up link" },
};

export function normalizeSchedule(raw: any): FollowSchedule {
  const out = {} as FollowSchedule;
  for (const kind of FOLLOW_KINDS) {
    const given = raw && typeof raw === "object" ? raw[kind] : null;
    const day = Number(given?.day);
    out[kind] = {
      on: given && typeof given.on === "boolean" ? given.on : DEFAULT_SCHEDULE[kind].on,
      day: Number.isFinite(day) ? Math.min(10, Math.max(0, Math.round(day))) : DEFAULT_SCHEDULE[kind].day,
    };
  }
  return out;
}

/** Calendar date in New York as YYYY-MM-DD (the league's clock, whatever the server's timezone). */
export function etDate(when: Date | string | number): string {
  return new Date(when).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Whole days from one YYYY-MM-DD date to another (b minus a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Thu, Dec 4" for a YYYY-MM-DD date. */
export function shortDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** How far past its planned day a post can still go out if a daily run was missed. */
export const CATCH_UP_DAYS = 3;
