import { getSupabaseAdmin } from "./supabaseAdmin";
import { listMedia, type MediaItem } from "./media";
import { getUpcomingEvents, type EventRow } from "./events";
import { getHomeStandings } from "./homeStandings";
import type { SavedRecap } from "./recapStore";
import { recapPath } from "./recapPath";
import { SITE_URL } from "./site";
import { fitCaption } from "./socialCaption";
import { getPriorPosts, getSocialStatus, postStoryToFacebook, postStoryToInstagram, postToFacebook, postToInstagram } from "./social";
import { buildHighlight } from "./reel";
import {
  buildPhotoOfWeek,
  buildReminderImage,
  buildStandingsImage,
  buildStoryImage,
  highlightCaptions,
  photoCaptions,
  reminderCaptions,
  standingsCaptions,
} from "./socialContent";
import {
  CATCH_UP_DAYS,
  FOLLOW_KINDS,
  KIND_INFO,
  addDays,
  daysBetween,
  etDate,
  type FollowKind,
  type FollowSchedule,
} from "./followSchedule";

/**
 * The follow-up posts that fill out the week after the recap goes up:
 *   story      champions card as a Story, same day as the recap
 *   highlight  short Reel from the best video
 *   photo      one photo of the week
 *   standings  top of the season board by placing
 *   reminder   the next game night, a couple of days before it
 * The daily cron calls runFollowUps(); each post is logged per platform in
 * social_schedule_log so none can ever go out twice.
 */

export type FollowSettings = { facebook: boolean; instagram: boolean; schedule: FollowSchedule };
type Platform = "facebook" | "instagram";

export type FollowItemState = "posted" | "due" | "scheduled" | "waiting" | "missed" | "unavailable" | "off";

export type FollowItem = {
  kind: FollowKind;
  label: string;
  /** YYYY-MM-DD in New York, when it is planned to go out. */
  date: string;
  state: FollowItemState;
  note: string;
  /** What identifies it in the log: "Fall 26|5" for weekly posts, the event id for reminders. */
  key: string;
};

const MAX_RECAP_AGE_DAYS = 14;
const MAX_PER_RUN = 3;
// Reminders are time-critical, so they go first when several things are due on one day.
const RUN_ORDER: FollowKind[] = ["reminder", "story", "highlight", "photo", "standings"];

const TABLE_HINT = "The follow-up posts table is missing. Run the updated auto-post.sql in Supabase first.";

async function loggedPlatforms(kind: FollowKind, key: string): Promise<Set<Platform> | null> {
  const { data, error } = await getSupabaseAdmin().from("social_schedule_log").select("platform").eq("kind", kind).eq("key", key);
  if (error) return null; // table missing
  return new Set((data || []).map((r: any) => r.platform as Platform));
}

async function logPost(kind: FollowKind, key: string, platform: Platform, postId: string, permalink: string) {
  const { error } = await getSupabaseAdmin().from("social_schedule_log").insert({ kind, key, platform, post_id: postId, permalink });
  return !error;
}

async function tableExists() {
  const { error } = await getSupabaseAdmin().from("social_schedule_log").select("id").limit(1);
  return !error;
}

type Context = {
  recap: SavedRecap | null;
  recapFresh: boolean;
  /** New York date the recap was first posted (null until it has been). */
  anchor: string | null;
  media: MediaItem[];
  event: EventRow | null;
  today: string;
};

async function loadContext(recap: SavedRecap | null, now: Date): Promise<Context> {
  const today = etDate(now);
  let anchor: string | null = null;
  let media: MediaItem[] = [];
  if (recap) {
    const prior = await getPriorPosts(recap.season_name, recap.week_number); // newest first
    if (prior.length) anchor = etDate(prior[prior.length - 1].posted_at);
    media = await listMedia({ season: recap.season_name, week: recap.week_number }).catch(() => []);
  }
  const events = await getUpcomingEvents(10).catch(() => [] as EventRow[]);
  // First event still ahead on the league's clock (the helper's own "today" is UTC).
  const event = events.find((e) => e.event_date >= today) || null;
  return {
    recap,
    recapFresh: !!recap && now.getTime() - new Date(recap.updated_at).getTime() <= MAX_RECAP_AGE_DAYS * 86_400_000,
    anchor,
    media,
    event,
    today,
  };
}

