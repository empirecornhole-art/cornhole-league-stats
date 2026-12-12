"use client";

import { useEffect, useRef, useState } from "react";
import { FOLLOW_KINDS, KIND_INFO, shortDay, type FollowKind, type FollowSchedule } from "../../lib/followSchedule";

type FollowItem = { kind: FollowKind; label: string; date: string; state: string; note: string; key: string };

const stateLabel: Record<string, string> = {
  posted: "Posted",
  due: "Goes out today",
  scheduled: "Scheduled",
  waiting: "After the recap posts",
  missed: "Skipped",
  unavailable: "Can't post",
  off: "Off",
};
const stateColor: Record<string, string> = {
  posted: "text-emerald-400",
  due: "text-brand-orange",
  scheduled: "text-brand-textSecondary",
  waiting: "text-brand-textMuted",
  missed: "text-amber-400",
  unavailable: "text-amber-400",
  off: "text-brand-textFaint",
};

type Settings = {
  enabled: boolean;
  facebook: boolean;
  instagram: boolean;
  style: "reel" | "post";
  delay_hours: number;
  schedule: FollowSchedule;
  last_run_at: string | null;
  last_result: string;
  tableMissing?: boolean;
};
type Plan = {
  season: string;
  week: number;
  readyAt: string;
  ready: boolean;
  tooOld: boolean;
  platforms: { facebook: string; instagram: string };
  photos: number;
  videos: number;
};

