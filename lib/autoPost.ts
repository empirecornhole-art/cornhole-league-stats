import { getSupabaseAdmin } from "./supabaseAdmin";
import { listMedia } from "./media";
import { seasonOrderKey } from "./recap";
import { listPublishedRecaps, type SavedRecap } from "./recapStore";
import { recapPath } from "./recapPath";
import { SITE_URL } from "./site";
import { fitCaption } from "./socialCaption";
import { INSTAGRAM_MAX_ITEMS, getPriorPosts, getSocialStatus, postToFacebook, postToInstagram, recordPost, type PostMedia } from "./social";
import { buildReel, type ReelResult } from "./reel";
import { DEFAULT_SCHEDULE, FOLLOW_KINDS, normalizeSchedule, type FollowSchedule } from "./followSchedule";
import { planFollowUps, runFollowUps, type FollowItem } from "./socialSchedule";

/**
 * Automatic weekly posting. A daily cron (see vercel.json) looks at the newest
 * published recap and, once it has sat unedited for the configured delay, posts it
 * to Facebook and/or Instagram. Safe by design:
 *   - off until switched on in admin
 *   - only the single newest published recap, and only if it is under 14 days old
 *   - never posts to a platform the week has already been posted to (manual or automatic)
 *   - refuses to run if it can't record what it posted, so it can never repeat itself
 */

export type AutoPostStyle = "reel" | "post";

export type AutoPostSettings = {
  enabled: boolean;
  facebook: boolean;
  instagram: boolean;
  style: AutoPostStyle;
  delay_hours: number;
  /** Which follow-up posts (Story, highlight, photo, standings, reminder) go out, and on what day. */
  schedule: FollowSchedule;
  last_run_at: string | null;
  last_result: string;
  /** True when the auto_post_settings table hasn't been created yet. */
  tableMissing?: boolean;
};

const DEFAULTS: AutoPostSettings = {
  enabled: false,
  facebook: true,
  instagram: true,
  style: "reel",
  delay_hours: 12,
  schedule: DEFAULT_SCHEDULE,
  last_run_at: null,
  last_result: "",
};

const MAX_AGE_DAYS = 14;