function wantedPlatforms(s: FollowSettings): Platform[] {
  return (["facebook", "instagram"] as const).filter((p) => s[p]);
}

/** Works out each follow-up's planned day and state, without posting anything. */
export async function planFollowUps(s: FollowSettings, recap: SavedRecap | null, now = new Date(), ctx?: Context): Promise<FollowItem[]> {
  const c = ctx || (await loadContext(recap, now));
  const platforms = wantedPlatforms(s);
  const items: FollowItem[] = [];

  for (const kind of FOLLOW_KINDS) {
    const cfg = s.schedule[kind];
    const label = KIND_INFO[kind].label;
    let key = "";
    let date = "";
    let state: FollowItemState = "scheduled";
    let note = "";

    if (kind === "reminder") {
      if (!c.event) {
        items.push({ kind, label, date: "", state: "unavailable", note: "No upcoming event on the Events page.", key: "" });
        continue;
      }
      key = c.event.id;
      date = addDays(c.event.event_date, -cfg.day);
      note = `For ${c.event.title || "the next event"} on ${c.event.event_date}.`;
      if (c.today < date) state = "scheduled";
      else state = "due"; // an event still ahead and inside its window
    } else {
      if (!c.recap) {
        items.push({ kind, label, date: "", state: "waiting", note: "No published recap yet.", key: "" });
        continue;
      }
      key = `${c.recap.season_name}|${c.recap.week_number}`;
      if (!c.anchor) {
        date = addDays(etDate(c.recap.updated_at), cfg.day);
        state = "waiting";
        note = "Goes out after the week's recap is posted.";
      } else {
        date = addDays(c.anchor, cfg.day);
        const late = daysBetween(date, c.today);
        if (late < 0) state = "scheduled";
        else if (late <= CATCH_UP_DAYS) state = "due";
        else {
          state = "missed";
          note = "Its day passed without a run, so it was skipped.";
        }
      }
      if (!c.recapFresh && state !== "waiting") {
        state = "missed";
        note = `The recap is over ${MAX_RECAP_AGE_DAYS} days old.`;
      }
      if (kind === "highlight" && !c.media.some((m) => m.kind === "video")) {
        state = "unavailable";
        note = "No video uploaded for this week.";
      }
      if (kind === "photo" && !c.media.some((m) => m.kind === "photo")) {
        state = "unavailable";
        note = "No photos uploaded for this week.";
      }
    }

    if (!cfg.on) {
      state = "off";
      note = "";
    } else if (key && state !== "unavailable") {
      const done = await loggedPlatforms(kind, key);
      if (done && platforms.length && platforms.every((p) => done.has(p))) {
        state = "posted";
        note = "";
      }
    }
    items.push({ kind, label, date, state, note, key });
  }
  return items.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
}

export type FollowOutcome = { ok: boolean; lines: string[]; items?: FollowItem[] };

async function pickMedia(c: Context, kind: "photo" | "video"): Promise<MediaItem | null> {
  const list = c.media.filter((m) => m.kind === kind);
  if (!list.length) return null;
  // Varies by week, so the photo of the week isn't always the first one uploaded.
  return list[(c.recap?.week_number || 0) % list.length];
}

/**
 * Posts whatever follow-ups are due today.
 *   dry     report only
 *   manual  an admin asked for it: ignore the master switch and the catch-up window
 */