function mergeSchedule(current: FollowSchedule, change: Partial<Record<FollowKind, Partial<{ on: boolean; day: number }>>>): FollowSchedule {
  const next: any = { ...current };
  for (const kind of FOLLOW_KINDS) if (change[kind]) next[kind] = { ...current[kind], ...change[kind] };
  return next;
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

const platformWord: Record<string, string> = { "will-post": "will post", "already-posted": "already posted", off: "off" };

export default function AutoPostPanel({ password, season, week }: { password: string; season: string; week: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [reelUrl, setReelUrl] = useState("");
  const [schedule, setSchedule] = useState<FollowItem[]>([]);
  const [saveError, setSaveError] = useState("");
  // What the server last confirmed (to roll back to if a save fails) and a queue so quick clicks save in order.
  const confirmed = useRef<Settings | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  async function call(body: Record<string, any>) {
    const res = await fetch("/api/admin/auto-post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, ...body }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "Unexpected response from server." }));
    if (!res.ok || data.ok === false) throw new Error(data.error || data.summary || "Request failed.");
    return data;
  }

  useEffect(() => {
    let cancelled = false;
    call({ action: "get" })
      .then((d) => {
        if (cancelled) return;
        confirmed.current = d.settings;
        setSettings(d.settings);
        setPlan(d.plan);
        setSchedule(d.schedule || []);
      })
      .catch((e) => !cancelled && setMessage(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [password]);

  // Saves only the setting that was changed (the server merges it into what is stored), so one setting
  // that can't be saved never blocks or undoes the others. Quick clicks are saved one after another.
  function save(patch: Partial<Settings>) {
    setSaveError("");
    setMessage("");
    setSettings((prev) => (prev ? { ...prev, ...patch, schedule: patch.schedule ? mergeSchedule(prev.schedule, patch.schedule) : prev.schedule } : prev));
    pending.current += 1;
    queue.current = queue.current.then(async () => {
      try {
        const d = await call({ action: "save", ...patch });
        confirmed.current = d.settings;
        // Only show the server's copy once nothing newer is waiting, so boxes never jump back mid-click.
        if (pending.current === 1) {
          setSettings(d.settings);
          setPlan(d.plan);
          setSchedule(d.schedule || []);
        }
      } catch (e: any) {
        setSaveError(e.message || "Could not save that change.");
        if (confirmed.current) setSettings(confirmed.current);
      } finally {
        pending.current -= 1;
      }
    });
  }

  function saveKind(kind: FollowKind, patch: Partial<{ on: boolean; day: number }>) {
    save({ schedule: { [kind]: patch } as any });
  }

  async function run(action: "check" | "run" | "preview" | "followups-check" | "followups-run") {
    setMessage("");
    setReelUrl("");
    if (action === "run" && !window.confirm("Post the newest published recap to your pages now? It goes live immediately.")) return;
    if (action === "followups-run" && !window.confirm("Post every follow-up that is due right now (Story, photo, clip, standings, reminder)? They go live immediately.")) return;
    setBusy(action);
    try {
      const d = await call({ action, season, week: Number(week) });
      if (action === "preview") {
        setReelUrl(d.reel.url);
        setMessage(`Reel built: ${d.reel.seconds} seconds, ${d.reel.photos} photos and ${d.reel.clips} clips. Nothing was posted.`);
      } else {
        setMessage(d.summary || "Done.");
        if (d.settings) setSettings(d.settings);
        if (d.plan) setPlan(d.plan);
        if (d.schedule) setSchedule(d.schedule);
      }
    } catch (e: any) {
      setMessage(e.message);
    } finally {
      setBusy("");
    }
  }

  const box = "rounded-lg border border-white/10 bg-brand-panel px-3 py-2 font-sans text-xs text-brand-text";

  return (
    <div className="mt-6 rounded-xl border border-white/10 bg-brand-bg p-4">
      <h4 className="font-display text-base uppercase text-brand-orange">Automatic posting</h4>
      <p className="mt-1 font-sans text-xs text-brand-textMuted">
        Once a day (11 AM Eastern) the site checks the newest published recap. After it has sat unedited for the wait below, it posts it for you and
        remembers it, so a week is never posted twice. Only the newest recap under 14 days old is ever posted.
      </p>

      {settings?.tableMissing && (
        <p className="mt-3 rounded-lg border border-amber-400/40 p-3 font-sans text-xs text-amber-300">
          One-time setup needed: run auto-post.sql in Supabase (SQL Editor), then reload this page.
        </p>
      )}

      {saveError && (
        <p role="alert" className="mt-3 rounded-lg border border-amber-400/40 p-3 font-sans text-xs text-amber-300">
          That change was not saved: {saveError}
        </p>
      )}

      {settings && !settings.tableMissing && (
        <>
          <label className="mt-4 flex items-center gap-3 font-sans text-sm font-bold text-brand-textSecondary">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => save({ enabled: e.target.checked })} className="h-4 w-4" />
            {settings.enabled ? "Automatic posting is ON" : "Automatic posting is OFF"}
          </label>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <span className="field-label">Post as</span>
              <select value={settings.style} onChange={(e) => save({ style: e.target.value as Settings["style"] })} className={`mt-2 block w-full ${box}`}>
                <option value="reel">Reel: slideshow video of the photos and clips</option>
                <option value="post">Post: recap text with the photos</option>
              </select>
            </div>
            <div>
              <span className="field-label">Post to</span>
              <div className="mt-2 space-y-1 font-sans text-xs text-brand-textSecondary">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={settings.facebook} onChange={(e) => save({ facebook: e.target.checked })} /> Facebook
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={settings.instagram} onChange={(e) => save({ instagram: e.target.checked })} /> Instagram
                </label>
              </div>
            </div>
            <div>
              <span className="field-label">Wait after last edit</span>
              <select value={settings.delay_hours} onChange={(e) => save({ delay_hours: Number(e.target.value) })} className={`mt-2 block w-full ${box}`}>
                {[0, 6, 12, 24, 48].map((h) => (
                  <option key={h} value={h}>
                    {h === 0 ? "No wait" : `${h} hours`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {plan && (
            <div className="mt-4 rounded-lg border border-white/10 bg-brand-panel p-3 font-sans text-xs text-brand-textSecondary">
              <div className="font-bold">
                Next up: {plan.season} Week {plan.week}
              </div>
              <div className="mt-1">
                Facebook {platformWord[plan.platforms.facebook]} · Instagram {platformWord[plan.platforms.instagram]} · {plan.photos} photos, {plan.videos} videos
              </div>
              <div className="mt-1 text-brand-textFaint">
                {plan.tooOld
                  ? "Too old for automatic posting (over 14 days)."
                  : plan.ready
                    ? "Ready. It goes out at the next daily run."
                    : `Waiting for edits to settle. Eligible after ${formatWhen(plan.readyAt)}.`}
              </div>
              {plan.platforms.instagram === "will-post" && plan.photos + plan.videos === 0 && (
                <div className="mt-1 text-amber-400">No photos uploaded for this week. Instagram needs at least one.</div>
              )}
            </div>
          )}

          <div className="mt-5 rounded-lg border border-white/10 bg-brand-panel p-3">
            <div className="font-sans text-xs font-bold uppercase text-brand-textSecondary">Weekly schedule (follow-up posts)</div>
            <p className="mt-1 font-sans text-xs text-brand-textMuted">
              Besides the recap, these fill out the week. Posts go out at the daily run (about 11 AM Eastern). Each one posts once per week to the platforms
              ticked above.
            </p>
            <div className="mt-3 space-y-2">
              {FOLLOW_KINDS.map((kind) => {
                const cfg = settings.schedule[kind];
                const reminder = kind === "reminder";
                return (
                  <div key={kind} className="flex flex-wrap items-center gap-x-4 gap-y-1 font-sans text-xs text-brand-textSecondary">
                    <label className="flex min-w-[15rem] items-center gap-2 font-bold">
                      <input type="checkbox" checked={cfg.on} onChange={(e) => saveKind(kind, { on: e.target.checked })} />
                      {KIND_INFO[kind].label}
                    </label>
                    <select value={cfg.day} onChange={(e) => saveKind(kind, { day: Number(e.target.value) })} className={box} disabled={!cfg.on}>
                      {(reminder ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6]).map((d) => (
                        <option key={d} value={d}>
                          {reminder
                            ? `${d} day${d === 1 ? "" : "s"} before the event`
                            : d === 0
                              ? "Same day as the recap"
                              : `${d} day${d === 1 ? "" : "s"} after the recap`}
                        </option>
                      ))}
                    </select>
                    <span className="text-brand-textFaint">{KIND_INFO[kind].what}</span>
                  </div>
                );
              })}
            </div>

            {schedule.length > 0 && (
              <div className="mt-4 border-t border-white/10 pt-3">
                <div className="font-sans text-xs font-bold uppercase text-brand-textSecondary">Coming up</div>
                <ul className="mt-2 space-y-1 font-sans text-xs">
                  {schedule.map((item) => (
                    <li key={item.kind} className="flex flex-wrap gap-x-3">
                      <span className="w-24 text-brand-textSecondary">{item.date ? shortDay(item.date) : "–"}</span>
                      <span className="min-w-[12rem] font-bold text-brand-text">{item.label}</span>
                      <span className={stateColor[item.state] || ""}>{stateLabel[item.state] || item.state}</span>
                      {item.note && <span className="text-brand-textFaint">{item.note}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" onClick={() => run("followups-check")} disabled={!!busy} className="rounded-full border border-white/20 px-5 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10 disabled:opacity-40">
                {busy === "followups-check" ? "Checking..." : "Check what's due"}
              </button>
              <button type="button" onClick={() => run("followups-run")} disabled={!!busy} className="rounded-full border border-white/20 px-5 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10 disabled:opacity-40">
                {busy === "followups-run" ? "Posting follow-ups..." : "Post what's due now"}
              </button>
            </div>
          </div>

          {settings.last_run_at && (
            <p className="mt-3 font-sans text-xs text-brand-textFaint">
              Last run {formatWhen(settings.last_run_at)}: {settings.last_result}
            </p>
          )}
        </>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" onClick={() => run("check")} disabled={!!busy || !!settings?.tableMissing} className="rounded-full border border-white/20 px-5 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10 disabled:opacity-40">
          {busy === "check" ? "Checking..." : "Check what would post"}
        </button>
        <button type="button" onClick={() => run("preview")} disabled={!!busy || !season || !week} className="rounded-full border border-white/20 px-5 py-2 font-sans text-xs font-bold uppercase text-brand-text hover:bg-white/10 disabled:opacity-40">
          {busy === "preview" ? "Building reel (about a minute)..." : season && week ? `Preview Week ${week} reel` : "Pick a week to preview its reel"}
        </button>
        <button type="button" onClick={() => run("run")} disabled={!!busy || !!settings?.tableMissing} className="btn-primary disabled:opacity-50">
          {busy === "run" ? "Posting (can take a few minutes)..." : "Post newest recap now"}
        </button>
      </div>

      {message && <div className="mt-4 whitespace-pre-wrap break-words rounded-lg border border-white/10 bg-brand-panel p-3 font-sans text-sm text-brand-textSecondary">{message}</div>}
      {reelUrl && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video src={reelUrl} controls playsInline className="mt-3 max-h-[28rem] rounded-lg border border-white/10" />
      )}
    </div>
  );
}