export async function getAutoPostSettings(): Promise<AutoPostSettings> {
  const { data, error } = await getSupabaseAdmin().from("auto_post_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return { ...DEFAULTS, tableMissing: true };
  if (!data) return { ...DEFAULTS };
  return {
    enabled: !!data.enabled,
    facebook: data.facebook !== false,
    instagram: data.instagram !== false,
    style: data.style === "post" ? "post" : "reel",
    delay_hours: Number.isFinite(Number(data.delay_hours)) ? Number(data.delay_hours) : DEFAULTS.delay_hours,
    schedule: normalizeSchedule(data.schedule),
    last_run_at: data.last_run_at ?? null,
    last_result: data.last_result ?? "",
  };
}

export async function saveAutoPostSettings(input: Partial<AutoPostSettings>): Promise<AutoPostSettings> {
  const patch: Record<string, any> = { id: 1 };
  if (input.enabled !== undefined) patch.enabled = !!input.enabled;
  if (input.facebook !== undefined) patch.facebook = !!input.facebook;
  if (input.instagram !== undefined) patch.instagram = !!input.instagram;
  if (input.style !== undefined) patch.style = input.style === "post" ? "post" : "reel";
  if (input.delay_hours !== undefined) patch.delay_hours = Math.min(168, Math.max(0, Math.round(Number(input.delay_hours) || 0)));
  if (input.schedule !== undefined) {
    const current = await getAutoPostSettings();
    const merged: any = {};
    for (const kind of FOLLOW_KINDS) merged[kind] = { ...current.schedule[kind], ...(input.schedule as any)?.[kind] };
    patch.schedule = normalizeSchedule(merged);
  }
  const { error } = await getSupabaseAdmin().from("auto_post_settings").upsert(patch, { onConflict: "id" });
  if (error) {
    if (/auto_post_settings|schedule|schema cache|does not exist/i.test(error.message)) {
      throw new Error("The automatic-posting table hasn't been created or updated yet. Run the latest auto-post.sql in Supabase first.");
    }
    throw error;
  }
  return getAutoPostSettings();
}

async function recordRun(summary: string) {
  await getSupabaseAdmin()
    .from("auto_post_settings")
    .update({ last_run_at: new Date().toISOString(), last_result: summary.slice(0, 1500) })
    .eq("id", 1);
}

/** The newest published recap (latest season, then highest week) that has text. */
export function latestRecap(recaps: SavedRecap[]): SavedRecap | null {
  const usable = recaps.filter((r) => r.body.trim());
  usable.sort((a, b) => seasonOrderKey(b.season_name) * 1000 + b.week_number - (seasonOrderKey(a.season_name) * 1000 + a.week_number));
  return usable[0] || null;
}

export type AutoPostPlan = {
  season: string;
  week: number;
  /** ISO time the recap becomes eligible (last edit + delay). */
  readyAt: string;
  ready: boolean;
  tooOld: boolean;
  platforms: { facebook: "will-post" | "already-posted" | "off"; instagram: "will-post" | "already-posted" | "off" };
  photos: number;
  videos: number;
};

export type AutoPostOutcome = {
  ok: boolean;
  /** Plain-English summary, also saved as the "last result" shown in admin. */
  summary: string;
  plan?: AutoPostPlan;
  posted?: { platform: "facebook" | "instagram"; permalink: string }[];
  errors?: string[];
  reel?: ReelResult;
};

/** Works out what would be posted right now, without posting anything. */
export async function planAutoPost(settings: AutoPostSettings, now = new Date()): Promise<AutoPostPlan | null> {
  const recap = latestRecap(await listPublishedRecaps());
  if (!recap) return null;
  const prior = await getPriorPosts(recap.season_name, recap.week_number);
  const done = (p: "facebook" | "instagram") => prior.some((x) => x.platform === p);
  const state = (p: "facebook" | "instagram") => (!settings[p] ? "off" : done(p) ? "already-posted" : "will-post");
  const readyAtMs = new Date(recap.updated_at).getTime() + settings.delay_hours * 3600_000;
  const media = await listMedia({ season: recap.season_name, week: recap.week_number }).catch(() => []);
  return {
    season: recap.season_name,
    week: recap.week_number,
    readyAt: new Date(readyAtMs).toISOString(),
    ready: now.getTime() >= readyAtMs,
    tooOld: now.getTime() - new Date(recap.updated_at).getTime() > MAX_AGE_DAYS * 86_400_000,
    platforms: { facebook: state("facebook"), instagram: state("instagram") },
    photos: media.filter((m) => m.kind === "photo").length,
    videos: media.filter((m) => m.kind === "video").length,
  };
}

async function assertCanRecord() {
  const { error } = await getSupabaseAdmin().from("social_posts").select("id").limit(1);
  if (error) {
    throw new Error("The social_posts table is missing, so automatic posting can't remember what it posted. Run recaps-media.sql in Supabase first.");
  }
}

/**
 * Runs the automatic poster once.
 *   dry     only report what would happen
 *   manual  an admin pressed "Post now": ignore the on/off switch, the wait and the 14-day limit
 */
export async function runAutoPost(opts: { dry?: boolean; manual?: boolean } = {}): Promise<AutoPostOutcome> {
  const settings = await getAutoPostSettings();
  if (settings.tableMissing && !opts.manual) return { ok: true, summary: "Automatic posting isn't set up yet (auto-post.sql hasn't been run)." };
  if (!settings.enabled && !opts.manual) return { ok: true, summary: "Automatic posting is switched off." };

  // 1) The recap itself (Reel or post). 2) On the daily run only, whatever follow-ups are due today.
  const main = await runRecapPost(settings, opts);
  let outcome = main;
  if (!opts.manual) {
    try {
      const recap = latestRecap(await listPublishedRecaps());
      const follow = await runFollowUps(settings, recap, { dry: opts.dry });
      if (follow.lines.length) {
        outcome = { ...main, ok: main.ok && follow.ok, summary: `${main.summary} | Follow-ups: ${follow.lines.join("; ")}` };
      } else if (!follow.ok) {
        outcome = { ...main, ok: false };
      }
    } catch (e: any) {
      outcome = { ...main, ok: false, summary: `${main.summary} | Follow-ups failed: ${e.message}` };
    }
  }
  if (!opts.dry) await recordRun(outcome.summary).catch(() => {});
  return outcome;
}

/** Posts today's due follow-ups on request (admin button), whatever the master switch says. */
export async function runFollowUpsNow(opts: { dry?: boolean } = {}): Promise<{ ok: boolean; summary: string; schedule: FollowItem[] }> {
  const settings = await getAutoPostSettings();
  const recap = latestRecap(await listPublishedRecaps());
  const follow = await runFollowUps(settings, recap, { dry: opts.dry, manual: true });
  const summary = follow.lines.length ? follow.lines.join("; ") : "Nothing is due to post right now.";
  if (!opts.dry) await recordRun(`Follow-ups: ${summary}`).catch(() => {});
  return { ok: follow.ok, summary, schedule: follow.items || [] };
}

/** The upcoming calendar of follow-up posts, for the admin panel. */
export async function getFollowSchedule(settings: AutoPostSettings): Promise<FollowItem[]> {
  const recap = latestRecap(await listPublishedRecaps());
  return planFollowUps(settings, recap);
}

async function runRecapPost(settings: AutoPostSettings, opts: { dry?: boolean; manual?: boolean }): Promise<AutoPostOutcome> {
  const finish = async (outcome: AutoPostOutcome) => outcome;

  const plan = await planAutoPost(settings);
  if (!plan) return finish({ ok: true, summary: "No published recap yet." });
  const label = `${plan.season} Week ${plan.week}`;
  const wanted = (["facebook", "instagram"] as const).filter((p) => plan.platforms[p] === "will-post");

  if (!wanted.length) return finish({ ok: true, plan, summary: `${label}: nothing to post (already posted, or both platforms are off).` });
  if (!opts.manual && plan.tooOld) return finish({ ok: true, plan, summary: `${label}: skipped, the recap is more than ${MAX_AGE_DAYS} days old.` });
  if (!opts.manual && !plan.ready) {
    return finish({ ok: true, plan, summary: `${label}: waiting. It posts after ${new Date(plan.readyAt).toLocaleString("en-US", { timeZone: "America/New_York" })} ET.` });
  }
  if (opts.dry) {
    return { ok: true, plan, summary: `${label}: would post to ${wanted.join(" and ")} as ${settings.style === "reel" ? "a reel" : "a regular post"}.` };
  }

  try {
    await assertCanRecord();
    const recap = latestRecap(await listPublishedRecaps())!;
    const season = plan.season;
    const week = plan.week;
    const media = (await listMedia({ season, week })).map((m) => ({ url: m.url, kind: m.kind }) as PostMedia);
    const photosAndClips = media.slice(0, INSTAGRAM_MAX_ITEMS);

    const status = await getSocialStatus();
    const posted: { platform: "facebook" | "instagram"; permalink: string }[] = [];
    const errors: string[] = [];

    // One reel serves both platforms.
    let reel: ReelResult | undefined;
    if (settings.style === "reel" && media.length) {
      try {
        reel = await buildReel(season, week, recap.body, media);
      } catch (e: any) {
        errors.push(`Reel: ${e.message}`);
      }
    }

    const recapUrl = `${SITE_URL}${recapPath(season, week)}`;
    const facebookText = recap.body.includes(recapUrl) ? recap.body : `${recap.body}\n\nFull recap and photos: ${recapUrl}`;

    for (const platform of wanted) {
      try {
        if (!status[platform].ok) throw new Error(status[platform].error || "not connected");
        let result: { postId: string; permalink: string };

        if (platform === "facebook") {
          if (settings.style === "reel") {
            if (reel) result = await postToFacebook(facebookText, [{ url: reel.url, kind: "video" }], `${label}`, "main");
            else if (media.length) result = await postToFacebook(facebookText, media, label, "skip"); // reel failed: fall back to photos
            else result = await postToFacebook(facebookText, [], label, "skip");
          } else {
            result = await postToFacebook(facebookText, media, label, "skip");
          }
        } else {
          const caption = fitCaption(recap.body);
          if (settings.style === "reel" && reel) result = await postToInstagram(caption, [{ url: reel.url, kind: "video" }]);
          else if (photosAndClips.length) result = await postToInstagram(caption, photosAndClips);
          else throw new Error("no photos or videos uploaded for this week (Instagram needs at least one)");
        }

        if (!(await recordPost(season, week, platform, result.postId, result.permalink))) {
          // Posted but couldn't be remembered: stop everything so tomorrow's run can't post it again.
          await saveAutoPostSettings({ enabled: false }).catch(() => {});
          throw new Error("posted, but couldn't record it, so automatic posting was switched off to avoid a repeat");
        }
        posted.push({ platform, permalink: result.permalink });
      } catch (e: any) {
        errors.push(`${platform === "facebook" ? "Facebook" : "Instagram"}: ${e.message}`);
      }
    }

    const parts: string[] = [];
    if (posted.length) parts.push(`posted to ${posted.map((p) => (p.platform === "facebook" ? "Facebook" : "Instagram")).join(" and ")}`);
    if (reel) parts.push(`reel ${reel.seconds}s (${reel.photos} photos, ${reel.clips} clips)`);
    if (errors.length) parts.push(`problems: ${errors.join("; ")}`);
    return finish({ ok: !errors.length, plan, posted, errors, reel, summary: `${label}: ${parts.join(" · ")}` });
  } catch (e: any) {
    return finish({ ok: false, plan, errors: [e.message], summary: `${label}: ${e.message}` });
  }
}