export async function runFollowUps(
  s: FollowSettings,
  recap: SavedRecap | null,
  opts: { dry?: boolean; manual?: boolean } = {},
  now = new Date()
): Promise<FollowOutcome> {
  if (!(await tableExists())) return { ok: true, lines: [TABLE_HINT] };

  const c = await loadContext(recap, now);
  const items = await planFollowUps(s, recap, now, c);
  const due = items
    .filter((i) => i.state === "due" || (opts.manual && i.state === "missed" && i.kind !== "reminder" && c.recapFresh))
    .sort((a, b) => RUN_ORDER.indexOf(a.kind) - RUN_ORDER.indexOf(b.kind))
    .slice(0, opts.manual ? 5 : MAX_PER_RUN);

  if (!due.length) return { ok: true, lines: [], items };
  if (opts.dry) return { ok: true, lines: due.map((i) => `${i.label}: would post`), items };

  const status = await getSocialStatus();
  const platforms = wantedPlatforms(s);
  const lines: string[] = [];
  let ok = true;

  for (const item of due) {
    try {
      const done = (await loggedPlatforms(item.kind, item.key)) || new Set<Platform>();
      const todo = platforms.filter((p) => !done.has(p));
      if (!todo.length) continue;

      const season = c.recap?.season_name || "";
      const week = c.recap?.week_number || 0;
      const recapUrl = `${SITE_URL}${recapPath(season, week)}`;

      let image = "";
      let video = "";
      let captions: { facebook: string; instagram: string } = { facebook: "", instagram: "" };
      let story = false;

      if (item.kind === "story") {
        image = await buildStoryImage(season, week, c.recap!.body);
        story = true;
      } else if (item.kind === "photo") {
        const photo = await pickMedia(c, "photo");
        if (!photo) throw new Error("no photos for this week");
        image = await buildPhotoOfWeek(season, week, photo.url);
        captions = photoCaptions(season, week, photo.caption, recapUrl);
      } else if (item.kind === "standings") {
        const standings = await getHomeStandings(season, 5);
        if (!standings) throw new Error("no standings available yet");
        image = await buildStandingsImage(season, week, standings);
        captions = standingsCaptions(season, week);
      } else if (item.kind === "reminder") {
        if (!c.event) throw new Error("no upcoming event");
        image = await buildReminderImage(c.event);
        captions = reminderCaptions(c.event);
      } else {
        const clip = await pickMedia(c, "video");
        if (!clip) throw new Error("no video for this week");
        video = (await buildHighlight(season, week, clip.url)).url;
        captions = highlightCaptions(season, week, recapUrl);
      }

      const sent: string[] = [];
      for (const platform of todo) {
        try {
          if (!status[platform].ok) throw new Error(status[platform].error || "not connected");
          let result: { postId: string; permalink: string };
          if (platform === "facebook") {
            if (story) result = await postStoryToFacebook(image);
            else if (video) result = await postToFacebook(captions.facebook, [{ url: video, kind: "video" }], captions.facebook, "main");
            else result = await postToFacebook(captions.facebook, [{ url: image, kind: "photo" }], "", "skip");
          } else {
            if (story) result = await postStoryToInstagram(image);
            else if (video) result = await postToInstagram(fitCaption(captions.instagram), [{ url: video, kind: "video" }]);
            else result = await postToInstagram(fitCaption(captions.instagram), [{ url: image, kind: "photo" }]);
          }
          if (!(await logPost(item.kind, item.key, platform, result.postId, result.permalink))) {
            throw new Error("posted, but couldn't be recorded (it may post again tomorrow; check the social_schedule_log table)");
          }
          sent.push(platform === "facebook" ? "Facebook" : "Instagram");
        } catch (e: any) {
          ok = false;
          lines.push(`${item.label} (${platform === "facebook" ? "Facebook" : "Instagram"}): ${e.message}`);
        }
      }
      if (sent.length) lines.push(`${item.label}: posted to ${sent.join(" and ")}`);
    } catch (e: any) {
      ok = false;
      lines.push(`${item.label}: ${e.message}`);
    }
  }
  return { ok, lines, items: await planFollowUps(s, recap, now) };
}
